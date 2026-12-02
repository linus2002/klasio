import type { Metadata } from "next";
import { Download } from "lucide-react";
import { db } from "@/server/db";
import { requirePermissionPage } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { BarChart } from "@/components/app/charts";
import { buttonVariants } from "@/components/ui/button";
import { PrintButton } from "@/features/admin/components/print-button";
import { classReport, completionRate, enrollmentStats, institutionOverview } from "@/features/admin/queries";
import { formatDateTime, humanize, percent } from "@/lib/format";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage() {
  const viewer = await requirePermissionPage("reports.view");
  const institutionId = viewer.institution.id;
  const now = new Date();
  const [overview, rows, enrollment, completion, engagement] = await Promise.all([
    institutionOverview(institutionId, now),
    classReport(institutionId, now),
    enrollmentStats(institutionId),
    completionRate({ classroom: { institutionId, deletedAt: null } }, new Date(now.getTime() - 30 * 86400_000), now),
    db.activityEvent.groupBy({ by: ["type"], where: { institutionId, createdAt: { gte: new Date(now.getTime() - 30 * 86400_000) } }, _count: true }),
  ]);
  const graded = rows.filter((r) => r.averageGrade !== null);
  return (
    <>
      <PageHeader
        title="Institutional report"
        description={`${viewer.institution.name} · generated ${formatDateTime(now)} · figures cover the last 30 days unless noted.`}
        actions={
          <div className="flex flex-wrap gap-2 no-print">
            <a href="/admin/reports/export?kind=classes" className={buttonVariants({ variant: "outline" })}>
              <Download /> Classes CSV
            </a>
            <a href="/admin/reports/export?kind=enrollment" className={buttonVariants({ variant: "outline" })}>
              <Download /> Enrollment CSV
            </a>
            <PrintButton />
          </div>
        }
      />
      <div className="grid gap-6">
        <StatGrid>
          <Stat label="Students" value={overview.students} />
          <Stat label="Teachers" value={overview.teachers} />
          <Stat label="Active classes" value={overview.activeClasses} />
          <Stat label="Attendance rate" value={percent(overview.attendance.rate)} />
        </StatGrid>
        <StatGrid>
          <Stat label="Work turned in" value={percent(completion.rate)} hint={`${completion.turnedIn} of ${completion.assigned} assigned`} />
          <Stat label="Approved enrollments" value={enrollment.byStatus.APPROVED ?? 0} />
          <Stat label="Pending enrollments" value={enrollment.byStatus.PENDING ?? 0} />
          <Stat label="Learning activity events" value={engagement.reduce((s, e) => s + e._count, 0)} hint={engagement.map((e) => `${humanize(e.type)} ${e._count}`).join(" · ") || "No activity recorded"} />
        </StatGrid>

        {graded.length > 0 && (
          <Panel title="Average returned grade by class">
            <BarChart label="Average returned grade by class" data={graded.map((r) => ({ label: r.name, value: r.averageGrade }))} max={100} suffix="%" />
          </Panel>
        )}

        <Panel title="Classes" bodyClassName="p-0 overflow-x-auto">
          {rows.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No active classes.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Class</th>
                  <th className="px-4 py-2 font-medium">Teacher</th>
                  <th className="px-4 py-2 text-right font-medium">Students</th>
                  <th className="px-4 py-2 text-right font-medium">Attendance</th>
                  <th className="px-4 py-2 text-right font-medium">Avg grade</th>
                  <th className="px-4 py-2 text-right font-medium">Turned in</th>
                  <th className="px-4 py-2 text-right font-medium">Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2">
                      <p className="font-medium">{r.name}</p>
                      <p className="text-xs text-muted-foreground">{[r.section, r.subject].filter(Boolean).join(" · ")}</p>
                    </td>
                    <td className="px-4 py-2">{r.teacher}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.students}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{percent(r.attendanceRate)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{percent(r.averageGrade)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{percent(r.completionRate)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.engagement}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Enrollment by program">
            {enrollment.byProgram.length === 0 ? (
              <p className="text-sm text-muted-foreground">No approved enrollments.</p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {enrollment.byProgram.map((p) => (
                  <li key={p.name} className="flex justify-between">
                    <span>{p.name}</span>
                    <span className="tabular-nums">{p.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Enrollment by section">
            {enrollment.bySection.length === 0 ? (
              <p className="text-sm text-muted-foreground">No approved enrollments.</p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {enrollment.bySection.map((s) => (
                  <li key={s.name} className="flex justify-between">
                    <span>{s.name}</span>
                    <span className="tabular-nums">
                      {s.count}
                      {s.capacity ? ` / ${s.capacity}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <p className="text-xs text-muted-foreground">
          Averages use grades returned to students. Attendance counts present and late as attended. These figures describe groups and should not be used to judge individual students.
        </p>
      </div>
    </>
  );
}
