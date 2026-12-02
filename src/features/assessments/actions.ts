"use server";

import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionInstitutionViewer, actionViewer, assertPermission } from "@/server/authz/viewer";
import { enforceRateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications";
import { announceClasswork } from "@/server/scheduling";
import { normalizeQuestion, readExtras, sanitizeResponse } from "./question-types";
import { canUseBanks, getEditableBank, getReadableBank } from "./banks";
import {
  SAVE_GRACE_MS,
  buildLayout,
  canStart,
  computeDeadlines,
  fileIdFromUrl,
  finalizeAttempt,
  finalizeExpired,
  isAssigned,
  ownAttempt,
  quizContext,
  quizContextByQuizId,
  readLayout,
  recomputeAttempt,
  recomputeMaxPoints,
  regradeQuiz,
  syncSubmission,
} from "./server";
import {
  accommodationSchema,
  applyTemplateSchema,
  attemptIdSchema,
  bankIdSchema,
  bankSchema,
  categoryIdSchema,
  categorySchema,
  classworkIdSchema,
  gradeAnswerSchema,
  importQuestionsSchema,
  integrityEventSchema,
  questionIdSchema,
  questionSaveSchema,
  quizSettingsSchema,
  removeAccommodationSchema,
  reorderQuestionsSchema,
  saveAnswerSchema,
  saveTemplateSchema,
  saveToBankSchema,
  templateIdSchema,
} from "./schemas";

// ── Builder ────────────────────────────────────────────────────────────────

export const updateQuizSettingsAction = defineAction(quizSettingsSchema, async (input) => {
  const viewer = await actionViewer();
  const { quiz } = await quizContext(viewer, input.classworkId, "teach");
  const extras = {
    ...readExtras(quiz.integrity),
    requestFullscreen: input.requestFullscreen,
    logVisibilityChanges: input.logVisibilityChanges,
    oneQuestionAtATime: input.oneQuestionAtATime || input.preventBacktracking,
    preventBacktracking: input.preventBacktracking,
    negativeFraction: input.negativeFraction,
    scorePolicy: input.scorePolicy,
  };
  await db.quiz.update({
    where: { id: quiz.id },
    data: {
      isExam: input.isExam,
      durationMinutes: input.durationMinutes ?? null,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      attemptsAllowed: input.attemptsAllowed,
      shuffleQuestions: input.shuffleQuestions,
      shuffleChoices: input.shuffleChoices,
      passingScore: input.passingScore ?? null,
      negativeMarking: input.negativeMarking,
      autoSubmit: input.autoSubmit,
      releaseResults: input.releaseResults,
      showExplanations: input.showExplanations,
      integrity: extras,
    },
  });
  return ok(null, "Quiz settings saved.");
});

export const saveQuestionAction = defineAction(questionSaveSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  const norm = normalizeQuestion({ type: input.type, prompt: input.prompt, options: input.options, answer: input.answer });
  if (!norm.ok) throw new AppError(norm.error);

  let quizId: string | null = null;
  let bankId: string | null = null;
  if (input.quizId) {
    await quizContextByQuizId(viewer, input.quizId, "teach");
    quizId = input.quizId;
  } else {
    bankId = (await getEditableBank(viewer, input.bankId!)).id;
    if (input.categoryId && !(await db.questionCategory.findFirst({ where: { id: input.categoryId, bankId } }))) throw new AppError("That category doesn't belong to this bank.");
  }
  const imageFileId = fileIdFromUrl(input.imageUrl);
  if (imageFileId) {
    const prior = input.questionId ? await db.question.findUnique({ where: { id: input.questionId }, select: { imageUrl: true } }) : null;
    const owned = await db.storedFile.count({ where: { id: imageFileId, ownerId: viewer.user.id, mimeType: { startsWith: "image/" } } });
    if (!owned && prior?.imageUrl !== input.imageUrl) throw new AppError("Upload the image again, then save.");
  }
  const data = {
    type: input.type,
    prompt: input.prompt,
    imageUrl: input.imageUrl ?? null,
    points: input.points,
    explanation: input.explanation ?? null,
    difficulty: input.difficulty ?? null,
    versionLabel: quizId ? input.versionLabel : null,
    categoryId: bankId ? (input.categoryId ?? null) : null,
    options: norm.options as Prisma.InputJsonValue,
    answer: norm.answer as Prisma.InputJsonValue,
  };
  let id: string;
  if (input.questionId) {
    const existing = await db.question.findUnique({ where: { id: input.questionId } });
    if (!existing || existing.quizId !== quizId || existing.bankId !== bankId) throw notFound("Question not found.");
    if (existing.type !== input.type && (await db.quizAnswer.count({ where: { questionId: existing.id } }))) {
      throw new AppError("Students have already answered this question, so its type can't change. Add a new question instead.");
    }
    id = (await db.question.update({ where: { id: existing.id }, data })).id;
  } else {
    const position = await db.question.count({ where: quizId ? { quizId } : { bankId } });
    id = (await db.question.create({ data: { ...data, quizId, bankId, position, createdById: viewer.user.id } })).id;
  }
  if (quizId) await recomputeMaxPoints(quizId);
  return ok(id, input.questionId ? "Question saved." : "Question added.");
});

export const deleteQuestionAction = defineAction(questionIdSchema, async ({ questionId }) => {
  const viewer = await actionInstitutionViewer();
  const q = await db.question.findUnique({ where: { id: questionId } });
  if (!q) throw notFound("Question not found.");
  if (q.quizId) {
    await quizContextByQuizId(viewer, q.quizId, "teach");
    if (await db.quizAnswer.count({ where: { questionId } })) {
      throw new AppError("Students have answered this question. To keep their records, set its points to 0 instead of deleting it.");
    }
  } else if (q.bankId) {
    await getEditableBank(viewer, q.bankId);
  }
  await db.question.delete({ where: { id: questionId } });
  if (q.quizId) {
    const rest = await db.question.findMany({ where: { quizId: q.quizId }, orderBy: { position: "asc" }, select: { id: true } });
    await db.$transaction(rest.map((r, i) => db.question.update({ where: { id: r.id }, data: { position: i } })));
    await recomputeMaxPoints(q.quizId);
  }
  return ok(null, "Question deleted.");
});

export const duplicateQuestionAction = defineAction(questionIdSchema, async ({ questionId }) => {
  const viewer = await actionInstitutionViewer();
  const q = await db.question.findUnique({ where: { id: questionId } });
  if (!q || !q.quizId) throw notFound("Question not found.");
  await quizContextByQuizId(viewer, q.quizId, "teach");
  const count = await db.question.count({ where: { quizId: q.quizId } });
  await db.question.create({
    data: {
      quizId: q.quizId,
      type: q.type,
      prompt: q.prompt,
      imageUrl: q.imageUrl,
      options: q.options as Prisma.InputJsonValue,
      answer: q.answer as Prisma.InputJsonValue,
      points: q.points,
      explanation: q.explanation,
      difficulty: q.difficulty,
      versionLabel: q.versionLabel,
      position: count,
      createdById: viewer.user.id,
    },
  });
  await recomputeMaxPoints(q.quizId);
  return ok(null, "Question duplicated.");
});

export const reorderQuestionsAction = defineAction(reorderQuestionsSchema, async ({ quizId, questionIds }) => {
  const viewer = await actionViewer();
  await quizContextByQuizId(viewer, quizId, "teach");
  const existing = await db.question.findMany({ where: { quizId }, select: { id: true } });
  const valid = new Set(existing.map((q) => q.id));
  if (questionIds.length !== valid.size || questionIds.some((id) => !valid.has(id))) throw new AppError("The question list is out of date. Refresh and try again.");
  await db.$transaction(questionIds.map((id, i) => db.question.update({ where: { id }, data: { position: i } })));
  return ok(null);
});

export const importFromBankAction = defineAction(importQuestionsSchema, async ({ quizId, questionIds }) => {
  const viewer = await actionInstitutionViewer();
  await quizContextByQuizId(viewer, quizId, "teach");
  const questions = await db.question.findMany({ where: { id: { in: questionIds }, bankId: { not: null } } });
  for (const q of questions) await getReadableBank(viewer, q.bankId!);
  if (questions.length !== questionIds.length) throw new AppError("Some questions could not be found.");
  let position = await db.question.count({ where: { quizId } });
  await db.$transaction(
    questions.map((q) =>
      db.question.create({
        data: {
          quizId,
          sourceId: q.id,
          type: q.type,
          prompt: q.prompt,
          imageUrl: q.imageUrl,
          options: q.options as Prisma.InputJsonValue,
          answer: q.answer as Prisma.InputJsonValue,
          points: q.points,
          explanation: q.explanation,
          difficulty: q.difficulty,
          position: position++,
          createdById: viewer.user.id,
        },
      }),
    ),
  );
  await recomputeMaxPoints(quizId);
  return ok(questions.length, `${questions.length} question${questions.length === 1 ? "" : "s"} imported.`);
});

export const saveToBankAction = defineAction(saveToBankSchema, async ({ quizId, bankId, questionIds }) => {
  const viewer = await actionInstitutionViewer();
  await quizContextByQuizId(viewer, quizId, "teach");
  await getEditableBank(viewer, bankId);
  const questions = await db.question.findMany({ where: { id: { in: questionIds }, quizId } });
  await db.$transaction(
    questions.map((q) =>
      db.question.create({
        data: {
          bankId,
          sourceId: q.id,
          type: q.type,
          prompt: q.prompt,
          imageUrl: q.imageUrl,
          options: q.options as Prisma.InputJsonValue,
          answer: q.answer as Prisma.InputJsonValue,
          points: q.points,
          explanation: q.explanation,
          difficulty: q.difficulty,
          createdById: viewer.user.id,
        },
      }),
    ),
  );
  return ok(questions.length, `${questions.length} question${questions.length === 1 ? "" : "s"} saved to the bank.`);
});

export const setAccommodationAction = defineAction(accommodationSchema, async (input) => {
  const viewer = await actionViewer();
  const { access, quiz } = await quizContextByQuizId(viewer, input.quizId, "teach");
  const member = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId: access.classroom.id, userId: input.userId } } });
  if (!member || member.role !== "STUDENT") throw new AppError("Choose a student in this class.");
  await db.quizAccommodation.upsert({
    where: { quizId_userId: { quizId: quiz.id, userId: input.userId } },
    create: { quizId: quiz.id, userId: input.userId, extraMinutes: input.extraMinutes, extraAttempts: input.extraAttempts, note: input.note },
    update: { extraMinutes: input.extraMinutes, extraAttempts: input.extraAttempts, note: input.note ?? null },
  });
  // Extend any in-progress attempt immediately.
  const open = await db.quizAttempt.findMany({ where: { quizId: quiz.id, studentId: input.userId, status: "IN_PROGRESS" } });
  for (const a of open) {
    const { hard } = computeDeadlines(quiz, a.startedAt, input.extraMinutes);
    await db.quizAttempt.update({ where: { id: a.id }, data: { deadlineAt: hard } });
  }
  return ok(null, "Accommodation saved.");
});

export const removeAccommodationAction = defineAction(removeAccommodationSchema, async ({ quizId, userId }) => {
  const viewer = await actionViewer();
  await quizContextByQuizId(viewer, quizId, "teach");
  await db.quizAccommodation.deleteMany({ where: { quizId, userId } });
  return ok(null, "Accommodation removed.");
});

export const publishQuizAction = defineAction(classworkIdSchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { classwork, quiz } = await quizContext(viewer, classworkId, "teach");
  if (classwork.status === "PUBLISHED") throw new AppError("This quiz is already published.");
  const count = await db.question.count({ where: { quizId: quiz.id } });
  if (!count) throw new AppError("Add at least one question before publishing.");
  await recomputeMaxPoints(quiz.id);
  await db.classwork.update({ where: { id: classworkId }, data: { status: "PUBLISHED", publishedAt: new Date(), publishAt: null } });
  await announceClasswork(classworkId);
  return ok(null, "Quiz published. Students have been notified.");
});

export const regradeQuizAction = defineAction(classworkIdSchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { access, quiz } = await quizContext(viewer, classworkId, "grade");
  const n = await regradeQuiz(quiz.id);
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "quiz.regrade", entityType: "Quiz", entityId: quiz.id, metadata: { attempts: n } });
  return ok(n, `Re-graded ${n} attempt${n === 1 ? "" : "s"}.`);
});

// ── Templates ──────────────────────────────────────────────────────────────

export const saveQuizTemplateAction = defineAction(saveTemplateSchema, async ({ classworkId, title, shared }) => {
  const viewer = await actionInstitutionViewer();
  const { classwork, quiz } = await quizContext(viewer, classworkId, "teach");
  const questions = await db.question.findMany({ where: { quizId: quiz.id }, orderBy: { position: "asc" } });
  await db.classworkTemplate.create({
    data: {
      institutionId: classwork.classroomId ? (await db.classroom.findUniqueOrThrow({ where: { id: classwork.classroomId } })).institutionId : viewer.institution.id,
      ownerId: viewer.user.id,
      title,
      type: "QUIZ",
      shared,
      data: {
        title: classwork.title,
        instructions: classwork.instructions,
        quiz: {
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
          integrity: quiz.integrity,
        },
        questions: questions.map((q) => ({
          type: q.type,
          prompt: q.prompt,
          imageUrl: q.imageUrl,
          options: q.options,
          answer: q.answer,
          points: q.points,
          explanation: q.explanation,
          difficulty: q.difficulty,
          versionLabel: q.versionLabel,
        })),
      } as Prisma.InputJsonValue,
    },
  });
  return ok(null, "Saved as a template.");
});

export const applyQuizTemplateAction = defineAction(applyTemplateSchema, async ({ classworkId, templateId, includeSettings }) => {
  const viewer = await actionInstitutionViewer();
  const { access, quiz } = await quizContext(viewer, classworkId, "teach");
  const template = await db.classworkTemplate.findFirst({
    where: { id: templateId, type: "QUIZ", institutionId: access.classroom.institutionId, OR: [{ ownerId: viewer.user.id }, { shared: true }] },
  });
  if (!template) throw notFound("Template not found.");
  const data = (template.data ?? {}) as { quiz?: Record<string, unknown>; questions?: Record<string, unknown>[] };
  let position = await db.question.count({ where: { quizId: quiz.id } });
  const qs = Array.isArray(data.questions) ? data.questions : [];
  await db.$transaction(
    qs.map((q) =>
      db.question.create({
        data: {
          quizId: quiz.id,
          type: q.type as never,
          prompt: String(q.prompt ?? ""),
          imageUrl: (q.imageUrl as string | null) ?? null,
          options: (q.options ?? {}) as Prisma.InputJsonValue,
          answer: (q.answer ?? {}) as Prisma.InputJsonValue,
          points: Number(q.points ?? 1),
          explanation: (q.explanation as string | null) ?? null,
          difficulty: (q.difficulty as string | null) ?? null,
          versionLabel: (q.versionLabel as string | null) ?? null,
          position: position++,
          createdById: viewer.user.id,
        },
      }),
    ),
  );
  if (includeSettings && data.quiz) {
    const s = data.quiz;
    await db.quiz.update({
      where: { id: quiz.id },
      data: {
        isExam: Boolean(s.isExam),
        durationMinutes: typeof s.durationMinutes === "number" ? s.durationMinutes : null,
        attemptsAllowed: typeof s.attemptsAllowed === "number" ? s.attemptsAllowed : 1,
        shuffleQuestions: Boolean(s.shuffleQuestions),
        shuffleChoices: Boolean(s.shuffleChoices),
        passingScore: typeof s.passingScore === "number" ? s.passingScore : null,
        negativeMarking: Boolean(s.negativeMarking),
        autoSubmit: s.autoSubmit !== false,
        releaseResults: typeof s.releaseResults === "string" ? s.releaseResults : "IMMEDIATELY",
        showExplanations: s.showExplanations !== false,
        integrity: (s.integrity ?? {}) as Prisma.InputJsonValue,
      },
    });
  }
  await recomputeMaxPoints(quiz.id);
  return ok(qs.length, `Added ${qs.length} question${qs.length === 1 ? "" : "s"} from the template.`);
});

export const deleteQuizTemplateAction = defineAction(templateIdSchema, async ({ templateId }) => {
  const viewer = await actionInstitutionViewer();
  const res = await db.classworkTemplate.deleteMany({ where: { id: templateId, ownerId: viewer.user.id, type: "QUIZ" } });
  if (!res.count) throw notFound("Template not found.");
  return ok(null, "Template deleted.");
});

// ── Taking ─────────────────────────────────────────────────────────────────

export const startAttemptAction = defineAction(classworkIdSchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { access, classwork, quiz } = await quizContext(viewer, classworkId, "submit");
  if (!isAssigned(classwork, viewer.user.id)) throw forbidden("This quiz isn't assigned to you.");
  await enforceRateLimit(`quiz-start:${viewer.user.id}`, 20, 600);
  await finalizeExpired(quiz.id, viewer.user.id);
  const attempts = await db.quizAttempt.findMany({ where: { quizId: quiz.id, studentId: viewer.user.id }, orderBy: { attemptNumber: "asc" } });
  const open = attempts.find((a) => a.status === "IN_PROGRESS");
  if (!open) {
    const acc = await db.quizAccommodation.findUnique({ where: { quizId_userId: { quizId: quiz.id, userId: viewer.user.id } } });
    const check = canStart(quiz, classwork, attempts, acc?.extraAttempts ?? 0);
    if (!check.ok) throw new AppError(check.reason);
    const questions = await db.question.findMany({ where: { quizId: quiz.id } });
    if (!questions.length) throw new AppError("This quiz has no questions yet.");
    const attemptNumber = (attempts.at(-1)?.attemptNumber ?? 0) + 1;
    const startedAt = new Date();
    const { hard, soft } = computeDeadlines(quiz, startedAt, acc?.extraMinutes ?? 0);
    const layout = buildLayout(quiz, questions, viewer.user.id, attemptNumber);
    layout.softDeadline = soft?.toISOString() ?? null;
    try {
      await db.quizAttempt.create({
        data: { quizId: quiz.id, studentId: viewer.user.id, attemptNumber, startedAt, deadlineAt: hard, versionLabel: layout.version, layout: layout as unknown as Prisma.InputJsonValue },
      });
    } catch {
      // Unique (quiz, student, attemptNumber): a concurrent start already created it.
    }
    await db.submission.upsert({
      where: { classworkId_studentId: { classworkId, studentId: viewer.user.id } },
      create: { classworkId, studentId: viewer.user.id, status: "IN_PROGRESS" },
      update: {},
    });
    await db.submission.updateMany({ where: { classworkId, studentId: viewer.user.id, status: { in: ["ASSIGNED", "MISSING"] } }, data: { status: "IN_PROGRESS" } });
    await db.activityEvent.create({ data: { userId: viewer.user.id, institutionId: access.classroom.institutionId, classroomId: access.classroom.id, type: "view_classwork" } });
  }
  redirect(`/classes/${access.classroom.id}/quiz/${classworkId}/take`);
});

export const saveAnswerAction = defineAction(saveAnswerSchema, async ({ attemptId, questionId, response, timeSpentMs, index }) => {
  const viewer = await actionViewer();
  await enforceRateLimit(`quiz-save:${viewer.user.id}`, 600, 600);
  const attempt = await ownAttempt(viewer, attemptId);
  if (attempt.status !== "IN_PROGRESS") throw new AppError("This attempt has already been submitted.");
  if (attempt.deadlineAt && attempt.deadlineAt.getTime() + SAVE_GRACE_MS < Date.now()) {
    await finalizeAttempt(attemptId, { auto: true });
    throw new AppError("Time is up — your attempt was submitted automatically.");
  }
  const layout = readLayout(attempt.layout);
  const position = layout.questions.findIndex((q) => q.id === questionId);
  if (position === -1) throw notFound("Question not found in this attempt.");
  const extras = readExtras(attempt.quiz.integrity);
  if (extras.preventBacktracking && position < (layout.furthest ?? 0)) throw new AppError("You can't change answers to earlier questions in this quiz.");
  const question = await db.question.findUniqueOrThrow({ where: { id: questionId } });
  const clean = sanitizeResponse(question.type, response);
  if (question.type === "FILE_UPLOAD" && clean?.fileId) {
    const owned = await db.storedFile.count({ where: { id: String(clean.fileId), ownerId: viewer.user.id, deletedAt: null } });
    if (!owned) throw new AppError("Upload the file again, then try saving.");
  }
  const existing = await db.quizAnswer.findUnique({ where: { attemptId_questionId: { attemptId, questionId } } });
  await db.quizAnswer.upsert({
    where: { attemptId_questionId: { attemptId, questionId } },
    create: { attemptId, questionId, response: (clean ?? undefined) as Prisma.InputJsonValue | undefined, timeSpentMs },
    update: { response: clean === null ? Prisma.DbNull : (clean as Prisma.InputJsonValue), timeSpentMs: (existing?.timeSpentMs ?? 0) + timeSpentMs },
  });
  const furthest = Math.max(layout.furthest ?? 0, Math.min(index, layout.questions.length - 1), position);
  if (furthest !== layout.furthest) {
    await db.quizAttempt.update({ where: { id: attemptId }, data: { layout: { ...layout, furthest } as unknown as Prisma.InputJsonValue } });
  }
  return ok({ savedAt: new Date().toISOString() });
});

export const logIntegrityEventAction = defineAction(integrityEventSchema, async ({ attemptId, type }) => {
  const viewer = await actionViewer();
  await enforceRateLimit(`quiz-integrity:${viewer.user.id}`, 300, 600);
  const attempt = await ownAttempt(viewer, attemptId);
  if (attempt.status !== "IN_PROGRESS") return ok(null);
  const log = Array.isArray(attempt.integrityLog) ? (attempt.integrityLog as Prisma.JsonArray) : [];
  if (log.length >= 300) return ok(null);
  await db.quizAttempt.update({ where: { id: attemptId }, data: { integrityLog: [...log, { type, at: new Date().toISOString() }] } });
  return ok(null);
});

export const submitAttemptAction = defineAction(attemptIdSchema, async ({ attemptId }) => {
  const viewer = await actionViewer();
  const attempt = await ownAttempt(viewer, attemptId);
  if (attempt.status === "IN_PROGRESS") {
    const late = attempt.deadlineAt && attempt.deadlineAt.getTime() + SAVE_GRACE_MS < Date.now();
    await finalizeAttempt(attemptId, { auto: Boolean(late) });
  }
  redirect(`/classes/${attempt.quiz.classwork.classroomId}/quiz/${attempt.quiz.classworkId}?submitted=1`);
});

// ── Grading ────────────────────────────────────────────────────────────────

export const gradeAnswerAction = defineAction(gradeAnswerSchema, async ({ answerId, points, feedback }) => {
  const viewer = await actionViewer();
  const answer = await db.quizAnswer.findUnique({ where: { id: answerId }, include: { question: true, attempt: { include: { quiz: true } } } });
  if (!answer) throw notFound("Answer not found.");
  const { access } = await quizContext(viewer, answer.attempt.quiz.classworkId, "grade");
  if (answer.attempt.status === "IN_PROGRESS") throw new AppError("Wait until the student submits this attempt.");
  if (points > answer.question.points) throw new AppError(`This question is worth at most ${answer.question.points} points.`);
  await db.quizAnswer.update({
    where: { id: answerId },
    data: { pointsAwarded: points, isCorrect: points >= answer.question.points, needsManualGrading: false, feedback: feedback ?? null },
  });
  await recomputeAttempt(answer.attemptId);
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "quiz.answer_graded", entityType: "QuizAnswer", entityId: answerId, metadata: { points } });
  return ok(null, "Grade saved.");
});

/** Release results for every attempt that is fully graded (MANUAL / early release). */
export const releaseResultsAction = defineAction(classworkIdSchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { access, classwork, quiz } = await quizContext(viewer, classworkId, "grade");
  const subs = await db.submission.findMany({ where: { classworkId, returnedAt: null, draftGrade: { not: null }, status: "GRADED" } });
  const now = new Date();
  for (const s of subs) {
    await db.submission.update({ where: { id: s.id }, data: { grade: s.draftGrade, returnedAt: now, status: "RETURNED", gradedById: viewer.user.id } });
  }
  if (subs.length) {
    await notify({
      userIds: subs.map((s) => s.studentId),
      institutionId: access.classroom.institutionId,
      category: "GRADE",
      title: `Results available: ${classwork.title}`,
      body: `Your ${quiz.isExam ? "exam" : "quiz"} results are ready to review.`,
      link: `/classes/${access.classroom.id}/quiz/${classworkId}`,
      groupKey: `quiz-result:${quiz.id}`,
    });
  }
  const waiting = await db.quizAttempt.count({ where: { quizId: quiz.id, status: "SUBMITTED" } });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "quiz.release_results", entityType: "Quiz", entityId: quiz.id, metadata: { released: subs.length } });
  return ok(
    subs.length,
    subs.length
      ? `Released results to ${subs.length} student${subs.length === 1 ? "" : "s"}.${waiting ? ` ${waiting} attempt${waiting === 1 ? " still needs" : "s still need"} grading.` : ""}`
      : waiting
        ? "Nothing to release yet — finish grading the waiting attempts first."
        : "All results are already released.",
  );
});

/** Sync every student's submission (used after changing the score policy). */
export const resyncGradesAction = defineAction(classworkIdSchema, async ({ classworkId }) => {
  const viewer = await actionViewer();
  const { quiz } = await quizContext(viewer, classworkId, "grade");
  const students = await db.quizAttempt.findMany({ where: { quizId: quiz.id, status: { not: "IN_PROGRESS" } }, distinct: ["studentId"], select: { studentId: true } });
  for (const s of students) await syncSubmission(quiz.id, s.studentId);
  return ok(null, "Gradebook updated.");
});

// ── Question banks ─────────────────────────────────────────────────────────

export const saveBankAction = defineAction(bankSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  if (!canUseBanks(viewer)) throw forbidden();
  if (input.visibility === "INSTITUTION") assertPermission(viewer, "questionbanks.share");
  if (input.subjectId && !(await db.subject.findFirst({ where: { id: input.subjectId, institutionId: viewer.institution.id } }))) throw new AppError("That subject doesn't exist.");
  const data = { name: input.name, description: input.description ?? null, subjectId: input.subjectId ?? null, visibility: input.visibility };
  if (input.bankId) {
    await getEditableBank(viewer, input.bankId);
    await db.questionBank.update({ where: { id: input.bankId }, data });
    return ok(input.bankId, "Bank updated.");
  }
  const bank = await db.questionBank.create({ data: { ...data, institutionId: viewer.institution.id, ownerId: viewer.user.id } });
  redirect(`/question-banks/${bank.id}`);
});

export const deleteBankAction = defineAction(bankIdSchema, async ({ bankId }) => {
  const viewer = await actionInstitutionViewer();
  await getEditableBank(viewer, bankId);
  await db.questionBank.delete({ where: { id: bankId } });
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "questionbank.delete", entityType: "QuestionBank", entityId: bankId });
  redirect("/question-banks");
});

export const createCategoryAction = defineAction(categorySchema, async ({ bankId, name }) => {
  const viewer = await actionInstitutionViewer();
  await getEditableBank(viewer, bankId);
  if (await db.questionCategory.findUnique({ where: { bankId_name: { bankId, name } } })) throw new AppError("A category with that name already exists.");
  await db.questionCategory.create({ data: { bankId, name } });
  return ok(null, "Category added.");
});

export const deleteCategoryAction = defineAction(categoryIdSchema, async ({ categoryId }) => {
  const viewer = await actionInstitutionViewer();
  const cat = await db.questionCategory.findUnique({ where: { id: categoryId } });
  if (!cat) throw notFound();
  await getEditableBank(viewer, cat.bankId);
  await db.questionCategory.delete({ where: { id: categoryId } });
  return ok(null, "Category deleted. Its questions are now uncategorised.");
});
