"use server";

import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionViewer } from "@/server/authz/viewer";
import { requireClassroomAbility } from "@/server/authz/classroom";
import { buildAttachments } from "@/server/attachments";
import { announceClasswork } from "@/server/scheduling";
import { notify } from "@/server/notifications";
import { channels, publish } from "@/server/realtime";
import { enforceRateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import { classroomStaffIds } from "@/features/classrooms/server";
import {
  classCommentSchema,
  classworkFormSchema,
  classworkIdSchema,
  deleteTemplateSchema,
  draftSchema,
  fromTemplateSchema,
  moveClassworkSchema,
  privateCommentSchema,
  reorderClassworkSchema,
  startPrivateSchema,
  templateSchema,
  turnInSchema,
} from "./schemas";
import { ensureSubmission, isAssigned, loadClasswork, logEvent, readQuestionConfig } from "./server";

// ── Create / edit ───────────────────────────────────────────────────────────

export const saveClassworkAction = defineAction(classworkFormSchema, async (input) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, input.classroomId, "teach");
  const classroomId = input.classroomId;
  const existing = input.classworkId
    ? await db.classwork.findFirst({ where: { id: input.classworkId, classroomId, deletedAt: null } })
    : null;
  if (input.classworkId && !existing) throw notFound("This classwork no longer exists.");
  const type = existing?.type ?? input.type;

  // Validate references belong to this class / institution.
  let topicId = input.topicId ?? null;
  if (input.newTopic) {
    const count = await db.topic.count({ where: { classroomId } });
    topicId = (await db.topic.create({ data: { classroomId, name: input.newTopic, position: count } })).id;
  } else if (topicId && !(await db.topic.findFirst({ where: { id: topicId, classroomId } }))) {
    throw new AppError("That topic no longer exists.");
  }
  if (input.gradeCategoryId && !(await db.gradeCategory.findFirst({ where: { id: input.gradeCategoryId, classroomId } }))) {
    throw new AppError("That grade category no longer exists.");
  }
  if (input.rubricId && !(await db.rubric.findFirst({ where: { id: input.rubricId, institutionId: access.classroom.institutionId } }))) {
    throw new AppError("That rubric no longer exists.");
  }
  if (!input.assignToAll) {
    const valid = await db.classroomMember.count({ where: { classroomId, userId: { in: input.assigneeIds }, role: "STUDENT", status: "ACTIVE" } });
    if (valid !== new Set(input.assigneeIds).size) throw new AppError("Some selected students are no longer in this class.");
  }

  const graded = type !== "MATERIAL" && input.graded;
  const questionConfig =
    type === "QUESTION"
      ? ({ kind: input.questionKind, choices: input.choices.map((c) => c.trim()).filter(Boolean), studentsCanReply: input.studentsCanReply } satisfies Prisma.InputJsonValue)
      : undefined;
  const peerReview =
    type === "ASSIGNMENT"
      ? ({
          enabled: input.peerEnabled,
          reviewersPerSubmission: Math.min(5, Math.max(1, Math.round(input.peerReviewers ?? 2))),
          anonymous: input.peerAnonymous,
          dueAt: input.peerDueAt?.toISOString() ?? null,
        } satisfies Prisma.InputJsonValue)
      : undefined;

  const alreadyPublished = existing?.status === "PUBLISHED";
  let status = existing?.status ?? "DRAFT";
  let publishAt: Date | null = existing?.publishAt ?? null;
  let publishedAt: Date | null = existing?.publishedAt ?? null;
  if (!alreadyPublished) {
    if (input.publishMode === "now") {
      status = "PUBLISHED";
      publishedAt = new Date();
      publishAt = null;
    } else if (input.publishMode === "schedule") {
      status = "SCHEDULED";
      publishAt = input.publishAt!;
    } else {
      status = "DRAFT";
      publishAt = null;
    }
  }

  const base = {
    title: input.title,
    instructions: input.instructions ?? "",
    topicId,
    maxPoints: graded ? input.maxPoints! : null,
    gradeCategoryId: graded ? (input.gradeCategoryId ?? null) : null,
    rubricId: graded && type !== "QUIZ" ? (input.rubricId ?? null) : null,
    dueAt: type === "MATERIAL" ? null : (input.dueAt ?? null),
    allowLate: input.allowLate,
    allowResubmission: input.allowResubmission,
    assignToAll: input.assignToAll,
    status,
    publishAt,
    publishedAt,
    ...(questionConfig ? { questionConfig } : {}),
    ...(peerReview ? { peerReview } : {}),
  };

  // On edit the form sends the full desired list: keep existing rows that still appear,
  // delete the rest, and verify ownership only for newly added files.
  const current = existing ? await db.attachment.findMany({ where: { classworkId: existing.id } }) : [];
  const existingFileIds = new Set(current.map((a) => a.fileId).filter(Boolean));
  const existingUrls = new Set(current.map((a) => a.url).filter(Boolean));
  const freshInputs = input.attachments.filter((a) => (a.kind === "FILE" ? !existingFileIds.has(a.fileId) : !existingUrls.has(a.url)));
  const newAttachments = await buildAttachments(viewer.user.id, freshInputs);
  const cw = await db.$transaction(async (tx) => {
    let row;
    if (existing) {
      row = await tx.classwork.update({ where: { id: existing.id }, data: base });
      const keepIds = new Set(input.attachments.flatMap((a) => (a.kind === "FILE" ? [a.fileId] : [])));
      const keepUrls = new Set(input.attachments.flatMap((a) => (a.kind !== "FILE" ? [a.url] : [])));
      const toDelete = current.filter((a) => !(a.fileId && keepIds.has(a.fileId)) && !(a.url && keepUrls.has(a.url)));
      await tx.attachment.deleteMany({ where: { id: { in: toDelete.map((a) => a.id) } } });
      for (const a of newAttachments) await tx.attachment.create({ data: { ...a, classwork: { connect: { id: existing.id } } } });
      await tx.classworkAssignee.deleteMany({ where: { classworkId: existing.id } });
    } else {
      const count = await tx.classwork.count({ where: { classroomId, topicId } });
      row = await tx.classwork.create({
        data: { ...base, classroomId, authorId: viewer.user.id, type, position: count, attachments: { create: newAttachments } },
      });
      if (type === "QUIZ") await tx.quiz.create({ data: { classworkId: row.id } });
    }
    if (!input.assignToAll) {
      await tx.classworkAssignee.createMany({ data: Array.from(new Set(input.assigneeIds)).map((userId) => ({ classworkId: row.id, userId })), skipDuplicates: true });
    }
    return row;
  });

  if (!alreadyPublished && status === "PUBLISHED") await announceClasswork(cw.id);
  if (existing && alreadyPublished && existing.dueAt?.getTime() !== cw.dueAt?.getTime()) {
    await publish(channels.classroom(classroomId), { type: "stream", classroomId });
  }

  if (!existing && type === "QUIZ") redirect(`/classes/${classroomId}/quiz/${cw.id}/edit`);
  redirect(`/classes/${classroomId}/classwork/${cw.id}`);
});

export const publishClassworkAction = defineAction(classworkIdSchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { cw } = await loadClasswork(viewer, classworkId, "teach");
  if (cw.status === "PUBLISHED") return ok(null, "Already published.");
  await db.classwork.update({ where: { id: cw.id }, data: { status: "PUBLISHED", publishedAt: new Date(), publishAt: null } });
  await announceClasswork(cw.id);
  return ok(null, "Published.");
});

export const deleteClassworkAction = defineAction(classworkIdSchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { cw, access } = await loadClasswork(viewer, classworkId, "teach");
  await db.$transaction([
    db.classwork.update({ where: { id: cw.id }, data: { deletedAt: new Date() } }),
    db.post.updateMany({ where: { classworkId: cw.id }, data: { deletedAt: new Date() } }),
  ]);
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "classwork.delete", entityType: "Classwork", entityId: cw.id, metadata: { title: cw.title } });
  redirect(`/classes/${cw.classroomId}/classwork`);
});

export const duplicateClassworkAction = defineAction(classworkIdSchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { cw } = await loadClasswork(viewer, classworkId, "teach");
  const full = await db.classwork.findUniqueOrThrow({ where: { id: cw.id }, include: { attachments: true, quiz: { include: { questions: true } } } });
  const copy = await db.$transaction(async (tx) => {
    const count = await tx.classwork.count({ where: { classroomId: cw.classroomId, topicId: cw.topicId } });
    const row = await tx.classwork.create({
      data: {
        classroomId: cw.classroomId,
        authorId: viewer.user.id,
        type: cw.type,
        title: `${cw.title} (copy)`,
        instructions: cw.instructions,
        topicId: cw.topicId,
        maxPoints: cw.maxPoints,
        gradeCategoryId: cw.gradeCategoryId,
        rubricId: cw.rubricId,
        allowLate: cw.allowLate,
        allowResubmission: cw.allowResubmission,
        status: "DRAFT",
        position: count,
        questionConfig: cw.questionConfig ?? undefined,
        peerReview: cw.peerReview ?? undefined,
        attachments: { create: full.attachments.map((a) => ({ kind: a.kind, title: a.title, url: a.url, fileId: a.fileId })) },
      },
    });
    if (full.quiz) await copyQuiz(tx, full.quiz, row.id, viewer.user.id);
    return row;
  });
  redirect(`/classes/${cw.classroomId}/classwork/${copy.id}/edit`);
});

type QuizWithQuestions = Prisma.QuizGetPayload<{ include: { questions: true } }>;
async function copyQuiz(tx: Prisma.TransactionClient, quiz: QuizWithQuestions, classworkId: string, userId: string) {
  await tx.quiz.create({
    data: {
      classworkId,
      isExam: quiz.isExam,
      durationMinutes: quiz.durationMinutes,
      attemptsAllowed: quiz.attemptsAllowed,
      shuffleQuestions: quiz.shuffleQuestions,
      shuffleChoices: quiz.shuffleChoices,
      passingScore: quiz.passingScore,
      negativeMarking: quiz.negativeMarking,
      autoSubmit: quiz.autoSubmit,
      releaseResults: quiz.releaseResults,
      showExplanations: quiz.showExplanations,
      integrity: quiz.integrity as Prisma.InputJsonValue,
      questions: {
        create: quiz.questions.map((q) => ({
          type: q.type,
          prompt: q.prompt,
          imageUrl: q.imageUrl,
          options: q.options as Prisma.InputJsonValue,
          answer: q.answer as Prisma.InputJsonValue,
          points: q.points,
          explanation: q.explanation,
          difficulty: q.difficulty,
          position: q.position,
          versionLabel: q.versionLabel,
          createdById: userId,
        })),
      },
    },
  });
}

export const moveClassworkAction = defineAction(moveClassworkSchema, async ({ classworkId, topicId }) => {
  const viewer = await actionViewer();
  const { cw } = await loadClasswork(viewer, classworkId, "teach");
  if (topicId && !(await db.topic.findFirst({ where: { id: topicId, classroomId: cw.classroomId } }))) throw new AppError("That topic no longer exists.");
  const count = await db.classwork.count({ where: { classroomId: cw.classroomId, topicId, deletedAt: null } });
  await db.classwork.update({ where: { id: cw.id }, data: { topicId, position: count } });
  return ok(null, "Moved.");
});

/** Set the order of classwork inside one topic (also moves items into that topic). */
export const reorderClassworkAction = defineAction(reorderClassworkSchema, async ({ classroomId, topicId, classworkIds }) => {
  const viewer = await actionViewer();
  await requireClassroomAbility(viewer, classroomId, "teach");
  if (topicId && !(await db.topic.findFirst({ where: { id: topicId, classroomId } }))) throw new AppError("That topic no longer exists.");
  const rows = await db.classwork.findMany({ where: { id: { in: classworkIds }, classroomId, deletedAt: null }, select: { id: true } });
  if (rows.length !== new Set(classworkIds).size) throw new AppError("The classwork list is out of date. Refresh and try again.");
  await db.$transaction(classworkIds.map((id, i) => db.classwork.update({ where: { id }, data: { position: i, topicId } })));
  return ok(null);
});

// ── Templates ───────────────────────────────────────────────────────────────

export const saveTemplateAction = defineAction(templateSchema, async ({ classworkId, shared }) => {
  const viewer = await actionViewer();
  const { cw, access } = await loadClasswork(viewer, classworkId, "teach");
  const full = await db.classwork.findUniqueOrThrow({ where: { id: cw.id }, include: { attachments: true, quiz: { include: { questions: true } } } });
  const data = {
    title: full.title,
    instructions: full.instructions,
    maxPoints: full.maxPoints,
    rubricId: full.rubricId,
    allowLate: full.allowLate,
    allowResubmission: full.allowResubmission,
    questionConfig: full.questionConfig,
    peerReview: full.peerReview,
    attachments: full.attachments.map((a) => ({ kind: a.kind, title: a.title, url: a.url, fileId: a.fileId })),
    quiz: full.quiz
      ? {
          ...full.quiz,
          id: undefined,
          classworkId: undefined,
          createdAt: undefined,
          startsAt: null,
          endsAt: null,
          questions: full.quiz.questions.map((q) => ({ type: q.type, prompt: q.prompt, imageUrl: q.imageUrl, options: q.options, answer: q.answer, points: q.points, explanation: q.explanation, difficulty: q.difficulty, position: q.position, versionLabel: q.versionLabel })),
        }
      : null,
  };
  await db.classworkTemplate.create({
    data: { institutionId: access.classroom.institutionId, ownerId: viewer.user.id, title: full.title, type: full.type, shared, data: JSON.parse(JSON.stringify(data)) },
  });
  return ok(null, shared ? "Saved as a template shared with your institution." : "Saved as a template.");
});

export const createFromTemplateAction = defineAction(fromTemplateSchema, async ({ classroomId, templateId }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "teach");
  const tpl = await db.classworkTemplate.findFirst({
    where: { id: templateId, institutionId: access.classroom.institutionId, OR: [{ ownerId: viewer.user.id }, { shared: true }] },
  });
  if (!tpl) throw notFound("Template not found.");
  type TplData = {
    title: string;
    instructions: string;
    maxPoints: number | null;
    rubricId: string | null;
    allowLate: boolean;
    allowResubmission: boolean;
    questionConfig: Prisma.InputJsonValue | null;
    peerReview: Prisma.InputJsonValue | null;
    attachments: { kind: "FILE" | "LINK" | "VIDEO"; title: string; url: string | null; fileId: string | null }[];
    quiz: (Omit<QuizWithQuestions, "questions" | "id" | "classworkId" | "createdAt"> & { questions: QuizWithQuestions["questions"] }) | null;
  };
  const d = tpl.data as unknown as TplData;
  const rubricOk = d.rubricId ? await db.rubric.findFirst({ where: { id: d.rubricId, institutionId: access.classroom.institutionId } }) : null;
  const cw = await db.$transaction(async (tx) => {
    const count = await tx.classwork.count({ where: { classroomId, topicId: null } });
    const row = await tx.classwork.create({
      data: {
        classroomId,
        authorId: viewer.user.id,
        type: tpl.type,
        title: d.title,
        instructions: d.instructions ?? "",
        maxPoints: d.maxPoints,
        rubricId: rubricOk ? d.rubricId : null,
        allowLate: d.allowLate ?? true,
        allowResubmission: d.allowResubmission ?? true,
        questionConfig: d.questionConfig ?? undefined,
        peerReview: d.peerReview ?? undefined,
        status: "DRAFT",
        position: count,
        attachments: { create: (d.attachments ?? []).map((a) => ({ kind: a.kind, title: a.title, url: a.url, fileId: a.fileId })) },
      },
    });
    if (tpl.type === "QUIZ") {
      if (d.quiz) await copyQuiz(tx, { ...(d.quiz as unknown as QuizWithQuestions), integrity: d.quiz.integrity ?? {} }, row.id, viewer.user.id);
      else await tx.quiz.create({ data: { classworkId: row.id } });
    }
    return row;
  });
  redirect(`/classes/${classroomId}/classwork/${cw.id}/edit`);
});

export const deleteTemplateAction = defineAction(deleteTemplateSchema, async ({ templateId }) => {
  const viewer = await actionViewer();
  const tpl = await db.classworkTemplate.findUnique({ where: { id: templateId } });
  if (!tpl || tpl.ownerId !== viewer.user.id) throw forbidden("You can only delete your own templates.");
  await db.classworkTemplate.delete({ where: { id: templateId } });
  return ok(null, "Template deleted.");
});

// ── Student work ────────────────────────────────────────────────────────────

type DraftResult = { conflict: boolean; serverText: string; revision: number; savedAt: string | null };

const LOCKED = new Set(["SUBMITTED", "LATE", "GRADED", "RETURNED"]);

/**
 * Autosave the student's working draft. Uses `draftRevision` for optimistic
 * concurrency: a save based on an older revision is rejected with the saved
 * text so the client can offer "keep mine / use saved version".
 */
export const saveDraftAction = defineAction(draftSchema, async ({ classworkId, text, baseRevision, force }) => {
  const viewer = await actionViewer();
  const { cw } = await loadClasswork(viewer, classworkId, "submit");
  await enforceRateLimit(`draft:${viewer.user.id}`, 240, 600);
  const sub = await ensureSubmission(cw.id, viewer.user.id);
  if (LOCKED.has(sub.status)) throw new AppError("This work is already turned in. Unsubmit to make changes.");
  if (!force && sub.draftRevision > baseRevision) {
    return ok<DraftResult>({ conflict: true, serverText: sub.draftText ?? "", revision: sub.draftRevision, savedAt: sub.draftUpdatedAt?.toISOString() ?? null });
  }
  const updated = await db.submission.update({
    where: { id: sub.id },
    data: { draftText: text, draftUpdatedAt: new Date(), draftRevision: { increment: 1 }, status: sub.status === "ASSIGNED" || sub.status === "MISSING" ? "IN_PROGRESS" : sub.status },
  });
  return ok<DraftResult>({ conflict: false, serverText: text, revision: updated.draftRevision, savedAt: updated.draftUpdatedAt!.toISOString() });
});

export const turnInAction = defineAction(turnInSchema, async ({ classworkId, text, attachments, answer }) => {
  const viewer = await actionViewer();
  const { cw, access } = await loadClasswork(viewer, classworkId, "submit");
  if (cw.type === "MATERIAL" || cw.type === "OFFLINE" || cw.type === "QUIZ") throw new AppError("This item doesn't take submissions here.");
  await enforceRateLimit(`turnin:${viewer.user.id}`, 30, 600);
  const now = new Date();
  const late = Boolean(cw.dueAt && cw.dueAt < now);
  const sub = await ensureSubmission(cw.id, viewer.user.id);
  if (LOCKED.has(sub.status)) throw new AppError("You've already turned this in.");
  if (late && !cw.allowLate && sub.status !== "RESUBMISSION_REQUESTED") throw new AppError("The due date has passed and late work isn't accepted for this item.");
  const priorVersions = await db.submissionVersion.count({ where: { submissionId: sub.id } });
  if (priorVersions > 0 && !cw.allowResubmission && sub.status !== "RESUBMISSION_REQUESTED") throw new AppError("Resubmission isn't allowed for this item.");

  let finalAnswer: string | null = null;
  if (cw.type === "QUESTION") {
    const cfg = readQuestionConfig(cw.questionConfig);
    const a = (answer ?? "").trim();
    if (!a) throw new AppError("Write or choose an answer first.", "BAD_REQUEST", { answer: ["Answer required."] });
    if (cfg.kind === "choice" && !cfg.choices.includes(a)) throw new AppError("Choose one of the options.");
    finalAnswer = a;
  } else {
    const content = (text ?? "").trim();
    if (!content && attachments.length === 0) throw new AppError("Add a file, link or written response before turning in.");
  }
  const files = await buildAttachments(viewer.user.id, attachments);
  const status = late ? "LATE" : "SUBMITTED";
  await db.$transaction(async (tx) => {
    const version = await tx.submissionVersion.create({
      data: { submissionId: sub.id, version: priorVersions + 1, textResponse: cw.type === "QUESTION" ? finalAnswer : text?.trim() || null, isLate: late, submittedAt: now },
    });
    for (const f of files) await tx.attachment.create({ data: { ...f, submissionVersion: { connect: { id: version.id } } } });
    await tx.submission.update({
      where: { id: sub.id },
      data: { status, submittedAt: now, isLate: late, answer: finalAnswer, draftText: text ?? sub.draftText, draftUpdatedAt: now },
    });
    await logEvent(sub.id, viewer.user.id, "submitted", { version: priorVersions + 1, late }, tx);
  });
  await db.activityEvent.create({ data: { userId: viewer.user.id, institutionId: access.classroom.institutionId, classroomId: cw.classroomId, type: "submit" } });
  await notify({
    userIds: await classroomStaffIds(cw.classroomId),
    institutionId: access.classroom.institutionId,
    category: "ASSIGNMENT",
    title: `New work turned in: ${cw.title}`,
    body: `${viewer.user.name}${late ? " (late)" : ""}`,
    link: `/classes/${cw.classroomId}/classwork/${cw.id}/grade/${viewer.user.id}`,
    groupKey: `turnin:${cw.id}`,
  });
  await publish(channels.classroom(cw.classroomId), { type: "submission", classroomId: cw.classroomId, classworkId: cw.id });
  return ok(null, late ? "Turned in late." : "Turned in.");
});

export const unsubmitAction = defineAction(classworkIdSchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { cw } = await loadClasswork(viewer, classworkId, "submit");
  const sub = await db.submission.findUnique({ where: { classworkId_studentId: { classworkId: cw.id, studentId: viewer.user.id } } });
  if (!sub || (sub.status !== "SUBMITTED" && sub.status !== "LATE")) throw new AppError("There's nothing to unsubmit.");
  if (cw.dueAt && cw.dueAt < new Date() && !cw.allowLate) throw new AppError("The due date has passed, so this can't be unsubmitted.");
  await db.submission.update({ where: { id: sub.id }, data: { status: "IN_PROGRESS", submittedAt: null, isLate: false } });
  await logEvent(sub.id, viewer.user.id, "unsubmitted");
  await publish(channels.classroom(cw.classroomId), { type: "submission", classroomId: cw.classroomId, classworkId: cw.id });
  return ok(null, "Unsubmitted. Remember to turn it in again.");
});

// ── Comments ────────────────────────────────────────────────────────────────

export const addClassCommentAction = defineAction(classCommentSchema, async ({ classworkId, body }) => {
  const viewer = await actionViewer();
  const { cw, access } = await loadClasswork(viewer, classworkId, "comment");
  await enforceRateLimit(`comment:${viewer.user.id}`, 60, 600);
  await db.comment.create({ data: { classworkId: cw.id, authorId: viewer.user.id, body } });
  await db.activityEvent.create({ data: { userId: viewer.user.id, institutionId: access.classroom.institutionId, classroomId: cw.classroomId, type: "comment" } });
  if (!access.can.staff) {
    await notify({
      userIds: await classroomStaffIds(cw.classroomId),
      excludeUserId: viewer.user.id,
      institutionId: access.classroom.institutionId,
      category: "ASSIGNMENT",
      title: `New class comment on ${cw.title}`,
      body: `${viewer.user.name}: ${body.slice(0, 140)}`,
      link: `/classes/${cw.classroomId}/classwork/${cw.id}`,
      groupKey: `cwcomments:${cw.id}`,
    });
  }
  return ok(null);
});

/** Private comment from a student on their own work (creates the submission row if needed). */
export const addOwnPrivateCommentAction = defineAction(startPrivateSchema, async ({ classworkId, body }) => {
  const viewer = await actionViewer();
  const { cw, access } = await loadClasswork(viewer, classworkId, "view");
  if (!access.isStudent || !isAssigned(cw, viewer.user.id)) throw forbidden();
  await enforceRateLimit(`comment:${viewer.user.id}`, 60, 600);
  const sub = await ensureSubmission(cw.id, viewer.user.id);
  await db.comment.create({ data: { submissionId: sub.id, authorId: viewer.user.id, body, isPrivate: true } });
  await notify({
    userIds: await classroomStaffIds(cw.classroomId),
    institutionId: access.classroom.institutionId,
    category: "MESSAGE",
    title: `Private comment on ${cw.title}`,
    body: `${viewer.user.name}: ${body.slice(0, 140)}`,
    link: `/classes/${cw.classroomId}/classwork/${cw.id}/grade/${viewer.user.id}`,
  });
  return ok(null);
});

/** Private comment by staff (or the student) on an existing submission. */
export const addPrivateCommentAction = defineAction(privateCommentSchema, async ({ submissionId, body }) => {
  const viewer = await actionViewer();
  const sub = await db.submission.findUnique({ where: { id: submissionId }, include: { classwork: { include: { assignees: { select: { userId: true } } } } } });
  if (!sub) throw notFound();
  const { access } = await loadClasswork(viewer, sub.classworkId, "view");
  const isOwner = sub.studentId === viewer.user.id;
  if (!isOwner && !access.can.grade) throw forbidden();
  await db.comment.create({ data: { submissionId, authorId: viewer.user.id, body, isPrivate: true } });
  const targets = isOwner ? await classroomStaffIds(access.classroom.id) : [sub.studentId];
  await notify({
    userIds: targets,
    excludeUserId: viewer.user.id,
    institutionId: access.classroom.institutionId,
    category: "MESSAGE",
    title: `Private comment on ${sub.classwork.title}`,
    body: `${viewer.user.name}: ${body.slice(0, 140)}`,
    link: isOwner
      ? `/classes/${access.classroom.id}/classwork/${sub.classworkId}/grade/${sub.studentId}`
      : `/classes/${access.classroom.id}/classwork/${sub.classworkId}`,
  });
  return ok(null);
});
