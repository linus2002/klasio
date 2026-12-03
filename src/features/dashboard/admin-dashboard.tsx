import Link from "next/link";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";
import { HeroStat, HeroStatGrid } from "@/components/app/hero-stat";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { BarChart, StackedBar } from "@/components/app/charts";
import { percent, relativeTime } from "@/lib/format";
import { greeting } from "./shared";

const DAY = 86400_000;

export async function AdminDashboard({ viewer }: { viewer: Viewer & { institution: NonNullable<Viewer["institution"]> } }) {
  const inst = viewer.institution.id;
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * DAY);
  const [roles, classes, enrollment, attendance, activeUsers, departments, announcements, submissions] = await Promise.all([
    db.institutionMembership.groupBy({ by: ["role"], where: { institutionId: inst, status: "ACTIVE" }, _count: true }),
    db.classroom.count({ where: { institutionId: inst, deletedAt: null, archivedAt: null } }),
    db.enrollment.groupBy({ by: ["status"], where: { institutionId: inst }, _count: true }),
    db.attendanceRecord.groupBy({ by: ["status"], where: { session: { classroom: { institutionId: inst }, date: { gte: since30 } } }, _count: true }),
    db.session.findMany({
      where: { lastSeenAt: { gte: new Date(now.getTime() - 7 * DAY) }, user: { memberships: { some: { institutionId: inst, status: "ACTIVE" } } } },
      distinct: ["userId"],
      select: { userId: true },
    }),
    db.department.findMany({
      where: { institutionId: inst },
      select: { id: true, name: true, _count: { select: { members: true, subjects: true } } },
      orderBy: { name: "asc" },
    }),
    db.institutionAnnouncement.findMany({ where: { OR: [{ institutionId: inst }, { institutionId: null }] }, orderBy: { publishedAt: "desc" }, take: 4 }),
    db.submission.groupBy({
      by: ["status"],
      where: { classwork: { classroom: { institutionId: inst }, dueAt: { gte: since30, lt: now }, deletedAt: null } },
      _count: true,
    }),
  ]);
  const count = (r: string) => roles.find((x) => x.role === r)?._count ?? 0;
  const enr = (s: string) => enrollment.find((x) => x.status === s)?._count ?? 0;
  const att = (s: string) => attendance.find((x) => x.status === s)?._count ?? 0;
  const attTotal = attendance.reduce((s, a) => s + a._count, 0);
  const turnedIn = submissions.filter((s) => ["SUBMITTED", "LATE", "GRADED", "RETURNED"].includes(s.status)).reduce((a, s) => a + s._count, 0);
  const subTotal = submissions.reduce((a, s) => a + s._count, 0);
  return (
    <>
      <PageHeader
        title={greeting(viewer.user.name)}
        description={viewer.institution.name}
        actions={
          viewer.can("analytics.view") ? (
            <Link href="/admin" className="text-sm text-primary hover:underline">
              Open administration
            </Link>
          ) : undefined
        }
      />
      <HeroStatGrid className="mb-6">
        <HeroStat tone="blue" art="people" label="Students" value={count("STUDENT")} description="Active student accounts" href={viewer.can("users.manage") ? "/admin/people?role=STUDENT" : undefined} cta="Manage" />
        <HeroStat tone="yellow" art="review" label="Teachers" value={count("TEACHER")} description="Active teaching staff" href={viewer.can("users.manage") ? "/admin/people?role=TEACHER" : undefined} cta="Manage" />
        <HeroStat tone="sky" art="classes" label="Active classes" value={classes} description="Classes running this term" href="/classes?view=all" cta="View classes" />
        <HeroStat tone="mint" art="chart" label="Active users" value={activeUsers.length} description="People who signed in during the last 7 days" />
      </HeroStatGrid>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Enrollment" className="lg:col-span-1">
          <BarChart
            label="Enrollment records by status"
            data={[
              { label: "Pending", value: enr("PENDING") },
              { label: "Approved", value: enr("APPROVED") },
              { label: "Rejected", value: enr("REJECTED") },
              { label: "Transferred", value: enr("TRANSFERRED") },
              { label: "Withdrawn", value: enr("WITHDRAWN") },
            ]}
            height={140}
          />
          {enr("PENDING") > 0 && viewer.can("enrollment.manage") && (
            <Link href="/admin/enrollment" className="mt-3 block text-sm text-primary hover:underline">
              Review {enr("PENDING")} pending
            </Link>
          )}
        </Panel>
        <Panel title="Attendance, last 30 days">
          <p className="mb-3 text-2xl font-semibold tabular-nums">{percent(attTotal ? ((attTotal - att("ABSENT")) / attTotal) * 100 : null)}</p>
          <StackedBar
            label="Attendance records by status"
            segments={[
              { label: "Present", value: att("PRESENT"), className: "bg-success" },
              { label: "Late", value: att("LATE"), className: "bg-warning" },
              { label: "Excused", value: att("EXCUSED"), className: "bg-info" },
              { label: "Absent", value: att("ABSENT"), className: "bg-destructive" },
            ]}
          />
        </Panel>
        <Panel title="Assignment completion, 30 days">
          <p className="mb-1 text-2xl font-semibold tabular-nums">{percent(subTotal ? (turnedIn / subTotal) * 100 : null)}</p>
          <p className="text-sm text-muted-foreground">
            {turnedIn} of {subTotal} tracked submissions on past-due work were turned in.
          </p>
        </Panel>
        <Panel title="Departments" className="lg:col-span-2">
          {departments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No departments yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-medium">Department</th>
                  <th className="pb-2 font-medium">Staff</th>
                  <th className="pb-2 font-medium">Subjects</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((d) => (
                  <tr key={d.id} className="border-t">
                    <td className="py-2">{d.name}</td>
                    <td className="py-2 tabular-nums">{d._count.members}</td>
                    <td className="py-2 tabular-nums">{d._count.subjects}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel title="Announcements">
          {announcements.length === 0 ? (
            <p className="text-sm text-muted-foreground">No announcements.</p>
          ) : (
            <ul className="grid gap-3">
              {announcements.map((a) => (
                <li key={a.id}>
                  <p className="text-sm font-medium">{a.title}</p>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{a.body}</p>
                  <p className="text-xs text-muted-foreground">{relativeTime(a.publishedAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
