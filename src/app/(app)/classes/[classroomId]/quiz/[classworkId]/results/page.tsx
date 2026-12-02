import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { PageHeader } from "@/components/app/page-header";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { BarChart } from "@/components/app/charts";
import { EmptyState } from "@/components/app/empty-state";
import { Pill } from "@/components/app/status-badge";
import { UserAvatar } from "@/components/app/user-avatar";
import { formatDateTime, formatScore, percent } from "@/lib/format";
import { finalizeExpired, loadQuizClasswork, releaseDueResults } from "@/features/assessments/server";
import { getResultsData } from "@/features/assessments/queries";
import { typeLabel } from "@/features/assessments/question-types";
import { QuizNav } from "@/features/assessments/components/quiz-nav";
import { ResultsActions } from "@/features/assessments/components/results-actions";
import { LiveRefresh } from "@/components/app/live-refresh";

export const metadata: Metadata = { title: "Quiz results" };
export const dynamic = "force-dynamic";

export default async function QuizResultsPage({ params }: { params: Promise<{ classroomId: string; classworkId: string }> }) {
  const { classroomId, classworkId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  const base = `/classes/${classroomId}/quiz/${classworkId}`;
  if (!access.can.grade) redirect(base);
  const loaded = await loadQuizClasswork(classroomId, classworkId);
  if (!loaded) notFound();
  const { classwork, quiz } = loaded;
  await finalizeExpired(quiz.id);
  await releaseDueResults({ ...quiz, classwork });
  const data = await getResultsData(quiz, classroomId, classwork.assignToAll, classwork.assignees.map((a) => a.userId));
  const s = data.stats;

  return (
    <>
      <LiveRefresh types={["submission"]} classroomId={classroomId} />
      <PageHeader
        title={classwork.title}
        description={`${quiz.isExam ? "Examination" : "Quiz"} results · ${data.scorePolicy === "best" ? "highest" : "latest"} attempt counts toward the grade`}
        back={{ href: `/classes/${classroomId}/classwork`, label: "Classwork" }}
        actions={<ResultsActions classworkId={classworkId} unreleased={s.unreleased} canRegrade={access.can.grade} exportHref={`${base}/results/export`} />}
      />
      <QuizNav base={base} canEdit={access.can.teach} />

      <StatGrid className="mb-6">
        <Stat label="Submitted" value={`${s.submitted}/${s.assigned}`} hint={s.inProgress ? `${s.inProgress} in progress` : undefined} />
        <Stat label="Average score" value={percent(s.average, 1)} />
        <Stat label="Pass rate" value={s.passRate === null ? "—" : percent(s.passRate, 0)} hint={quiz.passingScore !== null ? `Passing score ${quiz.passingScore}%` : "No passing score set"} />
        <Stat label="Waiting to be graded" value={data.toGrade.length} tone={data.toGrade.length ? "warning" : "default"} hint={s.unreleased ? `${s.unreleased} graded but not released` : undefined} />
      </StatGrid>

      {data.toGrade.length > 0 && (
        <Panel title="Needs grading" className="mb-6">
          <ul className="grid gap-2">
            {data.toGrade.map((g) => (
              <li key={g.attemptId} className="flex flex-wrap items-center gap-3 text-sm">
                <UserAvatar name={g.student.name} id={g.student.id} size="xs" />
                <span className="flex-1">
                  {g.student.name} <span className="text-muted-foreground">· attempt {g.attemptNumber}</span>
                </span>
                <Pill tone="warning">
                  {g.pending} answer{g.pending === 1 ? "" : "s"}
                </Pill>
                <Link href={`${base}/results/${g.attemptId}`} className="text-primary hover:underline">
                  Grade
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Panel title="Score distribution">
          {s.submitted ? <BarChart data={data.buckets} label="Number of students in each score range (percent)" height={170} /> : <p className="text-sm text-muted-foreground">No submissions yet.</p>}
        </Panel>
        <Panel title="Most missed questions">
          {data.mostMissed.length ? (
            <ul className="grid gap-3">
              {data.mostMissed.map((q) => (
                <li key={q.id} className="text-sm">
                  <p className="line-clamp-2">
                    {q.position + 1}. {q.prompt}
                  </p>
                  <p className="text-xs text-muted-foreground">{percent(q.correctRate, 0)} answered correctly</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Shows up once students submit.</p>
          )}
        </Panel>
      </div>

      <Panel title="Students" className="mb-6" bodyClassName="p-0">
        {data.rows.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No students assigned" compact />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Student</th>
                  <th scope="col" className="px-4 py-2 font-medium">Attempts</th>
                  <th scope="col" className="px-4 py-2 font-medium">Counting score</th>
                  <th scope="col" className="px-4 py-2 font-medium">Integrity events</th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.student.id} className="border-b last:border-0 align-top">
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2">
                        <UserAvatar name={r.student.name} id={r.student.id} size="xs" />
                        {r.student.name}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.attempts.length === 0 ? (
                        <span className="text-muted-foreground">Not started</span>
                      ) : (
                        <ul className="grid gap-1">
                          {r.attempts.map((a) => (
                            <li key={a.id} className="text-xs">
                              <Link href={`${base}/results/${a.id}`} className="text-primary hover:underline">
                                #{a.attemptNumber}
                              </Link>{" "}
                              {a.status === "IN_PROGRESS" ? (
                                <span className="text-muted-foreground">in progress since {formatDateTime(a.startedAt)}</span>
                              ) : (
                                <>
                                  <span className="tabular-nums">{formatScore(a.score, a.maxScore)}</span>
                                  <span className="text-muted-foreground">
                                    {" "}
                                    · {formatDateTime(a.submittedAt)}
                                    {a.autoSubmitted ? " · auto-submitted" : ""}
                                    {a.version ? ` · form ${a.version}` : ""}
                                  </span>
                                  {a.pendingManual > 0 && <Pill tone="warning" className="ml-1">needs grading</Pill>}
                                </>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {r.countingScore === null ? "—" : formatScore(r.countingScore, classwork.maxPoints)}
                      {r.countingScore !== null && !r.released && <span className="block text-xs text-muted-foreground">Not released</span>}
                      {r.isLate && <Pill tone="warning" className="ml-1">Late</Pill>}
                    </td>
                    <td className="px-4 py-2.5">{r.integrityEvents ? <Pill tone="info">{r.integrityEvents}</Pill> : <span className="text-muted-foreground">None</span>}</td>
                    <td className="px-4 py-2.5 text-right">
                      {r.attempts.length > 0 && (
                        <Link href={`${base}/results/${r.attempts[r.attempts.length - 1]!.id}`} className="text-primary hover:underline">
                          Review
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Question analysis" bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Question</th>
                <th scope="col" className="px-4 py-2 font-medium">Type</th>
                <th scope="col" className="px-4 py-2 font-medium">Answered correctly</th>
                <th scope="col" className="px-4 py-2 font-medium">Average points</th>
                <th scope="col" className="px-4 py-2 font-medium">Average time</th>
              </tr>
            </thead>
            <tbody>
              {data.perQuestion.map((q) => (
                <tr key={q.id} className="border-b last:border-0">
                  <td className="max-w-md px-4 py-2.5">
                    <span className="line-clamp-2">
                      {q.position + 1}. {q.prompt}
                    </span>
                    {q.version && <span className="text-xs text-muted-foreground">Form {q.version}</span>}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{typeLabel(q.type)}</td>
                  <td className="px-4 py-2.5 tabular-nums">
                    {q.correctRate === null ? "—" : percent(q.correctRate, 0)}
                    {q.pending > 0 && <span className="block text-xs text-muted-foreground">{q.pending} to grade</span>}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums">{q.avgPoints === null ? "—" : `${q.avgPoints.toFixed(1)}/${q.points}`}</td>
                  <td className="px-4 py-2.5 tabular-nums">{q.responses ? `${Math.round(q.avgTimeSec)}s` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
