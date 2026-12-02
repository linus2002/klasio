import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Bell, FileText, MessageSquare, Award } from "lucide-react";
import { requireViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { StackedBar } from "@/components/app/charts";
import { RichText } from "@/components/app/rich-text";
import { Pill } from "@/components/app/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { coverClass } from "@/config/cover";
import { readPolicy } from "@/config/policies";
import { dueLabel, formatDate, formatDateTime, percent, relativeTime } from "@/lib/format";
import { childAnnouncements, childAttendance, childLink, childOverview, childTeachers, childWork } from "@/features/guardian/queries";

export const metadata: Metadata = { title: "Child overview" };

export default async function ChildPage({ params }: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await params;
  const viewer = await requireViewer();
  const link = await childLink(viewer.user.id, studentId);
  if (!link) notFound();
  const inst = link.institutionId;
  const [overview, work, attendance, announcements, teachers] = await Promise.all([
    childOverview(studentId, inst),
    childWork(studentId, inst),
    childAttendance(studentId, inst),
    childAnnouncements(studentId, inst),
    childTeachers(studentId, inst),
  ]);
  const name = link.student.name;
  const messagingAllowed = readPolicy(link.institution.settings).parentTeacherMessaging;
  const first = name.split(" ")[0];

  return (
    <>
      <PageHeader
        back={{ href: "/children", label: "My children" }}
        title={name}
        description={`${link.institution.name} · ${link.relationship}`}
        actions={
          <>
            <Link href={`/grades/report?student=${studentId}`} className={buttonVariants({ variant: "outline" })}>
              <FileText /> Progress report
            </Link>
            <Link href={`/portfolio?student=${studentId}`} className={buttonVariants({ variant: "outline" })}>
              <Award /> Portfolio
            </Link>
            <Link href="/settings/notifications" className={buttonVariants({ variant: "outline" })}>
              <Bell /> Notification settings
            </Link>
          </>
        }
      />

      <StatGrid className="mb-6">
        <Stat label="Average across classes" value={percent(overview.average, 1)} hint="Simple average of class grades" />
        <Stat label="Attendance rate" value={percent(attendance.rate, 1)} hint={`${attendance.total} recorded sessions`} tone={attendance.rate !== null && attendance.rate < 85 ? "warning" : "default"} />
        <Stat label="Missing work" value={work.missing.length} tone={work.missing.length ? "danger" : "default"} />
        <Stat label="Due in the next 3 weeks" value={work.upcoming.length} />
      </StatGrid>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="grid min-w-0 content-start gap-6">
          <Panel title="Classes and grades" bodyClassName="p-0">
            {overview.report.classes.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">{first} isn&apos;t enrolled in any classes yet.</p>
            ) : (
              <ul className="divide-y">
                {overview.report.classes.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                    <span className={`size-3 shrink-0 rounded-full ${coverClass(c.coverColor)}`} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <Link href={`/classes/${c.id}`} className="block truncate text-sm font-medium hover:underline">
                        {c.name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {c.teacher}
                        {c.attendance?.rate !== null && c.attendance?.rate !== undefined ? ` · attendance ${percent(c.attendance.rate, 0)}` : ""}
                        {c.missing ? ` · ${c.missing} missing` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums">{c.method === "ungraded" ? "Ungraded" : percent(c.percent, 1)}</p>
                      {c.descriptor && <p className="text-xs text-muted-foreground">{c.descriptor}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">Grades include only work teachers have returned. Open the progress report for category details.</p>
          </Panel>

          <Panel title="Missing work">
            {work.missing.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing missing. 🎉</p>
            ) : (
              <ul className="grid gap-2">
                {work.missing.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>
                      {w.title} <span className="text-muted-foreground">· {w.classroom.name}</span>
                    </span>
                    <Pill tone="danger">Was due {formatDate(w.dueAt)}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Upcoming work and assessments">
            {work.upcoming.length === 0 && work.exams.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing due in the next three weeks.</p>
            ) : (
              <ul className="grid gap-2.5">
                {work.exams.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>
                      {e.title} <span className="text-muted-foreground">· {e.classroom?.name}</span>
                    </span>
                    <Pill tone="info">Exam · {formatDateTime(e.startsAt)}</Pill>
                  </li>
                ))}
                {work.upcoming.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>
                      {w.title} <span className="text-muted-foreground">· {w.classroom.name}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">{dueLabel(w.dueAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Recent announcements">
            {announcements.length === 0 ? (
              <p className="text-sm text-muted-foreground">No recent announcements from {first}&apos;s teachers.</p>
            ) : (
              <ul className="grid gap-4">
                {announcements.map((a) => (
                  <li key={a.id}>
                    <p className="mb-1 text-xs text-muted-foreground">
                      {a.author.name} · {a.classroom.name} · {relativeTime(a.publishedAt)}
                    </p>
                    <RichText text={a.body.length > 400 ? `${a.body.slice(0, 400)}…` : a.body} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <aside className="grid content-start gap-6">
          <Panel title="Attendance">
            <StackedBar
              label="Attendance breakdown"
              segments={[
                { label: "Present", value: attendance.counts.PRESENT, className: "bg-success" },
                { label: "Late", value: attendance.counts.LATE, className: "bg-warning" },
                { label: "Absent", value: attendance.counts.ABSENT, className: "bg-destructive" },
                { label: "Excused", value: attendance.counts.EXCUSED, className: "bg-info" },
              ]}
            />
            {attendance.recent.length > 0 && (
              <>
                <p className="mt-4 mb-2 text-xs text-muted-foreground">Absences and late arrivals, last 60 days</p>
                <ul className="grid gap-1.5 text-sm">
                  {attendance.recent.map((r, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span className="truncate">
                        {formatDate(r.session.date)} · {r.session.classroom.name}
                      </span>
                      <Pill tone={r.status === "ABSENT" ? "danger" : "warning"}>{r.status === "ABSENT" ? "Absent" : "Late"}</Pill>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Panel>

          <Panel title="Teachers">
            {teachers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No teachers yet.</p>
            ) : (
              <ul className="grid gap-3">
                {teachers.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{t.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t.classes.join(", ")}</span>
                    </span>
                    {messagingAllowed ? (
                      <Link href={`/messages/new?to=${t.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                        <MessageSquare /> Message
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {!messagingAllowed && <p className="mt-3 text-xs text-muted-foreground">Messaging teachers is turned off by the school.</p>}
          </Panel>
        </aside>
      </div>
    </>
  );
}
