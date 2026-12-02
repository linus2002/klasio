"use server";

import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden } from "@/server/errors";
import { actionInstitutionViewer, assertPermission } from "@/server/authz/viewer";
import { PERMISSIONS } from "@/server/authz/permissions";
import { audit } from "@/server/audit";
import { readPolicy } from "@/config/policies";
import { institutionProfileSchema, permissionOverrideSchema, policySchemaForm } from "./schemas";

export const updateInstitutionProfileAction = defineAction(institutionProfileSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "institution.settings");
  if (!Intl.supportedValuesOf("timeZone").includes(input.timezone)) throw new AppError("Choose a valid time zone.");
  await db.institution.update({
    where: { id: viewer.institution.id },
    data: { name: input.name, type: input.type, country: input.country ?? null, timezone: input.timezone, address: input.address ?? null, email: input.email ?? null, phone: input.phone ?? null },
  });
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "institution.update_profile", entityType: "Institution", entityId: viewer.institution.id });
  return ok(null, "Institution profile saved.");
});

export const updatePoliciesAction = defineAction(policySchemaForm, async (input) => {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "institution.settings");
  const current = await db.institution.findUniqueOrThrow({ where: { id: viewer.institution.id }, select: { settings: true } });
  const before = readPolicy(current.settings);
  const next = { ...(current.settings as Record<string, unknown>), ...input };
  await db.institution.update({ where: { id: viewer.institution.id }, data: { settings: next as Prisma.InputJsonValue } });
  const changed = Object.keys(input).filter((k) => before[k as keyof typeof before] !== input[k as keyof typeof input]);
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "institution.update_policies", entityType: "Institution", entityId: viewer.institution.id, metadata: { changed } });
  return ok(null, "Policies saved.");
});

/** Lock-out protection: administrators always keep these. */
const PROTECTED = new Set(["institution.settings", "roles.manage", "users.manage"]);

export const setPermissionOverrideAction = defineAction(permissionOverrideSchema, async ({ role, permission, state }) => {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "roles.manage");
  if (!(permission in PERMISSIONS)) throw new AppError("Unknown permission.");
  if (role === "INSTITUTION_ADMIN" && PROTECTED.has(permission) && state === "deny") throw forbidden("Administrators can't lose this permission — it would lock everyone out of settings.");
  const institutionId = viewer.institution.id;
  if (state === "default") {
    await db.rolePermissionOverride.deleteMany({ where: { institutionId, role, permission } });
  } else {
    await db.rolePermissionOverride.upsert({
      where: { institutionId_role_permission: { institutionId, role, permission } },
      create: { institutionId, role, permission, allowed: state === "allow" },
      update: { allowed: state === "allow" },
    });
  }
  await audit({ actorId: viewer.user.id, institutionId, action: "roles.override", entityType: "RolePermissionOverride", entityId: `${role}:${permission}`, metadata: { state } });
  return ok(null, "Permission updated.");
});
