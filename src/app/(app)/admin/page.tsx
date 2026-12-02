import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { StackedBar } from "@/components/app/charts";
import { institutionOverview } from "@/features/admin/queries";
import { listAlerts } from "@/features/interventions/queries";
import { DeleteAnnouncementButton, NewAnnouncementDialog } from "@/features/admin/components/announcements";
import { formatDate, humanize, percent } from "@/lib/format";

export const metadata: Metadata = { title: "Administration" };

export default async function AdminOverviewPage() {
  const viewer = await requireInstitutionViewer();
  if (!viewer.can("analytics.view") && !viewer.can("users.manage") && !viewer.isSystemAdmin) redirect("/dashboard?denied=1");
  const [o, alerts] = await Promise.all([
    institutionOverview(viewer.institution.id),
    viewer.can("interventions.view") ? listAlerts(viewer.institution.id, { status: "OPEN" }, 500) : Promise.resolve(null),
  ]);
  const enrollmentTotal = Object.values(o.enrollment).reduce((s, n) => s + n, 0);
  return (
    <>
      <PageHeader title="Administration" description={`${viewer.institution.name} at a glance.`} />
      <div className="grid gap-6">
        <StatGrid>
          <Stat label="Students" value={o.students} href={viewer.can("users.manage") ? "/admin/people?role=STUDENT" : undefined} />
          <Stat label="Teachers" value={o.teachers} hint={o.assistants ? `${o.assistants} teaching assistants` : undefined} href={viewer.can("users.manage") ? "/admin/people?view=staff" : undefined} />
          <Stat label="Active classes" value={o.activeClasses} href="/classes?view=all" />
          <Stat label="Active people (7 days)" value={o.activeUsers} hint={`${o.parents} parents and guardians connected`} />
        </StatGrid>
        <StatGrid>
          <Stat
            label="Attendance (30 days)"
            value={percent(o.attendance.rate)}
            hint={o.attendance.total ? `${o.attendance.total} records` : "No attendance taken yet"}
            tone={o.attendance.rate !== null && o.attendance.rate < 85 ? "warning" : "default"}
          />
          <Stat
            label="Work turned in (30 days)"
            value={percent(o.completion.rate)}
            hint={o.completion.assigned ? `${o.completion.turnedIn} of ${o.completion.assigned} assigned` : "No work was due"}
          />
          <Stat label="Pending enrollments" value={o.enrollment.PENDING ?? 0} href={viewer.can("enrollment.manage") ? "/admin/enrollment" : undefined} tone={(o.enrollment.PENDING ?? 0) > 0 ? "warning" : "default"} />
          {alerts && <Stat label="Open support signals" value={alerts.length} href="/admin/interventions" />}
        </StatGrid>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Attendance mix (30 days)">
            {o.attendance.total ? (
              <StackedBar
                label="Attendance status distribution"
                segments={[
                  { label: "Present", value: o.attendance.present, className: "bg-success" },
                  { label: "Late", value: o.attendance.late, className: "bg-warning" },
                  { label: "Excused", value: o.attendance.excused, className: "bg-info" },
                  { label: "Absent", value: o.attendance.absent, className: "bg-destructive" },
                ]}
              />
            ) : (
              <p className="text-sm text-muted-foreground">No attendance recorded in the last 30 days.</p>
            )}
          </Panel>
          <Panel title="Enrollment">
            {enrollmentTotal ? (
              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                {Object.entries(o.enrollment).map(([s, n]) => (
                  <div key={s}>
                    <dt className="text-muted-foreground">{humanize(s)}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{n}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">No enrollments recorded yet.</p>
            )}
          </Panel>
        </div>

        <Panel title="Departments" bodyClassName="p-0">
          {o.departments.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              No departments yet.{" "}
              {viewer.can("academics.manage") && (
                <Link href="/admin/academics?tab=departments" className="text-primary hover:underline">
                  Add departments
                </Link>
              )}
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Department</th>
                  <th className="px-4 py-2 text-right font-medium">Staff</th>
                  <th className="px-4 py-2 text-right font-medium">Subjects</th>
                  <th className="px-4 py-2 text-right font-medium">Active classes</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {o.departments.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-2">{d.name}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{d.staff}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{d.subjects}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{d.classes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Institution announcements" action={viewer.can("announcements.publish") ? <NewAnnouncementDialog /> : undefined}>
          {o.announcements.length === 0 ? (
            <p className="text-sm text-muted-foreground">No announcements yet.</p>
          ) : (
            <ul className="divide-y">
              {o.announcements.map((a) => (
                <li key={a.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{a.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(a.publishedAt)} · {{ ALL: "Everyone", STAFF: "Staff", STUDENTS: "Students", PARENTS: "Parents and guardians" }[a.audience] ?? a.audience}
                    </p>
                    <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{a.body}</p>
                  </div>
                  {viewer.can("announcements.publish") && <DeleteAnnouncementButton id={a.id} />}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
