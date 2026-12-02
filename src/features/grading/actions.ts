"use server";

import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionInstitutionViewer, actionViewer } from "@/server/authz/viewer";
import { buildAttachments } from "@/server/attachments";
import { notify } from "@/server/notifications";
import { channels, publish } from "@/server/realtime";
import { audit } from "@/server/audit";
import { guardianIdsFor } from "@/features/classrooms/server";
import { assignedStudentIds, ensureSubmission, loadClasswork, logEvent, readPeerConfig } from "@/features/classwork/server";
import {
  assignPeerSchema,
  draftGradeSchema,
  gradeFormSchema,
  hidePeerSchema,
  peerReviewSubmitSchema,
  returnManySchema,
  revisionSchema,
  rubricIdSchema,
  rubricSchema,
  similaritySchema,
} from "./schemas";
import { assignPeers, jaccard, shingles } from "./server";

async function gradingContext(classworkId: string, studentId: string) {
  const viewer = await actionViewer();
  const { cw, access } = await loadClasswork(viewer, classworkId, "grade");
  if (cw.type === "MATERIAL") throw new AppError("Materials aren't graded.");
  const member = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId: cw.classroomId, userId: studentId } } });
  if (!member || member.role !== "STUDENT") throw notFound("Student not found in this class.");
  return { viewer, cw, access };
}

function checkGrade(grade: number | null | undefined, max: number | null) {
  if (grade === null || grade === undefined) return;
  if (max === null) throw new AppError("This item is ungraded.");
  // Up to double the points is allowed for extra credit (same rule as the gradebook).
  if (grade < 0 || grade > max * 2) throw new AppError(`Grades can be from 0 to ${max * 2} (double the points, to allow extra credit).`);
}

/** Returning grades releases them to students and families: teachers (and overseers) only, as in the gradebook. */
function assertCanReturn(access: { isTeacher: boolean; isOverseer: boolean }) {
  if (!access.isTeacher && !access.isOverseer) throw forbidden("Only teachers can return grades to students.");
}

async function returnOne(params: { viewerId: string; viewerName: string; cw: { id: string; title: string; classroomId: string; maxPoints: number | null }; institutionId: string; notifyGuardians: boolean; studentId: string }) {
  const sub = await db.submission.findUnique({ where: { classworkId_studentId: { classworkId: params.cw.id, studentId: params.studentId } } });
  if (!sub) return false;
  const previouslyReturned = sub.returnedAt !== null;
  const grade = sub.draftGrade ?? sub.grade;
  await db.$transaction(async (tx) => {
    await tx.submission.update({
      where: { id: sub.id },
      data: { grade, returnedAt: new Date(), status: "RETURNED", gradedById: params.viewerId, gradedAt: grade !== null ? new Date() : sub.gradedAt },
    });
    await logEvent(sub.id, params.viewerId, "returned", { grade }, tx);
  });
  if (previouslyReturned && sub.grade !== grade) {
    await audit({ actorId: params.viewerId, institutionId: params.institutionId, action: "grade.changed_after_return", entityType: "Submission", entityId: sub.id, metadata: { from: sub.grade, to: grade } });
  }
  const score = grade !== null && params.cw.maxPoints ? ` — ${grade}/${params.cw.maxPoints}` : "";
  await notify({
    userIds: [params.studentId],
    institutionId: params.institutionId,
    category: "GRADE",
    title: `Work returned: ${params.cw.title}`,
    body: `${params.viewerName} returned your work${score}.`,
    link: `/classes/${params.cw.classroomId}/classwork/${params.cw.id}`,
  });
  if (params.notifyGuardians && grade !== null) {
    await notify({
      userIds: await guardianIdsFor([params.studentId]),
      institutionId: params.institutionId,
      category: "GRADE",
      title: `New grade: ${params.cw.title}`,
      body: params.cw.maxPoints ? `Score ${grade}/${params.cw.maxPoints}` : undefined,
      link: `/children`,
      groupKey: `guardian-grade:${params.studentId}:${params.cw.id}`,
    });
  }
  return true;
}

/** Inline draft grade from the student list (does not release to the student). */
export const setDraftGradeAction = defineAction(draftGradeSchema, async ({ classworkId, studentId, grade }) => {
  const { viewer, cw } = await gradingContext(classworkId, studentId);
  checkGrade(grade, cw.maxPoints);
  const sub = await ensureSubmission(cw.id, studentId);
  const turnedIn = sub.status === "SUBMITTED" || sub.status === "LATE";
  await db.submission.update({
    where: { id: sub.id },
    data: { draftGrade: grade, ...(turnedIn && grade !== null ? { status: "GRADED" } : {}), ...(cw.type === "OFFLINE" && grade !== null && sub.status !== "RETURNED" ? { status: "GRADED" } : {}) },
  });
  await logEvent(sub.id, viewer.user.id, "draft_graded", { grade });
  return ok(null);
});

export const saveGradeAction = defineAction(gradeFormSchema, async (input) => {
  const { viewer, cw, access } = await gradingContext(input.classworkId, input.studentId);
  if (input.intent === "return") assertCanReturn(access);
  const sub = await ensureSubmission(cw.id, input.studentId);
  let grade = input.grade ?? null;

  if (cw.rubricId && input.rubric.length) {
    const criteria = await db.rubricCriterion.findMany({ where: { rubricId: cw.rubricId }, include: { levels: true } });
    for (const r of input.rubric) {
      const c = criteria.find((x) => x.id === r.criterionId);
      if (!c) throw new AppError("The rubric changed. Refresh and try again.");
      if (r.levelId && !c.levels.some((l) => l.id === r.levelId)) throw new AppError("The rubric changed. Refresh and try again.");
    }
    await db.$transaction(
      input.rubric.map((r) =>
        db.rubricScore.upsert({
          where: { submissionId_criterionId: { submissionId: sub.id, criterionId: r.criterionId } },
          create: { submissionId: sub.id, criterionId: r.criterionId, levelId: r.levelId, points: r.points, comment: r.comment },
          update: { levelId: r.levelId, points: r.points, comment: r.comment },
        }),
      ),
    );
    if (grade === null) grade = input.rubric.reduce((s, r) => s + r.points, 0);
  }
  checkGrade(grade, cw.maxPoints);
  const files = await buildAttachments(viewer.user.id, input.feedbackAttachments);
  const turnedIn = sub.status === "SUBMITTED" || sub.status === "LATE";
  await db.$transaction(async (tx) => {
    for (const f of files) await tx.attachment.create({ data: { ...f, feedbackFor: { connect: { id: sub.id } } } });
    await tx.submission.update({
      where: { id: sub.id },
      data: {
        draftGrade: grade,
        feedback: input.feedback ?? null,
        ...(grade !== null && (turnedIn || cw.type === "OFFLINE") && sub.status !== "RETURNED" ? { status: "GRADED" } : {}),
      },
    });
    await logEvent(sub.id, viewer.user.id, "graded", { grade }, tx);
  });
  if (input.intent === "return") {
    await returnOne({
      viewerId: viewer.user.id,
      viewerName: viewer.user.name,
      cw,
      institutionId: access.classroom.institutionId,
      notifyGuardians: access.settings.notifyGuardians,
      studentId: input.studentId,
    });
    await publish(channels.classroom(cw.classroomId), { type: "submission", classroomId: cw.classroomId, classworkId: cw.id });
    return ok(null, "Returned to the student.");
  }
  return ok(null, "Grade saved. The student will see it once you return the work.");
});

export const returnManyAction = defineAction(returnManySchema, async ({ classworkId, studentIds }) => {
  const viewer = await actionViewer();
  const { cw, access } = await loadClasswork(viewer, classworkId, "grade");
  assertCanReturn(access);
  let count = 0;
  for (const studentId of Array.from(new Set(studentIds))) {
    const ok_ = await returnOne({ viewerId: viewer.user.id, viewerName: viewer.user.name, cw, institutionId: access.classroom.institutionId, notifyGuardians: access.settings.notifyGuardians, studentId });
    if (ok_) count++;
  }
  await publish(channels.classroom(cw.classroomId), { type: "submission", classroomId: cw.classroomId, classworkId: cw.id });
  return ok(count, count === 1 ? "Returned 1 student's work." : `Returned work to ${count} students.`);
});

export const requestRevisionAction = defineAction(revisionSchema, async ({ classworkId, studentId, note }) => {
  const { viewer, cw, access } = await gradingContext(classworkId, studentId);
  const sub = await db.submission.findUnique({ where: { classworkId_studentId: { classworkId, studentId } } });
  if (!sub || !["SUBMITTED", "LATE", "GRADED", "RETURNED"].includes(sub.status)) throw new AppError("The student hasn't turned anything in yet.");
  await db.$transaction(async (tx) => {
    await tx.submission.update({ where: { id: sub.id }, data: { status: "RESUBMISSION_REQUESTED" } });
    if (note) await tx.comment.create({ data: { submissionId: sub.id, authorId: viewer.user.id, body: note, isPrivate: true } });
    await logEvent(sub.id, viewer.user.id, "revision_requested", note ? { note } : undefined, tx);
  });
  await notify({
    userIds: [studentId],
    institutionId: access.classroom.institutionId,
    category: "ASSIGNMENT",
    title: `Revision requested: ${cw.title}`,
    body: note ?? `${viewer.user.name} asked you to revise and turn in again.`,
    link: `/classes/${cw.classroomId}/classwork/${cw.id}`,
  });
  return ok(null, "Revision requested.");
});

/**
 * Similarity indicator: word 5-gram Jaccard overlap between the latest text
 * responses in one classwork. A high score is a prompt for human review, never
 * proof of misconduct (quotations, shared prompts and templates also overlap).
 */
export const runSimilarityAction = defineAction(similaritySchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { cw } = await loadClasswork(viewer, classworkId, "grade");
  const subs = await db.submission.findMany({
    where: { classworkId: cw.id, versions: { some: {} } },
    include: { student: { select: { name: true } }, versions: { orderBy: { version: "desc" }, take: 1 } },
  });
  const texts = subs.map((s) => ({ id: s.id, name: s.student.name, sh: shingles(s.versions[0]?.textResponse ?? "") })).filter((t) => t.sh.size > 0);
  if (texts.length < 2) throw new AppError("At least two written responses are needed to compare.");
  await db.$transaction(async (tx) => {
    await tx.similarityReport.deleteMany({ where: { submissionId: { in: texts.map((t) => t.id) } } });
    for (const t of texts) {
      const matches = texts
        .filter((o) => o.id !== t.id)
        .map((o) => ({ submissionId: o.id, studentName: o.name, overlap: Math.round(jaccard(t.sh, o.sh) * 1000) / 1000 }))
        .filter((m) => m.overlap > 0)
        .sort((a, b) => b.overlap - a.overlap)
        .slice(0, 5);
      await tx.similarityReport.create({ data: { submissionId: t.id, score: matches[0]?.overlap ?? 0, matches } });
    }
  });
  return ok(texts.length, `Compared ${texts.length} written responses.`);
});

// ── Rubrics ─────────────────────────────────────────────────────────────────

export const saveRubricAction = defineAction(rubricSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  if (!viewer.hasRole("TEACHER", "INSTITUTION_ADMIN")) throw forbidden("Only teachers can create rubrics.");
  const criteria = input.criteria.map((c, ci) => ({
    title: c.title,
    description: c.description || null,
    position: ci,
    levels: { create: c.levels.map((l, li) => ({ label: l.label, description: l.description || null, points: l.points, position: li })) },
  }));
  if (input.rubricId) {
    const rubric = await db.rubric.findFirst({ where: { id: input.rubricId, institutionId: viewer.institution.id } });
    if (!rubric) throw notFound();
    if (rubric.ownerId !== viewer.user.id) throw forbidden("You can only edit your own rubrics.");
    const used = await db.rubricScore.count({ where: { criterion: { rubricId: rubric.id } } });
    if (used > 0) throw new AppError("This rubric has already been used for grading. Duplicate it to make changes.");
    await db.$transaction([
      db.rubricCriterion.deleteMany({ where: { rubricId: rubric.id } }),
      db.rubric.update({ where: { id: rubric.id }, data: { title: input.title, criteria: { create: criteria } } }),
    ]);
    return ok(rubric.id, "Rubric saved.");
  }
  const rubric = await db.rubric.create({ data: { institutionId: viewer.institution.id, ownerId: viewer.user.id, title: input.title, criteria: { create: criteria } } });
  return ok(rubric.id, "Rubric created.");
});

export const duplicateRubricAction = defineAction(rubricIdSchema, async ({ rubricId }) => {
  const viewer = await actionInstitutionViewer();
  const src = await db.rubric.findFirst({ where: { id: rubricId, institutionId: viewer.institution.id }, include: { criteria: { include: { levels: true } } } });
  if (!src) throw notFound();
  const copy = await db.rubric.create({
    data: {
      institutionId: viewer.institution.id,
      ownerId: viewer.user.id,
      title: `${src.title} (copy)`,
      criteria: {
        create: src.criteria.map((c) => ({
          title: c.title,
          description: c.description,
          position: c.position,
          levels: { create: c.levels.map((l) => ({ label: l.label, description: l.description, points: l.points, position: l.position })) },
        })),
      },
    },
  });
  return ok(copy.id, "Rubric duplicated.");
});

export const deleteRubricAction = defineAction(rubricIdSchema, async ({ rubricId }) => {
  const viewer = await actionInstitutionViewer();
  const rubric = await db.rubric.findFirst({ where: { id: rubricId, institutionId: viewer.institution.id } });
  if (!rubric) throw notFound();
  if (rubric.ownerId !== viewer.user.id) throw forbidden("You can only delete your own rubrics.");
  const used = await db.rubricScore.count({ where: { criterion: { rubricId } } });
  if (used > 0) throw new AppError("This rubric has grades recorded against it and can't be deleted.");
  await db.rubric.delete({ where: { id: rubricId } });
  return ok(null, "Rubric deleted.");
});

// ── Peer review ─────────────────────────────────────────────────────────────

export const assignPeerReviewsAction = defineAction(assignPeerSchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { cw, access } = await loadClasswork(viewer, classworkId, "teach");
  const cfg = readPeerConfig(cw.peerReview);
  if (!cfg.enabled) throw new AppError("Turn on peer review in the assignment settings first.");
  const students = await assignedStudentIds(cw);
  const subs = await db.submission.findMany({
    where: { classworkId: cw.id, studentId: { in: students }, status: { in: ["SUBMITTED", "LATE", "GRADED", "RETURNED"] } },
    select: { id: true, studentId: true },
  });
  if (subs.length < 2) throw new AppError("At least two students need to turn in work before peer reviews can be assigned.");
  const existing = await db.peerReview.findMany({ where: { classworkId: cw.id }, select: { submissionId: true } });
  const reviewed = new Set(existing.map((e) => e.submissionId));
  const pairs = assignPeers(subs.map((s) => s.studentId), cfg.reviewersPerSubmission);
  const bySubmission = new Map(subs.map((s) => [s.studentId, s.id]));
  const rows = pairs
    .map((p) => ({ classworkId: cw.id, submissionId: bySubmission.get(p.authorId)!, reviewerId: p.reviewerId, anonymous: cfg.anonymous }))
    .filter((r) => !reviewed.has(r.submissionId));
  if (!rows.length) return ok(0, "Every turned-in submission already has reviewers.");
  await db.peerReview.createMany({ data: rows, skipDuplicates: true });
  await notify({
    userIds: Array.from(new Set(rows.map((r) => r.reviewerId))),
    institutionId: access.classroom.institutionId,
    category: "ASSIGNMENT",
    title: `Peer review assigned: ${cw.title}`,
    body: cfg.dueAt ? `Please complete your reviews by ${new Date(cfg.dueAt).toLocaleDateString("en")}.` : "Please review your classmates' work.",
    link: `/classes/${cw.classroomId}/classwork/${cw.id}`,
  });
  return ok(rows.length, `Assigned ${rows.length} peer reviews.`);
});

export const submitPeerReviewAction = defineAction(peerReviewSubmitSchema, async ({ reviewId, feedback, score, rubric }) => {
  const viewer = await actionViewer();
  const review = await db.peerReview.findUnique({ where: { id: reviewId }, include: { submission: true } });
  if (!review || review.reviewerId !== viewer.user.id) throw notFound();
  const { cw, access } = await loadClasswork(viewer, review.classworkId, "view");
  if (cw.maxPoints !== null && score !== undefined && (score < 0 || score > cw.maxPoints)) throw new AppError(`Score must be between 0 and ${cw.maxPoints}.`);
  await db.peerReview.update({
    where: { id: reviewId },
    data: { feedback, score: score ?? null, rubric: rubric.length ? (rubric as Prisma.InputJsonValue) : undefined, status: "completed", completedAt: new Date() },
  });
  await notify({
    userIds: [review.submission.studentId],
    institutionId: access.classroom.institutionId,
    category: "ASSIGNMENT",
    title: `New peer feedback on ${cw.title}`,
    link: `/classes/${cw.classroomId}/classwork/${cw.id}`,
    groupKey: `peer:${review.submissionId}`,
  });
  return ok(null, "Review submitted. Thank you!");
});

export const hidePeerReviewAction = defineAction(hidePeerSchema, async ({ reviewId, hidden }) => {
  const viewer = await actionViewer();
  const review = await db.peerReview.findUnique({ where: { id: reviewId } });
  if (!review) throw notFound();
  const { access } = await loadClasswork(viewer, review.classworkId, "moderate");
  await db.peerReview.update({ where: { id: reviewId }, data: { hiddenByTeacher: hidden } });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: hidden ? "peer_review.hidden" : "peer_review.unhidden", entityType: "PeerReview", entityId: reviewId });
  return ok(null, hidden ? "Review hidden from the student." : "Review visible again.");
});
