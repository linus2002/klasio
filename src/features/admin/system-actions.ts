"use server";

import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionViewer } from "@/server/authz/viewer";
import { sendAccountSetupEmail } from "@/server/auth/tokens";
import { randomCode } from "@/server/crypto";
import { audit } from "@/server/audit";
import { slugify } from "@/features/onboarding/schemas";
import { institutionStatusSchema, platformRoleSchema, systemInstitutionSchema } from "./schemas";

async function systemViewer() {
  const viewer = await actionViewer();
  if (!viewer.isSystemAdmin) throw forbidden("System administrators only.");
  return viewer;
}

export const createInstitutionSystemAction = defineAction(systemInstitutionSchema, async (input) => {
  const viewer = await systemViewer();
  if (!Intl.supportedValuesOf("timeZone").includes(input.timezone)) throw new AppError("Choose a valid time zone.");
  let slug = slugify(input.name);
  if (await db.institution.findUnique({ where: { slug } })) slug = `${slug}-${randomCode(4)}`;
  const institution = await db.institution.create({ data: { name: input.name, slug, type: input.type, timezone: input.timezone, country: input.country } });
  let admin = await db.user.findUnique({ where: { email: input.adminEmail } });
  if (admin?.deletedAt) throw new AppError("That email belongs to a deleted account.");
  if (!admin) admin = await db.user.create({ data: { name: input.adminName, email: input.adminEmail, preferences: { create: {} }, profile: { create: {} } } });
  await db.institutionMembership.create({ data: { userId: admin.id, institutionId: institution.id, role: "INSTITUTION_ADMIN", title: "Administrator" } });
  if (!admin.passwordHash) await sendAccountSetupEmail(admin, institution.name);
  await audit({ actorId: viewer.user.id, institutionId: institution.id, action: "system.institution_create", entityType: "Institution", entityId: institution.id, metadata: { admin: input.adminEmail } });
  return ok(institution.id, `${institution.name} created. ${input.adminName} is its administrator.`);
});

export const setInstitutionStatusAction = defineAction(institutionStatusSchema, async ({ institutionId, status }) => {
  const viewer = await systemViewer();
  const inst = await db.institution.findUnique({ where: { id: institutionId } });
  if (!inst || inst.deletedAt) throw notFound();
  await db.institution.update({ where: { id: institutionId }, data: { status } });
  if (status === "suspended") await db.session.updateMany({ where: { activeInstitution: institutionId }, data: { activeInstitution: null } });
  await audit({ actorId: viewer.user.id, institutionId, action: `system.institution_${status === "active" ? "reactivate" : "suspend"}`, entityType: "Institution", entityId: institutionId });
  return ok(null, status === "active" ? "Institution reactivated." : "Institution suspended. Its members can no longer access it.");
});

export const setPlatformRoleAction = defineAction(platformRoleSchema, async ({ userId, platformRole }) => {
  const viewer = await systemViewer();
  if (userId === viewer.user.id && platformRole !== "SYSTEM_ADMIN") throw forbidden("You can't remove your own system administrator role.");
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt) throw notFound();
  await db.user.update({ where: { id: userId }, data: { platformRole } });
  await audit({ actorId: viewer.user.id, action: "system.platform_role", entityType: "User", entityId: userId, metadata: { platformRole } });
  return ok(null, platformRole === "SYSTEM_ADMIN" ? `${user.name} is now a system administrator.` : `${user.name} is no longer a system administrator.`);
});
