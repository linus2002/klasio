"use server";

import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionViewer } from "@/server/authz/viewer";
import { requireClassroomAbility } from "@/server/authz/classroom";
import { notify } from "@/server/notifications";
import { channels, publish } from "@/server/realtime";
import { audit } from "@/server/audit";
import { categoryIdSchema, categorySchema, draftGradeSchema, gradingOptionsSchema, returnGradesSchema, updateCategorySchema } from "./schemas";
import { GRADEABLE_TYPES } from "./server";

async function loadGradeable(classworkId: string) {
  const cw = await db.classwork.findUnique({
    where: { id: classworkId },
    select: { id: true, classroomId: true, title: true, maxPoints: true, type: true, status: true, deletedAt: true, assignToAll: true, assignees: { select: { userId: true } } },
  });
  if (!cw || cw.deletedAt || cw.status !== "PUBLISHED") throw notFound("That classwork isn't available.");
  if (!(GRADEABLE_TYPES as readonly string[]).includes(cw.type) || !cw.maxPoints) throw new AppError("This classwork isn't graded.");
  return cw;
}

/** Save a teacher's working (draft) grade. Teachers and teaching assistants. */
export const setDraftGradeAction = defineAction(draftGradeSchema, async ({ classworkId, studentId, grade }) => {
  const viewer = await actionViewer();
  const cw = await loadGradeable(classworkId);
  const access = await requireClassroomAbility(viewer, cw.classroomId, "grade");
  if (access.archived) throw new AppError("This class is archived.");
  if (grade !== null && grade > cw.maxPoints! * 2) throw new AppError(`Grades can be at most ${cw.maxPoints! * 2} (double the points, to allow extra credit).`);
  const member = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId: cw.classroomId, userId: studentId } } });
  if (!member || member.role !== "STUDENT" || member.status !== "ACTIVE") throw notFound("Student not found in this class.");
  if (!cw.assignToAll && !cw.assignees.some((a) => a.userId === studentId)) throw new AppError("This work isn't assigned to that student.");

  const existing = await db.submission.findUnique({ where: { classworkId_studentId: { classworkId, studentId } } });
  // Turned-in or untouched work becomes "graded" (saved but not yet returned). Returned work whose
  // draft now differs from the released grade also goes back to "graded" until it is returned again.
  let status = existing?.status ?? "ASSIGNED";
  if (grade !== null) {
    if (status === "RETURNED") status = existing?.grade === grade ? "RETURNED" : "GRADED";
    else if (status !== "RESUBMISSION_REQUESTED") status = "GRADED";
  } else if (status === "GRADED") {
    status = existing?.submittedAt ? (existing.isLate ? "LATE" : "SUBMITTED") : "ASSIGNED";
  }
  const data = { draftGrade: grade, gradedById: viewer.user.id, gradedAt: new Date(), status } satisfies Prisma.SubmissionUncheckedUpdateInput;
  const sub = existing
    ? await db.submission.update({ where: { id: existing.id }, data })
    : await db.submission.create({ data: { classworkId, studentId, ...data } });
  await db.submissionEvent.create({ data: { submissionId: sub.id, actorId: viewer.user.id, type: "graded", data: { draftGrade: grade } } });
  return ok({ status: sub.status });
});

/** Release draft grades to students. Teachers only (not teaching assistants). */
export const returnGradesAction = defineAction(returnGradesSchema, async ({ classworkId, studentIds }) => {
  const viewer = await actionViewer();
  const cw = await loadGradeable(classworkId);
  const access = await requireClassroomAbility(viewer, cw.classroomId, "grade");
  if (!access.isTeacher && !access.isOverseer) throw forbidden("Only teachers can return grades to students.");
  const subs = await db.submission.findMany({
    where: { classworkId, draftGrade: { not: null }, ...(studentIds ? { studentId: { in: studentIds } } : {}) },
  });
  const toReturn = subs.filter((s) => s.returnedAt === null || s.grade !== s.draftGrade || s.status !== "RETURNED");
  if (!toReturn.length) throw new AppError("There are no new grades to return.");
  const now = new Date();
  await db.$transaction(
    toReturn.flatMap((s) => [
      db.submission.update({ where: { id: s.id }, data: { grade: s.draftGrade, returnedAt: now, status: "RETURNED" } }),
      db.submissionEvent.create({ data: { submissionId: s.id, actorId: viewer.user.id, type: "returned", data: { grade: s.draftGrade } } }),
    ]),
  );
  for (const s of toReturn) {
    await notify({
      userIds: [s.studentId],
      institutionId: access.classroom.institutionId,
      category: "GRADE",
      title: `Grade returned: ${cw.title}`,
      body: `${s.draftGrade}/${cw.maxPoints} in ${access.classroom.name}`,
      link: `/classes/${cw.classroomId}/classwork/${cw.id}`,
      groupKey: `grade:${cw.id}:${s.studentId}`,
    });
  }
  await publish(channels.classroom(cw.classroomId), { type: "submission", classroomId: cw.classroomId, classworkId });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "grades.return", entityType: "Classwork", entityId: classworkId, metadata: { count: toReturn.length } });
  return ok(toReturn.length, toReturn.length === 1 ? "Grade returned." : `${toReturn.length} grades returned.`);
});

export const createCategoryAction = defineAction(categorySchema, async ({ classroomId, name, weight }) => {
  const viewer = await actionViewer();
  await requireClassroomAbility(viewer, classroomId, "teach");
  if (await db.gradeCategory.findUnique({ where: { classroomId_name: { classroomId, name } } })) {
    throw new AppError("A category with that name already exists.", "CONFLICT", { name: ["Already exists."] });
  }
  const position = await db.gradeCategory.count({ where: { classroomId } });
  await db.gradeCategory.create({ data: { classroomId, name, weight, position } });
  return ok(null, "Category added.");
});

export const updateCategoryAction = defineAction(updateCategorySchema, async ({ categoryId, name, weight }) => {
  const viewer = await actionViewer();
  const cat = await db.gradeCategory.findUnique({ where: { id: categoryId } });
  if (!cat) throw notFound();
  await requireClassroomAbility(viewer, cat.classroomId, "teach");
  const clash = await db.gradeCategory.findFirst({ where: { classroomId: cat.classroomId, name, id: { not: categoryId } } });
  if (clash) throw new AppError("A category with that name already exists.");
  await db.gradeCategory.update({ where: { id: categoryId }, data: { name, weight } });
  return ok(null, "Category saved.");
});

export const deleteCategoryAction = defineAction(categoryIdSchema, async ({ categoryId }) => {
  const viewer = await actionViewer();
  const cat = await db.gradeCategory.findUnique({ where: { id: categoryId } });
  if (!cat) throw notFound();
  await requireClassroomAbility(viewer, cat.classroomId, "teach");
  await db.gradeCategory.delete({ where: { id: categoryId } }); // classwork keeps existing, uncategorised
  return ok(null, "Category deleted. Its work is now uncategorised.");
});

export const setGradingOptionsAction = defineAction(gradingOptionsSchema, async (input) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, input.classroomId, "manage");
  if (input.gradingScaleId && !(await db.gradingScale.findFirst({ where: { id: input.gradingScaleId, institutionId: access.classroom.institutionId } }))) {
    throw new AppError("That grading scale doesn't exist.");
  }
  const raw = (access.classroom.settings ?? {}) as Record<string, unknown>;
  const settings = {
    ...raw,
    gradingMethod: input.gradingMethod,
    gradingScaleId: input.gradingScaleId ?? null,
    gradebook: { missingAsZero: input.missingAsZero, attendanceWeight: input.attendanceWeight },
  };
  await db.classroom.update({ where: { id: input.classroomId }, data: { settings } });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "gradebook.options", entityType: "Classroom", entityId: input.classroomId, metadata: settings.gradebook });
  return ok(null, "Grading options saved.");
});
