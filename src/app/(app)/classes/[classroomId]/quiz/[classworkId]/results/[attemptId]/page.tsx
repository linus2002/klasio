import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { Pill } from "@/components/app/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatDateTime, formatScore } from "@/lib/format";
import { finalizeExpired, quizImageUrl, readLayout } from "@/features/assessments/server";
import { getAttemptForGrading, reviewAnswers } from "@/features/assessments/queries";
import { AnswerReview } from "@/features/assessments/components/answer-review";

export const metadata: Metadata = { title: "Grade attempt" };
export const dynamic = "force-dynamic";

const EVENT_LABELS: Record<string, string> = {
  visibility_hidden: "Left the quiz tab",
  visibility_visible: "Returned to the quiz tab",
  fullscreen_exit: "Exited full screen",
  fullscreen_denied: "Full screen not available",
  copy: "Copied text",
  paste: "Pasted text",
};

export default async function GradeAttemptPage({ params }: { params: Promise<{ classroomId: string; classworkId: string; attemptId: string }> }) {
  const { classroomId, classworkId, attemptId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  const base = `/classes/${classroomId}/quiz/${classworkId}`;
  if (!access.can.grade) redirect(base);
  let attempt = await getAttemptForGrading(attemptId);
  if (!attempt || attempt.quiz.classworkId !== classworkId || attempt.quiz.classwork.classroomId !== classroomId) notFound();
  if (attempt.status === "IN_PROGRESS") {
    await finalizeExpired(attempt.quizId, attempt.studentId);
    attempt = (await getAttemptForGrading(attemptId))!;
  }
  const items = attempt.status === "IN_PROGRESS" ? [] : reviewAnswers(attempt.quiz.questions, attempt, true);
  const log = Array.isArray(attempt.integrityLog) ? (attempt.integrityLog as { type: string; at: string }[]) : [];
  const layout = readLayout(attempt.layout);
  const overtime = layout.softDeadline && attempt.submittedAt && attempt.submittedAt > new Date(layout.softDeadline)
    ? Math.round((attempt.submittedAt.getTime() - new Date(layout.softDeadline).getTime()) / 60000)
    : 0;
  const next = await db.quizAttempt.findFirst({
    where: { quizId: attempt.quizId, status: "SUBMITTED", id: { not: attempt.id }, answers: { some: { needsManualGrading: true } } },
    orderBy: { submittedAt: "asc" },
    select: { id: true },
  });

  return (
    <>
      <PageHeader
        title={`${attempt.student.name} — attempt ${attempt.attemptNumber}`}
        description={`${attempt.quiz.classwork.title}${attempt.versionLabel ? ` · form ${attempt.versionLabel}` : ""}`}
        back={{ href: `${base}/results`, label: "Results" }}
        actions={
          next ? (
            <Link href={`${base}/results/${next.id}`} className={buttonVariants({ variant: "outline" })}>
              Next to grade
            </Link>
          ) : undefined
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0">
          {attempt.status === "IN_PROGRESS" ? (
            <Panel>
              <p className="text-sm text-muted-foreground">This attempt is still in progress. Answers appear here once the student submits.</p>
            </Panel>
          ) : (
            <AnswerReview
              items={items}
              grading
              fileHref={(answerId) => `${base}/answer-file/${answerId}`}
              imageHref={(qid, url) => quizImageUrl(classroomId, classworkId, { id: qid, imageUrl: url }) ?? url}
            />
          )}
        </div>
        <aside className="grid content-start gap-4">
          <Panel title="Summary">
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Score</dt>
                <dd className="tabular-nums">{formatScore(attempt.score, attempt.maxScore)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Status</dt>
                <dd>{attempt.status === "GRADED" ? <Pill tone="success">Graded</Pill> : attempt.status === "SUBMITTED" ? <Pill tone="warning">Needs grading</Pill> : <Pill>In progress</Pill>}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Started</dt>
                <dd>{formatDateTime(attempt.startedAt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Submitted</dt>
                <dd>{attempt.submittedAt ? formatDateTime(attempt.submittedAt) : "—"}</dd>
              </div>
              {attempt.autoSubmitted && <p className="text-xs text-muted-foreground">Submitted automatically when time ran out.</p>}
              {overtime > 0 && <p className="text-xs text-warning">Submitted {overtime} minute{overtime === 1 ? "" : "s"} after the time limit.</p>}
            </dl>
          </Panel>
          <Panel title="Integrity log">
            <p className="mb-2 text-xs text-muted-foreground">Events recorded by the browser. They can have innocent causes and are not evidence of misconduct on their own.</p>
            {log.length === 0 ? (
              <p className="text-sm text-muted-foreground">No events recorded.</p>
            ) : (
              <ul className="grid max-h-72 gap-1 overflow-y-auto text-sm">
                {log.map((e, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>{EVENT_LABELS[e.type] ?? e.type}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{formatDateTime(e.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
