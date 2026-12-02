import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Clock, Info, ShieldCheck } from "lucide-react";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { Pill, StatusBadge } from "@/components/app/status-badge";
import { RichText } from "@/components/app/rich-text";
import { buttonVariants } from "@/components/ui/button";
import { dueLabel, formatDateTime, formatScore } from "@/lib/format";
import { effectiveStatus } from "@/server/work-status";
import { canStart, finalizeExpired, isAssigned, loadQuizClasswork, quizImageUrl, releaseDueResults } from "@/features/assessments/server";
import { getStudentQuizView, reviewAnswers } from "@/features/assessments/queries";
import { percentScore } from "@/features/assessments/grading";
import { readExtras } from "@/features/assessments/question-types";
import { AnswerReview } from "@/features/assessments/components/answer-review";
import { QuizNav } from "@/features/assessments/components/quiz-nav";
import { StartAttemptButton } from "@/features/assessments/components/start-button";

export const metadata: Metadata = { title: "Quiz" };
export const dynamic = "force-dynamic";

export default async function QuizLandingPage({ params, searchParams }: { params: Promise<{ classroomId: string; classworkId: string }>; searchParams: Promise<{ submitted?: string }> }) {
  const { classroomId, classworkId } = await params;
  const { submitted } = await searchParams;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  const loaded = await loadQuizClasswork(classroomId, classworkId);
  if (!loaded) notFound();
  const { classwork, quiz } = loaded;
  if (!access.can.staff && classwork.status !== "PUBLISHED") notFound();
  if (access.isStudent && !isAssigned(classwork, viewer.user.id)) notFound();

  await releaseDueResults({ ...quiz, classwork });
  const base = `/classes/${classroomId}/quiz/${classworkId}`;
  const extras = readExtras(quiz.integrity);
  const questionCount = await db.question.count({ where: { quizId: quiz.id, versionLabel: null } });
  const label = quiz.isExam ? "exam" : "quiz";

  const policy = (
    <Panel title="Before you start">
      <ul className="grid gap-2 text-sm">
        <li className="flex gap-2">
          <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>
            {quiz.durationMinutes ? `${quiz.durationMinutes} minute time limit${quiz.autoSubmit ? ", submitted automatically when time runs out" : ""}.` : "No time limit."}
            {quiz.startsAt && ` Opens ${formatDateTime(quiz.startsAt)}.`}
            {quiz.endsAt && ` Closes ${formatDateTime(quiz.endsAt)}.`}
          </span>
        </li>
        <li className="flex gap-2">
          <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>
            {quiz.attemptsAllowed === 1 ? "One attempt." : `${quiz.attemptsAllowed} attempts — your ${extras.scorePolicy === "best" ? "highest" : "latest"} score counts.`}
            {quiz.negativeMarking && " Wrong answers on some objective questions lose points; unanswered questions never do."}
            {quiz.passingScore !== null && ` Passing score: ${quiz.passingScore}%.`}
            {" "}Your answers save automatically as you go.
          </span>
        </li>
        {(extras.logVisibilityChanges || extras.requestFullscreen || extras.preventBacktracking) && (
          <li className="flex gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span>
              {extras.logVisibilityChanges && "Leaving this tab is recorded for your teacher. "}
              {extras.requestFullscreen && "You'll be asked to use full screen. "}
              {extras.preventBacktracking && "You can't return to earlier questions. "}
              These records help your teacher understand what happened during the {label}; they don&apos;t prove or prevent anything on their own, and your teacher reviews them before drawing any conclusion. If something goes wrong (for example, your connection drops), tell your teacher.
            </span>
          </li>
        )}
      </ul>
    </Panel>
  );

  const header = (
    <PageHeader
      title={classwork.title}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <span>{quiz.isExam ? "Examination" : "Quiz"}</span>
          {classwork.maxPoints !== null && <span>· {classwork.maxPoints} points</span>}
          <span>· {questionCount} question{questionCount === 1 ? "" : "s"}</span>
          {classwork.dueAt && <span>· {dueLabel(classwork.dueAt)}</span>}
        </span>
      }
      back={{ href: `/classes/${classroomId}/classwork`, label: "Classwork" }}
    />
  );

  // ── Staff preview ──────────────────────────────────────────────────────────
  if (access.can.staff) {
    return (
      <>
        {header}
        <QuizNav base={base} canEdit={access.can.teach} />
        <div className="grid gap-4 lg:max-w-3xl">
          <p className="rounded-lg border bg-surface px-3 py-2 text-sm text-muted-foreground">This is what students see before starting. Students can&apos;t start the {label} until it&apos;s published.</p>
          {classwork.instructions && (
            <Panel title="Instructions">
              <RichText text={classwork.instructions} />
            </Panel>
          )}
          {policy}
        </div>
      </>
    );
  }

  // ── Guardian view ──────────────────────────────────────────────────────────
  if (access.isGuardian) {
    const [children, subs] = await Promise.all([
      db.user.findMany({ where: { id: { in: access.guardianOf } }, select: { id: true, name: true } }),
      db.submission.findMany({ where: { classworkId, studentId: { in: access.guardianOf } } }),
    ]);
    return (
      <>
        {header}
        <Panel title="Your children">
          <ul className="grid gap-2">
            {children.map((c) => {
              const s = subs.find((x) => x.studentId === c.id);
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{c.name}</span>
                  <StatusBadge status={effectiveStatus(s, classwork)} />
                  {s?.returnedAt && <span className="tabular-nums">{formatScore(s.grade, classwork.maxPoints)}</span>}
                </li>
              );
            })}
          </ul>
        </Panel>
      </>
    );
  }

  // ── Student view ───────────────────────────────────────────────────────────
  await finalizeExpired(quiz.id, viewer.user.id);
  const view = await getStudentQuizView(viewer.user.id, quiz, classworkId);
  const inProgress = view.attempts.find((a) => a.status === "IN_PROGRESS");
  const check = canStart(quiz, classwork, view.attempts, view.accommodation?.extraAttempts ?? 0);
  const allowed = quiz.attemptsAllowed + (view.accommodation?.extraAttempts ?? 0);
  const closed = view.attempts.filter((a) => a.status !== "IN_PROGRESS");
  const questions = view.released ? await db.question.findMany({ where: { quizId: quiz.id } }) : [];
  const status = effectiveStatus(view.submission, classwork);
  const pct = view.released ? percentScore(view.submission?.grade, classwork.maxPoints) : null;

  return (
    <>
      {header}
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="grid min-w-0 content-start gap-4">
          {submitted && (
            <p className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm" role="status">
              Your answers were submitted.{" "}
              {view.released ? "Your results are below." : quiz.releaseResults === "MANUAL" ? "Your teacher will release results later." : quiz.releaseResults === "AFTER_DUE" ? "Results will be available after the due date." : "Some answers need to be graded by your teacher first."}
            </p>
          )}
          {classwork.instructions && (
            <Panel title="Instructions">
              <RichText text={classwork.instructions} />
            </Panel>
          )}
          {policy}
          {view.released &&
            closed.map((a) => (
              <section key={a.id} aria-labelledby={`att-${a.id}`}>
                <h2 id={`att-${a.id}`} className="mb-2 text-base font-semibold">
                  Attempt {a.attemptNumber} review{" "}
                  <span className="font-normal text-muted-foreground">
                    · {formatScore(a.score, a.maxScore)}
                    {a.status === "SUBMITTED" ? " so far — some answers are still being graded" : ""}
                  </span>
                </h2>
                <AnswerReview
                  items={reviewAnswers(questions, a, quiz.showExplanations)}
                  fileHref={(answerId) => `${base}/answer-file/${answerId}`}
                  imageHref={(qid, url) => quizImageUrl(classroomId, classworkId, { id: qid, imageUrl: url }) ?? url}
                />
              </section>
            ))}
        </div>
        <aside className="grid content-start gap-4">
          <Panel title="Your work">
            <div className="grid gap-3 text-sm">
              <div className="flex items-center justify-between">
                <StatusBadge status={status} />
                {view.submission?.isLate && <Pill tone="warning">Late</Pill>}
              </div>
              {view.released ? (
                <p className="text-2xl font-semibold tabular-nums">
                  {formatScore(view.submission?.grade, classwork.maxPoints)}
                  {pct !== null && <span className="ml-2 text-sm font-normal text-muted-foreground">{pct}%</span>}
                </p>
              ) : closed.length > 0 ? (
                <p className="text-muted-foreground">Results aren&apos;t released yet.</p>
              ) : null}
              {view.released && quiz.passingScore !== null && pct !== null && <Pill tone={pct >= quiz.passingScore ? "success" : "danger"}>{pct >= quiz.passingScore ? "Passed" : "Below passing score"}</Pill>}
              <p className="text-muted-foreground">
                Attempts used: {closed.length} of {allowed}
                {view.accommodation && (view.accommodation.extraMinutes > 0 || view.accommodation.extraAttempts > 0) && (
                  <span className="block text-xs">Includes your accommodation{view.accommodation.extraMinutes ? ` of ${view.accommodation.extraMinutes} extra minutes` : ""}.</span>
                )}
              </p>
              {inProgress ? (
                <StartAttemptButton classworkId={classworkId} resume timed={false} label="Resume attempt" />
              ) : check.ok ? (
                <StartAttemptButton classworkId={classworkId} resume={false} timed={Boolean(quiz.durationMinutes)} label={closed.length ? "Start another attempt" : `Start ${label}`} />
              ) : (
                <p className="text-muted-foreground">{check.reason}</p>
              )}
            </div>
          </Panel>
          {closed.length > 0 && (
            <Panel title="Attempt history">
              <ul className="grid gap-2 text-sm">
                {closed.map((a) => (
                  <li key={a.id} className="flex justify-between gap-2">
                    <span>
                      Attempt {a.attemptNumber}
                      <span className="block text-xs text-muted-foreground">
                        {formatDateTime(a.submittedAt)}
                        {a.autoSubmitted ? " · auto-submitted" : ""}
                      </span>
                    </span>
                    <span className="tabular-nums">{view.released ? formatScore(a.score, a.maxScore) : "Submitted"}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Link href={`/classes/${classroomId}/classwork`} className={buttonVariants({ variant: "outline" })}>
            Back to classwork
          </Link>
        </aside>
      </div>
    </>
  );
}
