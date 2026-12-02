import "server-only";
import type { Prisma, Question, Quiz, Classwork, QuizAttempt } from "@prisma/client";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { notify } from "@/server/notifications";
import { requireClassroomAbility } from "@/server/authz/classroom";
import type { Viewer } from "@/server/authz/viewer";
import { classroomStaffIds } from "@/features/classrooms/server";
import { gradeQuestion, pickCountingAttempt, seededShuffle, totalScore } from "./grading";
import { readChoices, readExtras } from "./question-types";

/** Grace period for network latency when saving right at the deadline. */
export const SAVE_GRACE_MS = 30_000;

export type AttemptLayout = {
  version: string | null;
  questions: { id: string; choices?: string[]; right?: string[]; items?: string[] }[];
  /** Duration-based deadline when auto-submit is off (overtime is allowed but logged) */
  softDeadline?: string | null;
  /** Furthest question index reached (used when backtracking is prevented) */
  furthest?: number;
};

export function readLayout(v: unknown): AttemptLayout {
  const o = (v && typeof v === "object" ? v : {}) as Partial<AttemptLayout>;
  return { version: o.version ?? null, questions: Array.isArray(o.questions) ? o.questions : [], softDeadline: o.softDeadline ?? null, furthest: o.furthest ?? 0 };
}

/** Make sure a QUIZ classwork has its Quiz row (fork-independent safety net). */
export async function ensureQuiz(classwork: Pick<Classwork, "id" | "type">) {
  if (classwork.type !== "QUIZ") throw notFound("This classwork is not a quiz.");
  return (await db.quiz.findUnique({ where: { classworkId: classwork.id } })) ?? db.quiz.create({ data: { classworkId: classwork.id } });
}

export async function loadQuizClasswork(classroomId: string, classworkId: string) {
  const classwork = await db.classwork.findFirst({
    where: { id: classworkId, classroomId, deletedAt: null, type: "QUIZ" },
    include: { assignees: { select: { userId: true } } },
  });
  if (!classwork) return null;
  const quiz = await ensureQuiz(classwork);
  return { classwork, quiz };
}

/** Version labels used by the quiz (A/B forms). */
export function versionLabels(questions: Pick<Question, "versionLabel">[]) {
  return Array.from(new Set(questions.map((q) => q.versionLabel).filter((v): v is string => Boolean(v)))).sort();
}

/**
 * Official max points: unversioned questions plus the largest version form,
 * written to Classwork.maxPoints so the gradebook stays consistent.
 */
export async function recomputeMaxPoints(quizId: string) {
  const quiz = await db.quiz.findUniqueOrThrow({ where: { id: quizId }, include: { questions: { select: { points: true, versionLabel: true } } } });
  const base = quiz.questions.filter((q) => !q.versionLabel).reduce((s, q) => s + q.points, 0);
  const byVersion = new Map<string, number>();
  for (const q of quiz.questions) if (q.versionLabel) byVersion.set(q.versionLabel, (byVersion.get(q.versionLabel) ?? 0) + q.points);
  const total = Math.round((base + Math.max(0, ...byVersion.values())) * 100) / 100;
  await db.classwork.update({ where: { id: quiz.classworkId }, data: { maxPoints: total } });
  return total;
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Build the per-attempt question layout on the server (shuffles + version form). */
export function buildLayout(quiz: Quiz, questions: Question[], studentId: string, attemptNumber: number): AttemptLayout {
  const labels = versionLabels(questions);
  const version = labels.length ? labels[(hash(studentId) + attemptNumber - 1) % labels.length]! : null;
  let pool = questions.filter((q) => !q.versionLabel || q.versionLabel === version).sort((a, b) => a.position - b.position);
  const seed = `${studentId}:${quiz.id}:${attemptNumber}`;
  if (quiz.shuffleQuestions) pool = seededShuffle(pool, seed);
  return {
    version,
    furthest: 0,
    questions: pool.map((q) => {
      const o = (q.options ?? {}) as Record<string, unknown>;
      const entry: AttemptLayout["questions"][number] = { id: q.id };
      if (q.type === "MULTIPLE_CHOICE" || q.type === "MULTIPLE_SELECT") {
        const ids = readChoices(o.choices).map((c) => c.id);
        entry.choices = quiz.shuffleChoices ? seededShuffle(ids, `${seed}:${q.id}`) : ids;
      }
      if (q.type === "MATCHING") entry.right = seededShuffle(readChoices(o.right).map((c) => c.id), `${seed}:${q.id}:r`);
      if (q.type === "ORDERING") {
        const ids = readChoices(o.items).map((c) => c.id);
        let shuffled = seededShuffle(ids, `${seed}:${q.id}:o`);
        // Never present the items already in the correct order.
        if (ids.length > 1 && shuffled.every((id, i) => id === ids[i])) shuffled = [...ids.slice(1), ids[0]!];
        entry.items = shuffled;
      }
      return entry;
    }),
  };
}

export function computeDeadlines(quiz: Quiz, startedAt: Date, extraMinutes: number) {
  const durationEnd = quiz.durationMinutes ? new Date(startedAt.getTime() + (quiz.durationMinutes + extraMinutes) * 60_000) : null;
  const windowEnd = quiz.endsAt ? new Date(quiz.endsAt.getTime() + extraMinutes * 60_000) : null;
  const min = (a: Date | null, b: Date | null) => (a && b ? (a < b ? a : b) : (a ?? b));
  // With auto-submit the duration is a hard limit; without it only the window end is hard.
  const hard = quiz.autoSubmit ? min(durationEnd, windowEnd) : windowEnd;
  const soft = quiz.autoSubmit ? null : durationEnd;
  return { hard, soft };
}

/** Grade every question in the attempt layout and close the attempt. */
export async function finalizeAttempt(attemptId: string, opts: { auto?: boolean } = {}) {
  const attempt = await db.quizAttempt.findUnique({ where: { id: attemptId }, include: { answers: true, quiz: { include: { questions: true, classwork: true } } } });
  if (!attempt || attempt.status !== "IN_PROGRESS") return attempt;
  const quiz = attempt.quiz;
  const extras = readExtras(quiz.integrity);
  const layout = readLayout(attempt.layout);
  const byId = new Map(quiz.questions.map((q) => [q.id, q]));
  const answerByQ = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const now = new Date();
  // When auto-submitted after the deadline, record the deadline as the submission time.
  const submittedAt = opts.auto && attempt.deadlineAt && attempt.deadlineAt < now ? attempt.deadlineAt : now;

  let pending = false;
  const points: (number | null)[] = [];
  let maxScore = 0;
  const writes: Prisma.PrismaPromise<unknown>[] = [];
  for (const { id } of layout.questions) {
    const q = byId.get(id);
    if (!q) continue;
    maxScore += q.points;
    const ans = answerByQ.get(id);
    const g = gradeQuestion(q, ans?.response ?? null, { negativeMarking: quiz.negativeMarking, negativeFraction: extras.negativeFraction });
    if (g.needsManual) pending = true;
    points.push(g.points);
    const data = { isCorrect: g.isCorrect, pointsAwarded: g.points, needsManualGrading: g.needsManual };
    writes.push(
      ans
        ? db.quizAnswer.update({ where: { id: ans.id }, data })
        : db.quizAnswer.create({ data: { attemptId, questionId: id, response: undefined, ...data } }),
    );
  }
  const updated = await db.$transaction(async (tx) => {
    // Status guard makes concurrent finalisation (client + lazy server) idempotent.
    const res = await tx.quizAttempt.updateMany({
      where: { id: attemptId, status: "IN_PROGRESS" },
      data: { status: pending ? "SUBMITTED" : "GRADED", submittedAt, autoSubmitted: Boolean(opts.auto), score: totalScore(points), maxScore: Math.round(maxScore * 100) / 100 },
    });
    if (!res.count) return null;
    for (const w of writes) await w;
    return tx.quizAttempt.findUnique({ where: { id: attemptId } });
  });
  if (!updated) return attempt;
  await db.activityEvent.create({ data: { userId: attempt.studentId, classroomId: quiz.classwork.classroomId, type: "quiz_submit" } });
  await syncSubmission(quiz.id, attempt.studentId);
  if (pending) {
    const classroom = await db.classroom.findUnique({ where: { id: quiz.classwork.classroomId }, select: { name: true, institutionId: true } });
    await notify({
      userIds: await classroomStaffIds(quiz.classwork.classroomId),
      institutionId: classroom?.institutionId,
      category: "EXAM",
      title: `Answers to grade: ${quiz.classwork.title}`,
      body: `${classroom?.name ?? "A class"} has quiz responses that need manual grading.`,
      link: `/classes/${quiz.classwork.classroomId}/quiz/${quiz.classworkId}/results`,
      groupKey: `quiz-grade:${quiz.id}`,
    });
  }
  return updated;
}

/** Lazily finalise attempts whose hard deadline has passed. */
export async function finalizeExpired(quizId: string, studentId?: string) {
  const expired = await db.quizAttempt.findMany({
    where: { quizId, status: "IN_PROGRESS", deadlineAt: { lt: new Date(Date.now() - 5_000) }, ...(studentId ? { studentId } : {}) },
    select: { id: true },
  });
  for (const a of expired) await finalizeAttempt(a.id, { auto: true });
  return expired.length;
}

function resultsReleasable(quiz: Quiz, classwork: Classwork, now = new Date()) {
  if (quiz.releaseResults === "IMMEDIATELY") return true;
  if (quiz.releaseResults === "AFTER_DUE") {
    const due = classwork.dueAt ?? quiz.endsAt;
    return !due || due <= now;
  }
  return false;
}

/**
 * Write the counting attempt's score into the student's Submission (the single
 * source of official grades). Releases the grade when the release policy allows
 * and no answers still need manual grading.
 */
export async function syncSubmission(quizId: string, studentId: string) {
  const quiz = await db.quiz.findUniqueOrThrow({ where: { id: quizId }, include: { classwork: true } });
  const attempts = await db.quizAttempt.findMany({ where: { quizId, studentId, status: { not: "IN_PROGRESS" } } });
  const counting = pickCountingAttempt(attempts, readExtras(quiz.integrity).scorePolicy);
  if (!counting) return null;
  const cw = quiz.classwork;
  const firstSubmit = attempts.reduce<Date | null>((m, a) => (a.submittedAt && (!m || a.submittedAt < m) ? a.submittedAt : m), null);
  const isLate = Boolean(cw.dueAt && counting.submittedAt && counting.submittedAt > cw.dueAt);
  const existing = await db.submission.findUnique({ where: { classworkId_studentId: { classworkId: cw.id, studentId } } });
  const pending = counting.status === "SUBMITTED";
  const score = counting.score ?? 0;
  const alreadyReleased = Boolean(existing?.returnedAt);
  const release = !pending && (alreadyReleased || resultsReleasable(quiz, cw));
  const data: Prisma.SubmissionUncheckedCreateInput = {
    classworkId: cw.id,
    studentId,
    submittedAt: counting.submittedAt ?? firstSubmit,
    isLate,
    draftGrade: pending ? null : score,
    status: release ? "RETURNED" : pending ? (isLate ? "LATE" : "SUBMITTED") : "GRADED",
    gradedAt: pending ? null : new Date(),
    ...(release ? { grade: score, returnedAt: existing?.returnedAt ?? new Date() } : {}),
  };
  const sub = existing
    ? await db.submission.update({ where: { id: existing.id }, data })
    : await db.submission.create({ data });
  if (release && (!alreadyReleased || existing?.grade !== score)) {
    const classroom = await db.classroom.findUnique({ where: { id: cw.classroomId }, select: { institutionId: true } });
    await notify({
      userIds: [studentId],
      institutionId: classroom?.institutionId,
      category: "GRADE",
      title: `Results available: ${cw.title}`,
      body: `Score ${score}/${counting.maxScore ?? cw.maxPoints ?? ""}`.trim(),
      link: `/classes/${cw.classroomId}/quiz/${cw.id}`,
      groupKey: `quiz-result:${quiz.id}`,
    });
  }
  return sub;
}

/** For AFTER_DUE quizzes: release graded results once the due date has passed. */
export async function releaseDueResults(quiz: Quiz & { classwork: Classwork }) {
  if (quiz.releaseResults !== "AFTER_DUE" || !resultsReleasable(quiz, quiz.classwork)) return 0;
  const unreleased = await db.submission.findMany({ where: { classworkId: quiz.classworkId, status: "GRADED", returnedAt: null }, select: { studentId: true } });
  for (const s of unreleased) await syncSubmission(quiz.id, s.studentId);
  return unreleased.length;
}

/** Recalculate an attempt's score after manual grading. */
export async function recomputeAttempt(attemptId: string) {
  const attempt = await db.quizAttempt.findUniqueOrThrow({ where: { id: attemptId }, include: { answers: true } });
  const pending = attempt.answers.some((a) => a.needsManualGrading);
  const updated = await db.quizAttempt.update({
    where: { id: attemptId },
    data: { score: totalScore(attempt.answers.map((a) => a.pointsAwarded)), status: attempt.status === "IN_PROGRESS" ? "IN_PROGRESS" : pending ? "SUBMITTED" : "GRADED" },
  });
  if (updated.status !== "IN_PROGRESS") await syncSubmission(attempt.quizId, attempt.studentId);
  return updated;
}

/**
 * Re-run automatic grading for all closed attempts (after the answer key
 * changed). Manually graded types keep their teacher-entered points.
 */
export async function regradeQuiz(quizId: string) {
  const quiz = await db.quiz.findUniqueOrThrow({ where: { id: quizId }, include: { questions: true } });
  const extras = readExtras(quiz.integrity);
  const byId = new Map(quiz.questions.map((q) => [q.id, q]));
  const attempts = await db.quizAttempt.findMany({ where: { quizId, status: { not: "IN_PROGRESS" } }, include: { answers: true } });
  for (const at of attempts) {
    for (const ans of at.answers) {
      const q = byId.get(ans.questionId);
      if (!q) continue;
      const g = gradeQuestion(q, ans.response, { negativeMarking: quiz.negativeMarking, negativeFraction: extras.negativeFraction });
      if (g.needsManual) continue; // keep manual grades
      await db.quizAnswer.update({ where: { id: ans.id }, data: { isCorrect: g.isCorrect, pointsAwarded: g.points, needsManualGrading: false } });
    }
    await recomputeAttempt(at.id);
  }
  return attempts.length;
}

export function isAssigned(classwork: Classwork & { assignees: { userId: string }[] }, studentId: string) {
  return classwork.assignToAll || classwork.assignees.some((a) => a.userId === studentId);
}

export type StartCheck = { ok: true } | { ok: false; reason: string };

export function canStart(quiz: Quiz, classwork: Classwork, attempts: Pick<QuizAttempt, "status">[], extraAttempts: number, now = new Date()): StartCheck {
  if (classwork.status !== "PUBLISHED") return { ok: false, reason: "This quiz isn't open yet." };
  if (quiz.startsAt && quiz.startsAt > now) return { ok: false, reason: "This quiz hasn't opened yet." };
  if (quiz.endsAt && quiz.endsAt < now) return { ok: false, reason: "This quiz has closed." };
  if (classwork.dueAt && classwork.dueAt < now && !classwork.allowLate) return { ok: false, reason: "The due date has passed and late attempts aren't allowed." };
  const used = attempts.filter((a) => a.status !== "IN_PROGRESS").length;
  if (used >= quiz.attemptsAllowed + extraAttempts) return { ok: false, reason: "You've used all of your attempts." };
  return { ok: true };
}

type Ability = Parameters<typeof requireClassroomAbility>[2];

/** Load a quiz classwork by id and assert a classroom ability. */
export async function quizContext(viewer: Viewer, classworkId: string, ability: Ability) {
  const classwork = await db.classwork.findFirst({ where: { id: classworkId, deletedAt: null, type: "QUIZ" }, include: { assignees: { select: { userId: true } } } });
  if (!classwork) throw notFound("Quiz not found.");
  const access = await requireClassroomAbility(viewer, classwork.classroomId, ability);
  const quiz = await ensureQuiz(classwork);
  return { access, classwork, quiz };
}

export async function quizContextByQuizId(viewer: Viewer, quizId: string, ability: Ability) {
  const quiz = await db.quiz.findUnique({ where: { id: quizId }, select: { classworkId: true } });
  if (!quiz) throw notFound("Quiz not found.");
  return quizContext(viewer, quiz.classworkId, ability);
}

/** Load the viewer's own in-progress attempt (students only). */
export async function ownAttempt(viewer: Viewer, attemptId: string) {
  const attempt = await db.quizAttempt.findUnique({ where: { id: attemptId }, include: { quiz: { include: { classwork: true } } } });
  if (!attempt || attempt.studentId !== viewer.user.id) throw notFound("Attempt not found.");
  await requireClassroomAbility(viewer, attempt.quiz.classwork.classroomId, "submit");
  return attempt;
}

/** Stream a stored file after the caller has done its own permission check. */
export async function serveFile(fileId: string, opts: { download?: boolean } = {}) {
  const { readStoredFile } = await import("@/server/storage");
  const file = await db.storedFile.findUnique({ where: { id: fileId } });
  if (!file || file.deletedAt) return new Response("Not found", { status: 404 });
  const data = await readStoredFile(file.storageKey);
  const inlineSafe = /^(image\/(png|jpeg|gif|webp)|application\/pdf|audio\/|video\/)/.test(file.mimeType);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(data.length),
      "Content-Disposition": `${opts.download || !inlineSafe ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}

export function fileIdFromUrl(url: string | null | undefined) {
  const m = url?.match(/^\/api\/files\/([\w-]+)$/);
  return m ? m[1]! : null;
}

/** Public-facing image URL for a quiz question (served through a permission-checked route). */
export function quizImageUrl(classroomId: string, classworkId: string, q: { id: string; imageUrl: string | null }) {
  if (!q.imageUrl) return null;
  return fileIdFromUrl(q.imageUrl) ? `/classes/${classroomId}/quiz/${classworkId}/image/${q.id}` : q.imageUrl;
}
