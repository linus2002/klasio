import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { finalizeExpired, loadQuizClasswork, quizImageUrl, readLayout } from "@/features/assessments/server";
import { toTakeQuestion } from "@/features/assessments/queries";
import { readExtras } from "@/features/assessments/question-types";
import { QuizTaker } from "@/features/assessments/components/quiz-taker";

export const metadata: Metadata = { title: "Quiz in progress" };
export const dynamic = "force-dynamic";

export default async function TakeQuizPage({ params }: { params: Promise<{ classroomId: string; classworkId: string }> }) {
  const { classroomId, classworkId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  const landing = `/classes/${classroomId}/quiz/${classworkId}`;
  if (!access.can.submit) redirect(landing);
  const loaded = await loadQuizClasswork(classroomId, classworkId);
  if (!loaded) notFound();
  const { classwork, quiz } = loaded;
  await finalizeExpired(quiz.id, viewer.user.id);
  const attempt = await db.quizAttempt.findFirst({ where: { quizId: quiz.id, studentId: viewer.user.id, status: "IN_PROGRESS" }, include: { answers: true } });
  if (!attempt) redirect(landing);

  const layout = readLayout(attempt.layout);
  const questions = await db.question.findMany({ where: { id: { in: layout.questions.map((q) => q.id) } } });
  const byId = new Map(questions.map((q) => [q.id, q]));
  const take = layout.questions.flatMap((entry) => {
    const q = byId.get(entry.id);
    if (!q) return [];
    const t = toTakeQuestion(q, entry);
    return [{ ...t, imageUrl: quizImageUrl(classroomId, classworkId, q) }];
  });
  const initial = Object.fromEntries(attempt.answers.map((a) => [a.questionId, (a.response ?? null) as Record<string, unknown> | null]));
  const extras = readExtras(quiz.integrity);

  return (
    <QuizTaker
      attemptId={attempt.id}
      title={classwork.title}
      questions={take}
      initial={initial}
      hardDeadline={attempt.deadlineAt?.toISOString() ?? null}
      softDeadline={layout.softDeadline ?? null}
      serverNow={new Date().toISOString()}
      extras={extras}
      startIndex={extras.preventBacktracking ? (layout.furthest ?? 0) : 0}
    />
  );
}
