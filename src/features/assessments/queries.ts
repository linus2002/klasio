import "server-only";
import type { Question, Quiz, QuizAnswer, QuizAttempt } from "@prisma/client";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";
import { readBlanks, readChoices, readExtras, countBlanks, describeCorrect, describeResponse, type Choice } from "./question-types";
import { percentScore } from "./grading";
import { readLayout, versionLabels } from "./server";
import { visibleBankWhere } from "./banks";

/** Question as the student sees it while taking — never includes the answer key. */
export type TakeQuestion = {
  id: string;
  type: Question["type"];
  prompt: string;
  imageUrl: string | null;
  points: number;
  choices?: Choice[];
  left?: Choice[];
  right?: Choice[];
  items?: Choice[];
  blanks?: number;
  minWords?: number;
  instructions?: string;
};

export function toTakeQuestion(q: Question, layout: { choices?: string[]; right?: string[]; items?: string[] }): TakeQuestion {
  const o = (q.options ?? {}) as Record<string, unknown>;
  const order = (list: Choice[], ids?: string[]) => (ids ? ids.map((id) => list.find((c) => c.id === id)).filter((c): c is Choice => Boolean(c)) : list);
  const base: TakeQuestion = { id: q.id, type: q.type, prompt: q.prompt, imageUrl: q.imageUrl, points: q.points };
  switch (q.type) {
    case "MULTIPLE_CHOICE":
    case "MULTIPLE_SELECT":
      return { ...base, choices: order(readChoices(o.choices), layout.choices) };
    case "MATCHING":
      return { ...base, left: readChoices(o.left), right: order(readChoices(o.right), layout.right) };
    case "ORDERING":
      return { ...base, items: order(readChoices(o.items), layout.items) };
    case "FILL_BLANK":
      return { ...base, blanks: Math.max(1, countBlanks(q.prompt) || readBlanks(q.answer).length) };
    case "LONG_ANSWER":
    case "ESSAY":
      return { ...base, minWords: typeof o.minWords === "number" ? o.minWords : undefined };
    case "FILE_UPLOAD":
      return { ...base, instructions: typeof o.instructions === "string" ? o.instructions : undefined };
    default:
      return base;
  }
}

export async function getBuilderData(viewer: Viewer & { institution: NonNullable<Viewer["institution"]> }, quiz: Quiz, classroomId: string) {
  const [questions, students, accommodations, banks, templates, attemptCount] = await Promise.all([
    db.question.findMany({ where: { quizId: quiz.id }, orderBy: { position: "asc" } }),
    db.classroomMember.findMany({ where: { classroomId, status: "ACTIVE", role: "STUDENT" }, select: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } }),
    db.quizAccommodation.findMany({ where: { quizId: quiz.id }, include: { user: { select: { id: true, name: true } } } }),
    db.questionBank.findMany({
      where: await visibleBankWhere(viewer),
      orderBy: { name: "asc" },
      include: {
        categories: { select: { id: true, name: true } },
        questions: { orderBy: { createdAt: "asc" }, select: { id: true, type: true, prompt: true, points: true, difficulty: true, categoryId: true } },
      },
    }),
    db.classworkTemplate.findMany({
      where: { institutionId: viewer.institution.id, type: "QUIZ", OR: [{ ownerId: viewer.user.id }, { shared: true }] },
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true, ownerId: true, shared: true, data: true },
    }),
    db.quizAttempt.count({ where: { quizId: quiz.id } }),
  ]);
  const editableBanks = banks.filter((b) => b.ownerId === viewer.user.id || viewer.hasRole("INSTITUTION_ADMIN"));
  return {
    questions: questions.map((q) => ({
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      imageUrl: q.imageUrl,
      points: q.points,
      explanation: q.explanation,
      difficulty: q.difficulty,
      versionLabel: q.versionLabel,
      options: q.options as Record<string, unknown>,
      answer: q.answer as Record<string, unknown>,
      sourceId: q.sourceId,
    })),
    versions: versionLabels(questions),
    students: students.map((s) => s.user),
    accommodations: accommodations.map((a) => ({ userId: a.userId, name: a.user.name, extraMinutes: a.extraMinutes, extraAttempts: a.extraAttempts, note: a.note })),
    banks: banks.map((b) => ({ id: b.id, name: b.name, categories: b.categories, questions: b.questions })),
    editableBanks: editableBanks.map((b) => ({ id: b.id, name: b.name })),
    templates: templates.map((t) => ({
      id: t.id,
      title: t.title,
      mine: t.ownerId === viewer.user.id,
      shared: t.shared,
      questionCount: Array.isArray((t.data as { questions?: unknown[] })?.questions) ? (t.data as { questions: unknown[] }).questions.length : 0,
    })),
    attemptCount,
  };
}

export type BuilderData = Awaited<ReturnType<typeof getBuilderData>>;
export type BuilderQuestion = BuilderData["questions"][number];

/** Per-question review for a closed attempt. `reveal` controls correct answers/explanations. */
export function reviewAnswers(questions: Question[], attempt: QuizAttempt & { answers: QuizAnswer[] }, reveal: boolean) {
  const layout = readLayout(attempt.layout);
  const qById = new Map(questions.map((q) => [q.id, q]));
  const aByQ = new Map(attempt.answers.map((a) => [a.questionId, a]));
  return layout.questions.flatMap(({ id }, i) => {
    const q = qById.get(id);
    if (!q) return [];
    const a = aByQ.get(id);
    const resp = (a?.response ?? null) as Record<string, unknown> | null;
    return [
      {
        index: i + 1,
        questionId: q.id,
        answerId: a?.id ?? null,
        type: q.type,
        prompt: q.prompt,
        imageUrl: q.imageUrl,
        points: q.points,
        pointsAwarded: a?.pointsAwarded ?? null,
        isCorrect: a?.isCorrect ?? null,
        needsManual: a?.needsManualGrading ?? false,
        feedback: a?.feedback ?? null,
        timeSpentMs: a?.timeSpentMs ?? 0,
        response: describeResponse(q, resp),
        responseText: typeof resp?.text === "string" ? resp.text : null,
        fileAnswer: q.type === "FILE_UPLOAD" && resp?.fileId ? { name: String(resp.name ?? "File") } : null,
        correct: reveal ? describeCorrect(q) : null,
        explanation: reveal ? q.explanation : null,
      },
    ];
  });
}

export async function getStudentQuizView(studentId: string, quiz: Quiz, classworkId: string) {
  const [attempts, accommodation, submission] = await Promise.all([
    db.quizAttempt.findMany({ where: { quizId: quiz.id, studentId }, orderBy: { attemptNumber: "asc" }, include: { answers: true } }),
    db.quizAccommodation.findUnique({ where: { quizId_userId: { quizId: quiz.id, userId: studentId } } }),
    db.submission.findUnique({ where: { classworkId_studentId: { classworkId, studentId } } }),
  ]);
  const released = Boolean(submission?.returnedAt);
  return {
    attempts,
    accommodation,
    submission,
    released,
  };
}

export async function getResultsData(quiz: Quiz, classroomId: string, assignToAll: boolean, assigneeIds: string[]) {
  const [questions, attempts, students, submissions] = await Promise.all([
    db.question.findMany({ where: { quizId: quiz.id }, orderBy: { position: "asc" } }),
    db.quizAttempt.findMany({ where: { quizId: quiz.id }, orderBy: [{ studentId: "asc" }, { attemptNumber: "asc" }], include: { answers: true, student: { select: { id: true, name: true } } } }),
    db.classroomMember.findMany({ where: { classroomId, status: "ACTIVE", role: "STUDENT" }, select: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } }),
    db.submission.findMany({ where: { classworkId: quiz.classworkId } }),
  ]);
  const extras = readExtras(quiz.integrity);
  const roster = students.map((s) => s.user).filter((u) => assignToAll || assigneeIds.includes(u.id));
  const closed = attempts.filter((a) => a.status !== "IN_PROGRESS");

  // Counting score per student = what the gradebook holds (draftGrade before release, grade after).
  const rows = roster.map((s) => {
    const mine = attempts.filter((a) => a.studentId === s.id);
    const sub = submissions.find((x) => x.studentId === s.id);
    const integrityEvents = mine.reduce((n, a) => n + (Array.isArray(a.integrityLog) ? a.integrityLog.length : 0), 0);
    return {
      student: s,
      attempts: mine.map((a) => ({
        id: a.id,
        attemptNumber: a.attemptNumber,
        status: a.status,
        score: a.score,
        maxScore: a.maxScore,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        autoSubmitted: a.autoSubmitted,
        version: a.versionLabel,
        pendingManual: a.answers.filter((x) => x.needsManualGrading).length,
        integrity: Array.isArray(a.integrityLog) ? (a.integrityLog as { type: string; at: string }[]) : [],
      })),
      countingScore: sub?.grade ?? sub?.draftGrade ?? null,
      released: Boolean(sub?.returnedAt),
      isLate: sub?.isLate ?? false,
      integrityEvents,
    };
  });

  const maxPoints = closed[0]?.maxScore ?? questions.reduce((s, q) => s + (q.versionLabel ? 0 : q.points), 0);
  const counted = rows.filter((r) => r.countingScore !== null);
  const percents = counted.map((r) => percentScore(r.countingScore, r.attempts.find((a) => a.maxScore)?.maxScore ?? maxPoints) ?? 0);
  const average = percents.length ? percents.reduce((s, p) => s + p, 0) / percents.length : null;
  const passRate = quiz.passingScore !== null && percents.length ? (percents.filter((p) => p >= quiz.passingScore!).length / percents.length) * 100 : null;
  const buckets = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((lo) => ({
    label: lo === 90 ? "90–100" : `${lo}–${lo + 9}`,
    value: percents.filter((p) => (lo === 90 ? p >= 90 : p >= lo && p < lo + 10)).length,
  }));

  const perQuestion = questions.map((q) => {
    const answers = closed.flatMap((a) => a.answers.filter((x) => x.questionId === q.id));
    const graded = answers.filter((x) => !x.needsManualGrading && x.pointsAwarded !== null);
    const correct = graded.filter((x) => x.isCorrect).length;
    const avgPoints = graded.length ? graded.reduce((s, x) => s + (x.pointsAwarded ?? 0), 0) / graded.length : null;
    const avgTime = answers.length ? answers.reduce((s, x) => s + x.timeSpentMs, 0) / answers.length : 0;
    return {
      id: q.id,
      position: q.position,
      type: q.type,
      prompt: q.prompt,
      points: q.points,
      version: q.versionLabel,
      responses: answers.length,
      pending: answers.filter((x) => x.needsManualGrading).length,
      correctRate: graded.length ? (correct / graded.length) * 100 : null,
      avgPoints,
      avgTimeSec: avgTime / 1000,
    };
  });

  const toGrade = closed
    .filter((a) => a.answers.some((x) => x.needsManualGrading))
    .map((a) => ({ attemptId: a.id, student: a.student, attemptNumber: a.attemptNumber, pending: a.answers.filter((x) => x.needsManualGrading).length }));

  return {
    rows,
    stats: {
      assigned: roster.length,
      submitted: rows.filter((r) => r.attempts.some((a) => a.status !== "IN_PROGRESS")).length,
      inProgress: rows.filter((r) => r.attempts.some((a) => a.status === "IN_PROGRESS")).length,
      average,
      passRate,
      maxPoints,
      unreleased: submissions.filter((s) => s.status === "GRADED" && !s.returnedAt).length,
    },
    buckets,
    perQuestion,
    mostMissed: [...perQuestion].filter((q) => q.correctRate !== null).sort((a, b) => a.correctRate! - b.correctRate!).slice(0, 3),
    toGrade,
    scorePolicy: extras.scorePolicy,
  };
}

export async function getAttemptForGrading(attemptId: string) {
  const attempt = await db.quizAttempt.findUnique({
    where: { id: attemptId },
    include: { answers: true, student: { select: { id: true, name: true } }, quiz: { include: { classwork: true, questions: true } } },
  });
  return attempt;
}
