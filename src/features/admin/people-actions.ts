"use server";

import type { InstitutionRole } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionInstitutionViewer, assertPermission } from "@/server/authz/viewer";
import { enforceRateLimit } from "@/server/rate-limit";
import { sendAccountSetupEmail } from "@/server/auth/tokens";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications";
import {
  addPersonSchema,
  guardianIdSchema,
  guardianLinkSchema,
  importSchema,
  memberDetailsSchema,
  membershipStatusSchema,
  resendSetupSchema,
  setRolesSchema,
} from "./schemas";
import { addPerson, assertAdminRemains, assertCanGrant, parseCsv } from "./server";

async function peopleViewer() {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "users.manage");
  return viewer;
}

export const addPersonAction = defineAction(addPersonSchema, async (input) => {
  const viewer = await peopleViewer();
  await enforceRateLimit(`people:${viewer.user.id}`, 200, 3600);
  const res = await addPerson(viewer, input);
  return ok(res.user.id, res.created ? `${input.name} added. A set-password email is on its way.` : res.added ? `${res.user.name} now has the new role.` : `${res.user.name} already had these roles.`);
});

const ROLE_ALIASES: Record<string, InstitutionRole> = {
  student: "STUDENT",
  teacher: "TEACHER",
  ta: "TEACHING_ASSISTANT",
  "teaching assistant": "TEACHING_ASSISTANT",
  teaching_assistant: "TEACHING_ASSISTANT",
  parent: "PARENT",
  guardian: "PARENT",
  registrar: "REGISTRAR",
  admin: "INSTITUTION_ADMIN",
  institution_admin: "INSTITUTION_ADMIN",
};

export const importPeopleAction = defineAction(importSchema, async ({ csv }) => {
  const viewer = await peopleViewer();
  await enforceRateLimit(`import:${viewer.user.id}`, 10, 3600);
  const rows = parseCsv(csv);
  if (rows[0] && rows[0].map((h) => h.toLowerCase()).join(",").startsWith("name,email")) rows.shift();
  if (rows.length > 500) throw new AppError("Import up to 500 people at a time.");
  const results: { line: number; email: string; status: "added" | "updated" | "error"; message: string }[] = [];
  for (const [i, r] of rows.entries()) {
    const [name = "", rawEmail = "", rawRole = "", externalId = ""] = r;
    const email = rawEmail.toLowerCase();
    const role = ROLE_ALIASES[rawRole.toLowerCase()];
    const line = i + 1;
    if (name.length < 2) {
      results.push({ line, email, status: "error", message: "Name is missing." });
      continue;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      results.push({ line, email, status: "error", message: "Invalid email." });
      continue;
    }
    if (!role) {
      results.push({ line, email, status: "error", message: `Unknown role "${rawRole}".` });
      continue;
    }
    try {
      const res = await addPerson(viewer, { name, email, roles: [role], externalId: externalId || undefined });
      results.push({ line, email, status: res.created ? "added" : "updated", message: res.created ? "Account created, setup email sent." : res.added ? "Role added." : "Already a member." });
    } catch (e) {
      results.push({ line, email, status: "error", message: e instanceof AppError ? e.message : "Could not add this person." });
    }
  }
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "people.import", entityType: "Institution", entityId: viewer.institution.id, metadata: { rows: rows.length } });
  const okCount = results.filter((r) => r.status !== "error").length;
  return ok(results, `${okCount} of ${results.length} rows imported.`);
});

export const setRolesAction = defineAction(setRolesSchema, async ({ userId, roles }) => {
  const viewer = await peopleViewer();
  const institutionId = viewer.institution.id;
  const existing = await db.institutionMembership.findMany({ where: { userId, institutionId } });
  if (!existing.length) throw notFound("This person isn't a member of your institution.");
  const adding = roles.filter((r) => !existing.some((e) => e.role === r));
  const removing = existing.filter((e) => !roles.includes(e.role));
  assertCanGrant(viewer, [...adding, ...removing.map((r) => r.role)]);
  if (removing.some((r) => r.role === "INSTITUTION_ADMIN")) {
    if (userId === viewer.user.id) throw forbidden("You can't remove your own administrator role.");
    await assertAdminRemains(institutionId, userId);
  }
  const template = existing[0]!;
  await db.$transaction([
    db.institutionMembership.deleteMany({ where: { id: { in: removing.map((r) => r.id) } } }),
    ...adding.map((role) =>
      db.institutionMembership.create({ data: { userId, institutionId, role, departmentId: template.departmentId, title: template.title, status: template.status } }),
    ),
  ]);
  // Keep the external ID if its row was removed.
  const keptExternal = existing.find((e) => e.externalId);
  if (keptExternal && removing.some((r) => r.id === keptExternal.id)) {
    const first = await db.institutionMembership.findFirst({ where: { userId, institutionId }, orderBy: { createdAt: "asc" } });
    if (first) await db.institutionMembership.update({ where: { id: first.id }, data: { externalId: keptExternal.externalId } });
  }
  await audit({ actorId: viewer.user.id, institutionId, action: "people.roles", entityType: "User", entityId: userId, metadata: { roles } });
  return ok(null, "Roles updated.");
});

export const setMembershipStatusAction = defineAction(membershipStatusSchema, async ({ userId, status }) => {
  const viewer = await peopleViewer();
  const institutionId = viewer.institution.id;
  if (userId === viewer.user.id) throw forbidden("You can't suspend your own account.");
  const memberships = await db.institutionMembership.findMany({ where: { userId, institutionId } });
  if (!memberships.length) throw notFound();
  assertCanGrant(viewer, memberships.map((m) => m.role));
  if (status === "SUSPENDED" && memberships.some((m) => m.role === "INSTITUTION_ADMIN")) await assertAdminRemains(institutionId, userId);
  await db.institutionMembership.updateMany({ where: { userId, institutionId }, data: { status } });
  if (status === "SUSPENDED") {
    // End sessions so the change takes effect immediately for this institution.
    await db.session.updateMany({ where: { userId, activeInstitution: institutionId }, data: { activeInstitution: null } });
  }
  await audit({ actorId: viewer.user.id, institutionId, action: status === "SUSPENDED" ? "people.suspend" : "people.reactivate", entityType: "User", entityId: userId });
  return ok(null, status === "SUSPENDED" ? "Access suspended." : "Access restored.");
});

export const updateMemberDetailsAction = defineAction(memberDetailsSchema, async ({ userId, departmentId, externalId, title }) => {
  const viewer = await peopleViewer();
  const institutionId = viewer.institution.id;
  const memberships = await db.institutionMembership.findMany({ where: { userId, institutionId }, orderBy: { createdAt: "asc" } });
  if (!memberships.length) throw notFound();
  if (departmentId && !(await db.department.findFirst({ where: { id: departmentId, institutionId } }))) throw new AppError("That department doesn't exist.");
  if (externalId) {
    const clash = await db.institutionMembership.findFirst({ where: { institutionId, externalId, userId: { not: userId } } });
    if (clash) throw new AppError("That ID is already assigned to someone else.", "CONFLICT", { externalId: ["Already in use."] });
  }
  await db.$transaction([
    db.institutionMembership.updateMany({ where: { userId, institutionId }, data: { departmentId: departmentId ?? null, title: title ?? null, externalId: null } }),
    db.institutionMembership.update({ where: { id: memberships[0]!.id }, data: { externalId: externalId ?? null } }),
  ]);
  await audit({ actorId: viewer.user.id, institutionId, action: "people.update", entityType: "User", entityId: userId });
  return ok(null, "Details saved.");
});

export const resendSetupAction = defineAction(resendSetupSchema, async ({ userId }) => {
  const viewer = await peopleViewer();
  await enforceRateLimit(`setup:${userId}`, 3, 3600);
  const member = await db.institutionMembership.findFirst({ where: { userId, institutionId: viewer.institution.id }, include: { user: true } });
  if (!member) throw notFound();
  if (member.user.passwordHash) throw new AppError("This person has already set a password. They can use “Forgot password” if needed.");
  await sendAccountSetupEmail(member.user, viewer.institution.name);
  return ok(null, "Setup email sent again.");
});

export const linkGuardianAction = defineAction(guardianLinkSchema, async ({ guardianEmail, studentId, relationship }) => {
  const viewer = await peopleViewer();
  const institutionId = viewer.institution.id;
  const student = await db.institutionMembership.findFirst({ where: { userId: studentId, institutionId, role: "STUDENT" }, include: { user: true } });
  if (!student) throw new AppError("Choose a student from your institution.");
  let guardian = await db.user.findUnique({ where: { email: guardianEmail } });
  if (!guardian) {
    const res = await addPerson(viewer, { name: guardianEmail.split("@")[0]!, email: guardianEmail, roles: ["PARENT"] });
    guardian = res.user;
  } else {
    if (guardian.id === studentId) throw new AppError("A student can't be their own guardian.");
    await db.institutionMembership.upsert({
      where: { userId_institutionId_role: { userId: guardian.id, institutionId, role: "PARENT" } },
      create: { userId: guardian.id, institutionId, role: "PARENT" },
      update: { status: "ACTIVE" },
    });
  }
  await db.guardianLink.upsert({
    where: { guardianId_studentId: { guardianId: guardian.id, studentId } },
    create: { institutionId, guardianId: guardian.id, studentId, relationship },
    update: { relationship, status: "ACTIVE" },
  });
  await notify({ userIds: [guardian.id], institutionId, category: "ADMIN", title: `You're now connected to ${student.user.name}`, body: "You can follow their progress, attendance and announcements.", link: "/children" });
  await audit({ actorId: viewer.user.id, institutionId, action: "people.guardian_link", entityType: "GuardianLink", entityId: studentId, metadata: { guardianId: guardian.id } });
  return ok(null, "Guardian connected.");
});

export const unlinkGuardianAction = defineAction(guardianIdSchema, async ({ linkId }) => {
  const viewer = await peopleViewer();
  const link = await db.guardianLink.findUnique({ where: { id: linkId } });
  if (!link || link.institutionId !== viewer.institution.id) throw notFound();
  await db.guardianLink.update({ where: { id: linkId }, data: { status: "REVOKED" } });
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "people.guardian_unlink", entityType: "GuardianLink", entityId: linkId });
  return ok(null, "Guardian disconnected.");
});
