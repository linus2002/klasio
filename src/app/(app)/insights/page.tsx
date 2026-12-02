import Link from "next/link";
import type { Metadata } from "next";
import { BarChart3 } from "lucide-react";
import { db } from "@/server/db";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { studentAnalytics, classAnalytics } from "@/features/analytics/server";
import { PageHeader } from "@/components/app/page-header";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { BarChart, LineChart, ProgressBar, StackedBar } from "@/components/app/charts";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { formatDate, formatScore, percent } from "@/lib/format";

export const metadata: Metadata = { title: "Insights" };

export default async function InsightsPage() {
  const viewer = await requireInstitutionViewer();
  const teaches = viewer.hasRole("TEACHER", "TEACHING_ASSISTANT");
  if (teaches) return <TeacherInsights viewerId={viewer.user.id} institutionId={viewer.institution.id} />;
  return <StudentInsights studentId={viewer.user.id} institutionId={viewer.institution.id} />;
}

async function TeacherInsights({ viewerId, institutionId }: { viewerId: string; institutionId: string }) {
  const classes = await db.classroom.findMany({
    where: { institutionId, deletedAt: null, archivedAt: null, members: { some: { userId: viewerId, status: "ACTIVE", role: { not: "STUDENT" } } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  if (classes.length === 0) {
    return (
      <>
        <PageHeader title="Insights" />
        <EmptyState icon={BarChart3} title="No classes to analyse yet" />
      </>
    );
  }
  const stats = await Promise.all(classes.map(async (c) => ({ ...c, a: await classAnalytics(c.id) })));
  return (
    <>
      <PageHeader title="Insights" description="How your classes are doing, based on returned grades, submissions and attendance." />
      <div className="grid gap-4 md:grid-cols-2">
        {stats.map((c) => (
          <Panel key={c.id} title={c.name} action={<Link href={`/classes/${c.id}/insights`} className="text-sm text-primary hover:underline">Open</Link>}>
            <div className="grid grid-cols-3 gap-3 text-sm">
              <div>
                <p className="text-muted-foreground">Average</p>
                <p className="text-lg font-semibold tabular-nums">{percent(c.a.average)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Completion</p>
                <p className="text-lg font-semibold tabular-nums">{percent(c.a.completion)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Missing</p>
                <p className="text-lg font-semibold tabular-nums">{c.a.missingTotal}</p>
              </div>
            </div>
            <BarChart data={c.a.distribution} label={`Grade distribution for ${c.name}`} height={110} className="mt-4" />
          </Panel>
        ))}
      </div>
    </>
  );
}

async function StudentInsights({ studentId, institutionId }: { studentId: string; institutionId: string }) {
  const classes = await db.classroom.findMany({
    where: { institutionId, deletedAt: null, members: { some: { userId: studentId, role: "STUDENT", status: "ACTIVE" } } },
    select: { id: true },
  });
  const a = await studentAnalytics(studentId, classes.map((c) => c.id));
  return (
    <>
      <PageHeader title="My progress" description="Your learning at a glance. Only returned grades are counted." />
      <StatGrid className="mb-6">
        <Stat label="Average grade" value={percent(a.averagePct)} />
        <Stat label="Work completed" value={percent(a.completionRate)} />
        <Stat label="On time" value={percent(a.onTimeRate)} />
        <Stat label="Learning streak" value={`${a.streak} ${a.streak === 1 ? "day" : "days"}`} hint={`Active ${a.activeDays28} of the last 28 days`} />
      </StatGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Grade trend">
          {a.trend.every((t) => t.value === null) ? (
            <p className="text-sm text-muted-foreground">Your trend appears once teachers return graded work.</p>
          ) : (
            <LineChart data={a.trend} label="Average returned grade by month" />
          )}
        </Panel>
        <Panel title="By class">
          {a.subjects.length === 0 ? (
            <p className="text-sm text-muted-foreground">No classes yet.</p>
          ) : (
            <ul className="grid gap-3">
              {a.subjects.map((s) => (
                <li key={s.classroomId} className="text-sm">
                  <div className="mb-1 flex justify-between gap-2">
                    <Link href={`/classes/${s.classroomId}/grades`} className="truncate hover:underline">
                      {s.name}
                    </Link>
                    <span className="tabular-nums">{percent(s.pct)}</span>
                  </div>
                  <ProgressBar value={s.pct ?? 0} label={`${s.name} average`} />
                  {s.missing > 0 && <p className="mt-1 text-xs text-destructive">{s.missing} missing</p>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Strengths and areas to grow">
          <div className="grid gap-3 text-sm">
            <div>
              <p className="font-medium">Going well</p>
              <p className="text-muted-foreground">{a.strengths.length ? a.strengths.map((s) => `${s.name} (${percent(s.pct)})`).join(", ") : "Keep going — strengths show up after a few graded pieces of work."}</p>
            </div>
            <div>
              <p className="font-medium">Worth more practice</p>
              <p className="text-muted-foreground">{a.growthAreas.length ? a.growthAreas.map((s) => `${s.name} (${percent(s.pct)})`).join(", ") : "Nothing stands out right now."}</p>
            </div>
            <p className="text-xs text-muted-foreground">Based only on returned grades. Talk with your teacher about what would help most.</p>
          </div>
        </Panel>
        <Panel title="Attendance">
          <p className="mb-3 text-2xl font-semibold tabular-nums">{percent(a.attendance.rateAll)}</p>
          <StackedBar
            label="Your attendance by status"
            segments={[
              { label: "Present", value: a.attendance.present, className: "bg-success" },
              { label: "Late", value: a.attendance.late, className: "bg-warning" },
              { label: "Excused", value: a.attendance.excused, className: "bg-info" },
              { label: "Absent", value: a.attendance.absent, className: "bg-destructive" },
            ]}
          />
        </Panel>
        <Panel title="Recent activity" className="lg:col-span-2">
          {a.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">No work yet.</p>
          ) : (
            <ul className="divide-y">
              {a.items
                .filter((i) => i.dueAt && i.dueAt < new Date())
                .slice(-8)
                .reverse()
                .map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0 text-sm">
                    <div className="min-w-0 flex-1">
                      <Link href={`/classes/${i.classroomId}/classwork/${i.id}`} className="block truncate hover:underline">
                        {i.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {i.classroomName} · due {formatDate(i.dueAt)}
                      </p>
                    </div>
                    <span className="tabular-nums">{i.grade !== null ? formatScore(i.grade, i.maxPoints) : ""}</span>
                    <StatusBadge status={i.status} />
                  </li>
                ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
