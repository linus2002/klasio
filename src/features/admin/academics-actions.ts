"use server";

import { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, notFound } from "@/server/errors";
import { actionInstitutionViewer, assertPermission } from "@/server/authz/viewer";
import { audit } from "@/server/audit";
import { deleteEntitySchema, departmentSchema, gradingScaleSchema, programSchema, sectionSchema, subjectSchema, termSchema, yearSchema } from "./schemas";

async function academicsViewer() {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "academics.manage");
  return viewer;
}

/** Turn unique-constraint violations into a friendly message. */
async function guard<T>(fn: () => Promise<T>, what: string): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new AppError(`A ${what} with that name or code already exists.`, "CONFLICT");
    throw e;
  }
}

async function assertOwned(model: "academicYear" | "term" | "department" | "program" | "subject" | "section" | "gradingScale", id: string, institutionId: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = await (db[model] as any).findFirst({ where: { id, institutionId } });
  if (!row) throw notFound();
  return row;
}

async function refExists(model: "department" | "program" | "academicYear" | "section", id: string | undefined, institutionId: string) {
  if (!id) return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (!(await (db[model] as any).findFirst({ where: { id, institutionId } }))) throw new AppError("A selected item no longer exists. Refresh and try again.");
}

export const saveYearAction = defineAction(yearSchema, async ({ id, name, startDate, endDate, isCurrent }) => {
  const viewer = await academicsViewer();
  const institutionId = viewer.institution.id;
  if (id) await assertOwned("academicYear", id, institutionId);
  const saved = await guard(
    () =>
      db.$transaction(async (tx) => {
        if (isCurrent) await tx.academicYear.updateMany({ where: { institutionId }, data: { isCurrent: false } });
        const data = { name, startDate: startDate!, endDate: endDate!, isCurrent };
        return id ? tx.academicYear.update({ where: { id }, data }) : tx.academicYear.create({ data: { ...data, institutionId } });
      }),
    "school year",
  );
  await audit({ actorId: viewer.user.id, institutionId, action: id ? "academics.year_update" : "academics.year_create", entityType: "AcademicYear", entityId: saved.id });
  return ok(saved.id, "School year saved.");
});

export const saveTermAction = defineAction(termSchema, async ({ id, academicYearId, name, startDate, endDate }) => {
  const viewer = await academicsViewer();
  const institutionId = viewer.institution.id;
  const year = await assertOwned("academicYear", academicYearId, institutionId);
  if (startDate! < year.startDate || endDate! > year.endDate) throw new AppError("The term must fall within its school year.", "BAD_REQUEST", { startDate: ["Outside the school year."] });
  if (id) await assertOwned("term", id, institutionId);
  const data = { name, academicYearId, startDate: startDate!, endDate: endDate! };
  const saved = await guard(() => (id ? db.term.update({ where: { id }, data }) : db.term.create({ data: { ...data, institutionId } })), "term");
  await audit({ actorId: viewer.user.id, institutionId, action: "academics.term_save", entityType: "Term", entityId: saved.id });
  return ok(saved.id, "Term saved.");
});

export const saveDepartmentAction = defineAction(departmentSchema, async ({ id, name, code, description, headUserId }) => {
  const viewer = await academicsViewer();
  const institutionId = viewer.institution.id;
  if (id) await assertOwned("department", id, institutionId);
  if (headUserId && !(await db.institutionMembership.findFirst({ where: { userId: headUserId, institutionId, status: "ACTIVE" } }))) throw new AppError("The department head must be a member of the institution.");
  const data = { name, code: code.toUpperCase(), description: description ?? null, headUserId: headUserId ?? null };
  const saved = await guard(() => (id ? db.department.update({ where: { id }, data }) : db.department.create({ data: { ...data, institutionId } })), "department");
  await audit({ actorId: viewer.user.id, institutionId, action: "academics.department_save", entityType: "Department", entityId: saved.id });
  return ok(saved.id, "Department saved.");
});

export const saveProgramAction = defineAction(programSchema, async ({ id, name, code, level, departmentId }) => {
  const viewer = await academicsViewer();
  const institutionId = viewer.institution.id;
  if (id) await assertOwned("program", id, institutionId);
  await refExists("department", departmentId, institutionId);
  const data = { name, code: code.toUpperCase(), level: level ?? null, departmentId: departmentId ?? null };
  const saved = await guard(() => (id ? db.program.update({ where: { id }, data }) : db.program.create({ data: { ...data, institutionId } })), "program");
  await audit({ actorId: viewer.user.id, institutionId, action: "academics.program_save", entityType: "Program", entityId: saved.id });
  return ok(saved.id, "Program saved.");
});

export const saveSubjectAction = defineAction(subjectSchema, async ({ id, name, code, description, units, departmentId }) => {
  const viewer = await academicsViewer();
  const institutionId = viewer.institution.id;
  if (id) await assertOwned("subject", id, institutionId);
  await refExists("department", departmentId, institutionId);
  const data = { name, code: code.toUpperCase(), description: description ?? null, units: units ?? null, departmentId: departmentId ?? null };
  const saved = await guard(() => (id ? db.subject.update({ where: { id }, data }) : db.subject.create({ data: { ...data, institutionId } })), "subject");
  await audit({ actorId: viewer.user.id, institutionId, action: "academics.subject_save", entityType: "Subject", entityId: saved.id });
  return ok(saved.id, "Subject saved.");
});

export const saveSectionAction = defineAction(sectionSchema, async ({ id, name, gradeLevel, academicYearId, programId, adviserId, capacity }) => {
  const viewer = await academicsViewer();
  const institutionId = viewer.institution.id;
  if (id) await assertOwned("section", id, institutionId);
  await refExists("academicYear", academicYearId, institutionId);
  await refExists("program", programId, institutionId);
  if (adviserId && !(await db.institutionMembership.findFirst({ where: { userId: adviserId, institutionId, role: { in: ["TEACHER", "TEACHING_ASSISTANT"] } } }))) {
    throw new AppError("The adviser must be a teacher at this institution.");
  }
  const data = {
    name,
    gradeLevel: gradeLevel ?? null,
    academicYearId: academicYearId ?? null,
    programId: programId ?? null,
    adviserId: adviserId ?? null,
    capacity: capacity !== undefined ? Math.max(1, Math.round(capacity)) : null,
  };
  const saved = await guard(() => (id ? db.section.update({ where: { id }, data }) : db.section.create({ data: { ...data, institutionId } })), "section");
  await audit({ actorId: viewer.user.id, institutionId, action: "academics.section_save", entityType: "Section", entityId: saved.id });
  return ok(saved.id, "Section saved.");
});

export const saveGradingScaleAction = defineAction(gradingScaleSchema, async ({ id, name, isDefault, bands }) => {
  const viewer = await academicsViewer();
  const institutionId = viewer.institution.id;
  if (id) await assertOwned("gradingScale", id, institutionId);
  const sorted = [...bands].sort((a, b) => b.min - a.min);
  if (new Set(sorted.map((b) => b.min)).size !== sorted.length) throw new AppError("Each band needs a different minimum score.");
  const saved = await guard(
    () =>
      db.$transaction(async (tx) => {
        if (isDefault) await tx.gradingScale.updateMany({ where: { institutionId }, data: { isDefault: false } });
        const data = { name, isDefault, bands: sorted };
        return id ? tx.gradingScale.update({ where: { id }, data }) : tx.gradingScale.create({ data: { ...data, institutionId } });
      }),
    "grading scale",
  );
  await audit({ actorId: viewer.user.id, institutionId, action: "academics.scale_save", entityType: "GradingScale", entityId: saved.id });
  return ok(saved.id, "Grading scale saved.");
});

const MODEL = {
  year: "academicYear",
  term: "term",
  department: "department",
  program: "program",
  subject: "subject",
  section: "section",
  scale: "gradingScale",
} as const;

export const deleteAcademicEntityAction = defineAction(deleteEntitySchema, async ({ kind, id }) => {
  const viewer = await academicsViewer();
  const institutionId = viewer.institution.id;
  await assertOwned(MODEL[kind], id, institutionId);
  if (kind === "year") {
    const classes = await db.classroom.count({ where: { academicYearId: id, deletedAt: null } });
    const enrollments = await db.enrollment.count({ where: { academicYearId: id } });
    if (classes || enrollments) throw new AppError(`This school year is used by ${classes} classes and ${enrollments} enrollments. Reassign them first.`);
  }
  if (kind === "section" && (await db.enrollment.count({ where: { sectionId: id, status: "APPROVED" } }))) {
    throw new AppError("Students are enrolled in this section. Move them to another section first.");
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (db[MODEL[kind]] as any).delete({ where: { id } });
  await audit({ actorId: viewer.user.id, institutionId, action: `academics.${kind}_delete`, entityType: MODEL[kind], entityId: id });
  return ok(null, "Deleted.");
});
