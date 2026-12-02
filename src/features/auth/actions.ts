"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { defineAction, ok, zf } from "@/server/action";
import { AppError } from "@/server/errors";
import { hashPassword, needsRehash, verifyPassword } from "@/server/auth/password";
import { forgotSchema, loginSchema, registerSchema, resetSchema, safeNext, twoFactorSchema } from "./schemas";
import { createSession, destroySession, getSession, upgradeSession } from "@/server/auth/session";
import { verifyTotp } from "@/server/auth/totp";
import { decrypt, randomToken, sha256 } from "@/server/crypto";
import { issueToken, sendVerificationEmail } from "@/server/auth/tokens";
import { clientIp, enforceRateLimit } from "@/server/rate-limit";
import { emailLayout, sendEmail } from "@/server/email";
import { audit } from "@/server/audit";
import { actionViewer } from "@/server/authz/viewer";

let dummy: Promise<string> | null = null;
function dummyHash() {
  return (dummy ??= hashPassword(randomToken(16)));
}

export const registerAction = defineAction(
  registerSchema,
  async (input) => {
    await enforceRateLimit(`register:${await clientIp()}`, 10, 3600);
    const existing = await db.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new AppError("An account with this email already exists.", "CONFLICT", { email: ["An account with this email already exists."] });
    }
    const user = await db.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        preferences: { create: {} },
        profile: { create: {} },
      },
    });
    await sendVerificationEmail(user);
    await audit({ actorId: user.id, action: "user.register", entityType: "User", entityId: user.id });
    await createSession(user.id);
    redirect(safeNext(input.next) === "/dashboard" ? "/onboarding" : safeNext(input.next));
  },
);

export const loginAction = defineAction(
  loginSchema,
  async (input) => {
    const ip = await clientIp();
    await enforceRateLimit(`login:ip:${ip}`, 30, 900);
    await enforceRateLimit(`login:email:${input.email}`, 10, 900);
    const user = await db.user.findUnique({ where: { email: input.email } });
    const invalid = new AppError("Incorrect email or password.", "UNAUTHENTICATED");
    if (!user || !user.passwordHash || user.deletedAt) {
      // Equalise timing with a real hash comparison.
      await verifyPassword(input.password, await dummyHash());
      throw invalid;
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppError("This account is temporarily locked after several failed attempts. Try again in a few minutes or reset your password.", "RATE_LIMITED");
    }
    if (!(await verifyPassword(input.password, user.passwordHash))) {
      const failed = user.failedLoginCount + 1;
      await db.user.update({
        where: { id: user.id },
        data: { failedLoginCount: failed, lockedUntil: failed >= 8 ? new Date(Date.now() + 15 * 60_000) : null },
      });
      await audit({ actorId: user.id, action: "auth.login_failed", entityType: "User", entityId: user.id });
      throw invalid;
    }
    // Upgrade hashes made with an older work factor while we have the plaintext.
    const rehash = needsRehash(user.passwordHash) ? await hashPassword(input.password) : undefined;
    const updateUser = db.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date(), ...(rehash ? { passwordHash: rehash } : {}) },
    });
    if (user.twoFactorEnabled && user.twoFactorSecret) {
      await Promise.all([updateUser, createSession(user.id, { twoFactorPending: true })]);
      redirect(`/two-factor?next=${encodeURIComponent(safeNext(input.next))}`);
    }
    await Promise.all([updateUser, createSession(user.id), audit({ actorId: user.id, action: "auth.login", entityType: "User", entityId: user.id })]);
    redirect(safeNext(input.next));
  },
);

export const verifyTwoFactorAction = defineAction(twoFactorSchema, async (input) => {
  const session = await getSession();
  if (!session || !session.twoFactorPending) redirect("/login");
  await enforceRateLimit(`2fa:${session.userId}`, 8, 600);
  const user = await db.user.findUniqueOrThrow({ where: { id: session.userId } });
  if (!user.twoFactorSecret || !verifyTotp(decrypt(user.twoFactorSecret), input.code)) {
    throw new AppError("That code didn't match. Check your authenticator app and try again.", "UNAUTHENTICATED", { code: ["Invalid code."] });
  }
  await upgradeSession(session.id);
  await audit({ actorId: user.id, action: "auth.login", entityType: "User", entityId: user.id, metadata: { twoFactor: true } });
  redirect(safeNext(input.next));
});

export async function logoutAction() {
  const session = await getSession();
  if (session) await audit({ actorId: session.userId, action: "auth.logout", entityType: "User", entityId: session.userId });
  await destroySession();
  redirect("/login");
}

export const forgotPasswordAction = defineAction(forgotSchema, async (input) => {
  await enforceRateLimit(`forgot:${await clientIp()}`, 5, 900);
  const user = await db.user.findUnique({ where: { email: input.email } });
  if (user && !user.deletedAt) {
    const token = await issueToken(user.id, "PASSWORD_RESET");
    await sendEmail({
      to: user.email,
      subject: "Reset your Klasio password",
      ...emailLayout("Reset your password", "Someone asked to reset the password for your account. The link is valid for one hour. If this wasn't you, ignore this email — your password won't change.", {
        label: "Choose a new password",
        url: `${env.APP_URL}/reset-password?token=${token}`,
      }),
    });
  }
  // Same response either way so accounts can't be enumerated.
  return ok(null, "If an account exists for that email, a reset link is on its way.");
});

export const resetPasswordAction = defineAction(
  resetSchema,
  async (input) => {
    const record = await db.verificationToken.findUnique({ where: { tokenHash: sha256(input.token) } });
    if (!record || record.type !== "PASSWORD_RESET" || record.usedAt || record.expiresAt < new Date()) {
      throw new AppError("This reset link is invalid or has expired. Request a new one.");
    }
    await db.$transaction([
      db.user.update({
        where: { id: record.userId },
        // A successful reset proves control of the mailbox, so the email counts as verified.
        data: { passwordHash: await hashPassword(input.password), failedLoginCount: 0, lockedUntil: null, emailVerifiedAt: new Date() },
      }),
      db.verificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      db.session.deleteMany({ where: { userId: record.userId } }),
    ]);
    await audit({ actorId: record.userId, action: "auth.password_reset", entityType: "User", entityId: record.userId });
    redirect("/login?reset=1");
  },
);

export const resendVerificationAction = defineAction(z.object({}), async () => {
  const viewer = await actionViewer();
  if (viewer.user.emailVerifiedAt) return ok(null, "Your email is already verified.");
  await enforceRateLimit(`resend:${viewer.user.id}`, 3, 900);
  await sendVerificationEmail(viewer.user);
  return ok(null, "Verification email sent.");
});

export const switchInstitutionAction = defineAction(z.object({ institutionId: zf.id() }), async ({ institutionId }) => {
  const viewer = await actionViewer();
  if (!viewer.institutions.some((i) => i.id === institutionId)) throw new AppError("You're not a member of that institution.", "FORBIDDEN");
  await db.session.update({ where: { id: viewer.sessionId }, data: { activeInstitution: institutionId } });
  return ok(null);
});
