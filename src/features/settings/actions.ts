"use server";

import QRCode from "qrcode";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, notFound } from "@/server/errors";
import { actionViewer } from "@/server/authz/viewer";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { destroyAllSessions } from "@/server/auth/session";
import { createTotpSecret, totpUri, verifyTotp } from "@/server/auth/totp";
import { decrypt, encrypt } from "@/server/crypto";
import { enforceRateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import {
  avatarSchema,
  changePasswordSchema,
  deletionSchema,
  disableTotpSchema,
  emptySchema,
  localeSchema,
  profileSchema,
  sessionIdSchema,
  totpCodeSchema,
} from "./schemas";
import { DELETION_GRACE_DAYS } from "./server";

export const updateProfileAction = defineAction(profileSchema, async (input) => {
  const viewer = await actionViewer();
  await db.user.update({
    where: { id: viewer.user.id },
    data: {
      name: input.name,
      profile: {
        upsert: {
          create: { bio: input.bio, phone: input.phone, pronouns: input.pronouns },
          update: { bio: input.bio ?? null, phone: input.phone ?? null, pronouns: input.pronouns ?? null },
        },
      },
    },
  });
  return ok(null, "Profile saved.");
});

export const updateAvatarAction = defineAction(avatarSchema, async ({ fileId }) => {
  const viewer = await actionViewer();
  if (fileId) {
    const file = await db.storedFile.findFirst({ where: { id: fileId, ownerId: viewer.user.id, deletedAt: null } });
    if (!file || !file.mimeType.startsWith("image/")) throw new AppError("Choose a PNG, JPEG, GIF or WebP image.");
  }
  await db.user.update({ where: { id: viewer.user.id }, data: { avatarKey: fileId } });
  return ok(null, fileId ? "Profile photo updated." : "Profile photo removed.");
});

export const updateLocaleAction = defineAction(localeSchema, async ({ locale }) => {
  const viewer = await actionViewer();
  await db.userPreference.upsert({ where: { userId: viewer.user.id }, create: { userId: viewer.user.id, locale }, update: { locale } });
  return ok(null, "Language saved.");
});

export const changePasswordAction = defineAction(changePasswordSchema, async ({ current, password }) => {
  const viewer = await actionViewer();
  await enforceRateLimit(`pwchange:${viewer.user.id}`, 5, 900);
  const user = await db.user.findUniqueOrThrow({ where: { id: viewer.user.id } });
  if (!user.passwordHash || !(await verifyPassword(current, user.passwordHash))) {
    throw new AppError("Your current password is incorrect.", "BAD_REQUEST", { current: ["Incorrect password."] });
  }
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } });
  await destroyAllSessions(user.id, viewer.sessionId);
  await audit({ actorId: user.id, action: "auth.password_change", entityType: "User", entityId: user.id });
  return ok(null, "Password changed. Other devices were signed out.");
});

export const revokeSessionAction = defineAction(sessionIdSchema, async ({ sessionId }) => {
  const viewer = await actionViewer();
  if (sessionId === viewer.sessionId) throw new AppError("Use sign out to end your current session.");
  const res = await db.session.deleteMany({ where: { id: sessionId, userId: viewer.user.id } });
  if (!res.count) throw notFound("That session already ended.");
  await audit({ actorId: viewer.user.id, action: "auth.session_revoked", entityType: "Session", entityId: sessionId });
  return ok(null, "Session signed out.");
});

export const revokeOtherSessionsAction = defineAction(emptySchema, async () => {
  const viewer = await actionViewer();
  await destroyAllSessions(viewer.user.id, viewer.sessionId);
  await audit({ actorId: viewer.user.id, action: "auth.sessions_revoked", entityType: "User", entityId: viewer.user.id });
  return ok(null, "Signed out of all other devices.");
});

/** Step 1: generate a secret (stored sealed but not yet enabled) and return a QR code. */
export const startTwoFactorAction = defineAction(emptySchema, async () => {
  const viewer = await actionViewer();
  if (viewer.user.twoFactorEnabled) throw new AppError("Two-step verification is already on.");
  const secret = createTotpSecret();
  await db.user.update({ where: { id: viewer.user.id }, data: { twoFactorSecret: encrypt(secret), twoFactorEnabled: false } });
  const uri = totpUri(secret, viewer.user.email);
  const qr = await QRCode.toDataURL(uri, { margin: 1, width: 220 });
  return ok({ secret, qr });
});

/** Step 2: confirm the authenticator works, then enable. */
export const confirmTwoFactorAction = defineAction(totpCodeSchema, async ({ code }) => {
  const viewer = await actionViewer();
  await enforceRateLimit(`2fa-setup:${viewer.user.id}`, 10, 600);
  const user = await db.user.findUniqueOrThrow({ where: { id: viewer.user.id } });
  if (!user.twoFactorSecret) throw new AppError("Start the setup again.");
  if (!verifyTotp(decrypt(user.twoFactorSecret), code)) throw new AppError("That code didn't match. Check the time on your device and try again.", "BAD_REQUEST", { code: ["Invalid code."] });
  await db.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });
  await audit({ actorId: user.id, action: "auth.2fa_enabled", entityType: "User", entityId: user.id });
  return ok(null, "Two-step verification is on.");
});

export const disableTwoFactorAction = defineAction(disableTotpSchema, async ({ password, code }) => {
  const viewer = await actionViewer();
  await enforceRateLimit(`2fa-disable:${viewer.user.id}`, 5, 900);
  const user = await db.user.findUniqueOrThrow({ where: { id: viewer.user.id } });
  if (!user.passwordHash || !(await verifyPassword(password, user.passwordHash))) throw new AppError("Incorrect password.", "BAD_REQUEST", { password: ["Incorrect password."] });
  if (!user.twoFactorSecret || !verifyTotp(decrypt(user.twoFactorSecret), code)) throw new AppError("Invalid code.", "BAD_REQUEST", { code: ["Invalid code."] });
  await db.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false, twoFactorSecret: null } });
  await audit({ actorId: user.id, action: "auth.2fa_disabled", entityType: "User", entityId: user.id });
  return ok(null, "Two-step verification is off.");
});

export const requestDeletionAction = defineAction(deletionSchema, async ({ password }) => {
  const viewer = await actionViewer();
  const user = await db.user.findUniqueOrThrow({ where: { id: viewer.user.id } });
  if (!user.passwordHash || !(await verifyPassword(password, user.passwordHash))) throw new AppError("Incorrect password.", "BAD_REQUEST", { password: ["Incorrect password."] });
  const pending = await db.privacyRequest.findFirst({ where: { userId: user.id, type: "deletion", status: "pending" } });
  if (pending) throw new AppError("A deletion request is already scheduled.");
  if (user.platformRole === "SYSTEM_ADMIN") throw new AppError("System administrators must hand over the role before deleting their account.");
  const scheduledFor = new Date(Date.now() + DELETION_GRACE_DAYS * 86400_000);
  await db.privacyRequest.create({ data: { userId: user.id, type: "deletion", scheduledFor } });
  await audit({ actorId: user.id, action: "privacy.deletion_requested", entityType: "User", entityId: user.id, metadata: { scheduledFor: scheduledFor.toISOString() } });
  return ok(null, `Deletion scheduled. You can cancel it until ${scheduledFor.toDateString()}.`);
});

export const cancelDeletionAction = defineAction(emptySchema, async () => {
  const viewer = await actionViewer();
  const res = await db.privacyRequest.updateMany({ where: { userId: viewer.user.id, type: "deletion", status: "pending" }, data: { status: "cancelled" } });
  if (!res.count) throw notFound("There is no pending deletion request.");
  await audit({ actorId: viewer.user.id, action: "privacy.deletion_cancelled", entityType: "User", entityId: viewer.user.id });
  return ok(null, "Account deletion cancelled.");
});
