import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { classAnalytics } from "@/features/analytics/server";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { BarChart, LineChart } from "@/components/app/charts";
import { Pill } from "@/components/app/status-badge";
import { formatDate, humanize, percent, relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Insights" };

export default async function ClassInsightsPage({ params }: { params: Promise<{ classroomId: string }> }) {
  const { classroomId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  if (!access.can.staff) notFound();
  const [a, alerts] = await Promise.all([
    classAnalytics(classroomId),
    db.interventionAlert.findMany({
      where: { classroomId, status: { in: ["OPEN", "ACKNOWLEDGED"] } },
      orderBy: { updatedAt: "desc" },
      select: { id: true, signal: true, severity: true, status: true, updatedAt: true, student: { select: { id: true, name: true } } },
    }),
  ]);
  const watch = a.rows.filter((r) => r.missing >= 2 || (r.pct !== null && r.pct < 75) || r.absences >= 3 || r.activity14 === 0);
  return (
    <div className="grid gap-6">
      <StatGrid>
        <Stat label="Class average" value={percent(a.average)} hint="Returned grades" />
        <Stat label="Completion" value={percent(a.completion)} hint="Past-due work turned in" />
        <Stat label="Missing submissions" value={a.missingTotal} tone={a.missingTotal ? "warning" : "default"} />
        <Stat label="Open support alerts" value={alerts.length} />
      </StatGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Grade distribution">
          <BarChart data={a.distribution} label="Number of students by average grade band" height={150} />
        </Panel>
        <Panel title="Attendance by session">
          {a.attendanceTrend.length === 0 ? <p className="text-sm text-muted-foreground">No attendance sessions yet.</p> : <LineChart data={a.attendanceTrend} label="Attendance rate per session" />}
        </Panel>
        <Panel title="Assignment averages" className="lg:col-span-2">
          {a.itemStats.length === 0 ? (
            <p className="text-sm text-muted-foreground">Averages appear after grades are returned.</p>
          ) : (
            <BarChart data={a.itemStats.slice(-10).map((i) => ({ label: i.title, value: i.average }))} max={100} suffix="%" label="Class average per assignment" height={170} />
          )}
        </Panel>
      </div>

      <Panel title="Early-intervention signals">
        <p className="mb-3 text-xs text-muted-foreground">
          Signals are generated from missing work, attendance, grade trends and participation. They are prompts for you to check in — they are never labels or automatic decisions.
        </p>
        {alerts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No open alerts for this class.</p>
        ) : (
          <ul className="divide-y">
            {alerts.map((al) => (
              <li key={al.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <Link href={`/classes/${classroomId}/people/${al.student.id}`} className="font-medium hover:underline">
                  {al.student.name}
                </Link>
                <span className="text-muted-foreground">{humanize(al.signal)}</span>
                <Pill tone={al.severity === "high" ? "danger" : "warning"}>{humanize(al.severity)}</Pill>
                <span className="ml-auto text-xs text-muted-foreground">
                  {humanize(al.status)} · {relativeTime(al.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Students" bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-4 py-2 font-medium">Student</th>
                <th className="px-4 py-2 font-medium">Average</th>
                <th className="px-4 py-2 font-medium">Completion</th>
                <th className="px-4 py-2 font-medium">Missing</th>
                <th className="px-4 py-2 font-medium">Absences</th>
                <th className="px-4 py-2 font-medium">Activity, 14 days</th>
              </tr>
            </thead>
            <tbody>
              {a.rows.map((r) => (
                <tr key={r.id} className={cn("border-b last:border-0", watch.includes(r) && "bg-warning/5")}>
                  <td className="px-4 py-2">
                    <Link href={`/classes/${classroomId}/people/${r.id}`} className="hover:underline">
                      {r.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2 tabular-nums">{percent(r.pct)}</td>
                  <td className="px-4 py-2 tabular-nums">{percent(r.completion)}</td>
                  <td className={cn("px-4 py-2 tabular-nums", r.missing >= 2 && "text-destructive")}>{r.missing}</td>
                  <td className={cn("px-4 py-2 tabular-nums", r.absences >= 3 && "text-destructive")}>{r.absences}</td>
                  <td className="px-4 py-2 tabular-nums">{r.activity14}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-2 text-xs text-muted-foreground">
          Highlighted rows meet at least one check-in threshold (2+ missing, average below 75%, 3+ absences, or no activity in 14 days). As of {formatDate(new Date())}.
        </p>
      </Panel>
    </div>
  );
}
