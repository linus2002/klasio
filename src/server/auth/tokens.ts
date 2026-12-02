import "server-only";
import { db } from "../db";
import { env } from "../env";
import { randomToken, sha256 } from "../crypto";
import { emailLayout, sendEmail } from "../email";

/** Issue a single-use token (invalidating older ones of the same type). Returns the raw token. */
export async function issueToken(userId: string, type: "EMAIL_VERIFY" | "PASSWORD_RESET", hours?: number) {
  const token = randomToken(32);
  await db.verificationToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } });
  await db.verificationToken.create({
    data: {
      userId,
      type,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + (hours ?? (type === "EMAIL_VERIFY" ? 48 : 1)) * 3600_000),
    },
  });
  return token;
}

export async function sendVerificationEmail(user: { id: string; email: string; name: string }) {
  const token = await issueToken(user.id, "EMAIL_VERIFY");
  await sendEmail({
    to: user.email,
    subject: "Verify your email address",
    ...emailLayout(`Welcome to Klasio, ${user.name.split(" ")[0]}`, "Confirm your email address to finish setting up your account. The link is valid for 48 hours.", {
      label: "Verify email",
      url: `${env.APP_URL}/verify-email?token=${token}`,
    }),
  });
}

/** Account created by an administrator: send a set-password link valid for 7 days. */
export async function sendAccountSetupEmail(user: { id: string; email: string; name: string }, institutionName: string) {
  const token = await issueToken(user.id, "PASSWORD_RESET", 24 * 7);
  await sendEmail({
    to: user.email,
    subject: `Your ${institutionName} account on Klasio`,
    ...emailLayout(`Hi ${user.name.split(" ")[0]}, your account is ready`, `${institutionName} created a Klasio account for you. Choose a password to sign in. This link is valid for 7 days.`, {
      label: "Set your password",
      url: `${env.APP_URL}/reset-password?token=${token}`,
    }),
  });
}

export async function consumeEmailVerification(token: string): Promise<"ok" | "invalid"> {
  const record = await db.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!record || record.type !== "EMAIL_VERIFY" || record.usedAt || record.expiresAt < new Date()) return "invalid";
  await db.$transaction([
    db.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } }),
    db.verificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
  ]);
  return "ok";
}
