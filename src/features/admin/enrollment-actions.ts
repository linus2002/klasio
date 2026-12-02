"use server";

import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, notFound } from "@/server/errors";
import { actionInstitutionViewer, assertPermission } from "@/server/authz/viewer";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications";
import { createEnrollmentSchema, decideEnrollmentSchema, placeEnrollmentSchema } from "./schemas";

async function enrollmentViewer() {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "enrollment.manage");
  return viewer;
}

async function validatePlacement(institutionId: string, p: { academicYearId?: string; programId?: string; sectionId?: string }, excludeEnrollmentId?: string) {
  if (p.academicYearId && !(await db.academicYear.findFirst({ where: { id: p.academicYearId, institutionId } }))) throw new AppError("That school year doesn't exist.");
  if (p.programId && !(await db.program.findFirst({ where: { id: p.programId, institutionId } }))) throw new AppError("That program doesn't exist.");
  if (p.sectionId) {
    const section = await db.section.findFirst({ where: { id: p.sectionId, institutionId } });
    if (!section) throw new AppError("That section doesn't exist.");
    if (section.capacity) {
      const filled = await db.enrollment.count({ where: { sectionId: section.id, status: "APPROVED", ...(excludeEnrollmentId ? { id: { not: excludeEnrollmentId } } : {}) } });
      if (filled >= section.capacity) throw new AppError(`${section.name} is full (${section.capacity} students).`);
    }
  }
}

async function names(p: { sectionId?: string | null; programId?: string | null }) {
  const [section, program] = await Promise.all([
    p.sectionId ? db.section.findUnique({ where: { id: p.sectionId }, select: { name: true } }) : null,
    p.programId ? db.program.findUnique({ where: { id: p.programId }, select: { name: true } }) : null,
  ]);
  return [program?.name, section?.name].filter(Boolean).join(" · ") || null;
}

export const createEnrollmentAction = defineAction(createEnrollmentSchema, async (input) => {
  const viewer = await enrollmentViewer();
  const institutionId = viewer.institution.id;
  const student = await db.institutionMembership.findFirst({ where: { userId: input.studentId, institutionId, role: "STUDENT" } });
  if (!student) throw new AppError("Choose a student from your institution. Add new students from People first.");
  if (input.academicYearId && (await db.enrollment.findFirst({ where: { studentId: input.studentId, academicYearId: input.academicYearId, status: { in: ["PENDING", "APPROVED"] } } }))) {
    throw new AppError("This student already has an active enrollment for that school year.");
  }
  await validatePlacement(institutionId, input);
  const enrollment = await db.enrollment.create({
    data: {
      institutionId,
      studentId: input.studentId,
      academicYearId: input.academicYearId,
      programId: input.programId,
      sectionId: input.sectionId,
      notes: input.notes,
      events: { create: { type: "created", toValue: await names(input), note: input.notes, actorId: viewer.user.id } },
    },
  });
  await audit({ actorId: viewer.user.id, institutionId, action: "enrollment.create", entityType: "Enrollment", entityId: enrollment.id });
  return ok(enrollment.id, "Enrollment created and waiting for approval.");
});

export const decideEnrollmentAction = defineAction(decideEnrollmentSchema, async ({ enrollmentId, decision, note }) => {
  const viewer = await enrollmentViewer();
  const institutionId = viewer.institution.id;
  const e = await db.enrollment.findUnique({ where: { id: enrollmentId } });
  if (!e || e.institutionId !== institutionId) throw notFound();
  if (decision === "APPROVED" && e.status !== "PENDING") throw new AppError("Only pending enrollments can be approved.");
  if (decision === "REJECTED" && e.status !== "PENDING") throw new AppError("Only pending enrollments can be rejected.");
  if (decision === "WITHDRAWN" && e.status !== "APPROVED" && e.status !== "PENDING") throw new AppError("This enrollment is already closed.");
  if (decision === "APPROVED") await validatePlacement(institutionId, { sectionId: e.sectionId ?? undefined }, e.id);
  await db.enrollment.update({
    where: { id: enrollmentId },
    data: {
      status: decision,
      decidedById: viewer.user.id,
      decidedAt: new Date(),
      events: { create: { type: decision.toLowerCase(), fromValue: e.status, toValue: decision, note, actorId: viewer.user.id } },
    },
  });
  const message = { APPROVED: "Your enrollment was approved.", REJECTED: "Your enrollment application was not approved.", WITHDRAWN: "Your enrollment was withdrawn." }[decision];
  await notify({ userIds: [e.studentId], institutionId, category: "ADMIN", title: message, body: note, link: "/dashboard" });
  await audit({ actorId: viewer.user.id, institutionId, action: `enrollment.${decision.toLowerCase()}`, entityType: "Enrollment", entityId: enrollmentId });
  return ok(null, { APPROVED: "Enrollment approved.", REJECTED: "Enrollment rejected.", WITHDRAWN: "Enrollment withdrawn." }[decision]);
});

/** Change school year, program or section; recorded as a transfer when the section changes. */
export const placeEnrollmentAction = defineAction(placeEnrollmentSchema, async ({ enrollmentId, academicYearId, programId, sectionId, note }) => {
  const viewer = await enrollmentViewer();
  const institutionId = viewer.institution.id;
  const e = await db.enrollment.findUnique({ where: { id: enrollmentId } });
  if (!e || e.institutionId !== institutionId) throw notFound();
  if (e.status !== "PENDING" && e.status !== "APPROVED") throw new AppError("Closed enrollments can't be changed.");
  await validatePlacement(institutionId, { academicYearId, programId, sectionId: sectionId !== e.sectionId ? sectionId : undefined }, e.id);
  const from = await names(e);
  const to = await names({ sectionId: sectionId ?? null, programId: programId ?? null });
  const sectionChanged = (sectionId ?? null) !== e.sectionId;
  await db.enrollment.update({
    where: { id: enrollmentId },
    data: {
      academicYearId: academicYearId ?? null,
      programId: programId ?? null,
      sectionId: sectionId ?? null,
      events: { create: { type: sectionChanged && e.sectionId ? "section_changed" : "placement_updated", fromValue: from, toValue: to, note, actorId: viewer.user.id } },
    },
  });
  if (sectionChanged && e.status === "APPROVED") {
    await notify({ userIds: [e.studentId], institutionId, category: "ADMIN", title: "Your section was updated", body: to ?? undefined, link: "/dashboard" });
  }
  await audit({ actorId: viewer.user.id, institutionId, action: sectionChanged ? "enrollment.transfer" : "enrollment.update", entityType: "Enrollment", entityId: enrollmentId });
  return ok(null, sectionChanged ? "Section updated." : "Enrollment updated.");
});
