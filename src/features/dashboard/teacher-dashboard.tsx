import Link from "next/link";
import { BookOpen } from "lucide-react";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";
import { effectiveStatus } from "@/server/work-status";
import { HeroStat, HeroStatGrid } from "@/components/app/hero-stat";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { EmptyState } from "@/components/app/empty-state";
import { Pill } from "@/components/app/status-badge";
import { BarChart } from "@/components/app/charts";
import { CreateClassDialog } from "@/features/classrooms/components/class-dialogs";
import { academicOptions } from "@/features/classrooms/queries";
import { percent, pluralize, relativeTime } from "@/lib/format";
import { humanize } from "@/lib/format";
import { ClassChips, Schedule, greeting, todaysEvents } from "./shared";

const DAY = 86400_000;

export async function TeacherDashboard({ viewer }: { viewer: Viewer & { institution: NonNullable<Viewer["institution"]> } }) {
  const now = new Date();
  const classes = await db.classroom.findMany({
    where: {
      institutionId: viewer.institution.id,
      deletedAt: null,
      archivedAt: null,
      members: { some: { userId: viewer.user.id, status: "ACTIVE", role: { in: ["TEACHER", "CO_TEACHER", "TEACHING_ASSISTANT"] } } },
    },
    select: { id: true, name: true, coverColor: true, section: true, _count: { select: { members: { where: { role: "STUDENT", status: "ACTIVE" } } } } },
    orderBy: { name: "asc" },
  });
  if (classes.length === 0) {
    const options = viewer.can("classrooms.create") ? await academicOptions(viewer.institution.id) : null;
    return (
      <>
        <PageHeader title={greeting(viewer.user.name)} />
        <EmptyState
          icon={BookOpen}
          title="Create your first class"
          description="Classes hold your stream, classwork, grades and attendance."
          action={options ? <CreateClassDialog options={options} /> : undefined}
        />
      </>
    );
  }
  const ids = classes.map((c) => c.id);
  const [toReview, recent, pastDue, alerts, events, attendance, activity] = await Promise.all([
    db.submission.count({ where: { status: { in: ["SUBMITTED", "LATE"] }, classwork: { classroomId: { in: ids }, deletedAt: null } } }),
    db.submission.findMany({
      where: { status: { in: ["SUBMITTED", "LATE"] }, classwork: { classroomId: { in: ids }, deletedAt: null } },
      orderBy: { submittedAt: "desc" },
      take: 6,
      select: { id: true, submittedAt: true, isLate: true, student: { select: { name: true } }, classwork: { select: { id: true, title: true, classroomId: true, classroom: { select: { name: true } } } } },
    }),
    db.classwork.findMany({
      where: { classroomId: { in: ids }, deletedAt: null, status: "PUBLISHED", type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION"] }, dueAt: { lt: now, gte: new Date(now.getTime() - 30 * DAY) } },
      select: {
        id: true,
        title: true,
        type: true,
        dueAt: true,
        classroomId: true,
        assignToAll: true,
        assignees: { select: { userId: true } },
        classroom: { select: { name: true, members: { where: { role: "STUDENT", status: "ACTIVE" }, select: { userId: true } } } },
        submissions: { select: { studentId: true, status: true } },
      },
    }),
    db.interventionAlert.findMany({
      where: { classroomId: { in: ids }, status: "OPEN" },
      orderBy: { updatedAt: "desc" },
      take: 6,
      select: { id: true, signal: true, severity: true, classroomId: true, student: { select: { id: true, name: true } }, classroom: { select: { name: true } } },
    }),
    todaysEvents(viewer.user.id, viewer.institution.id, ids),
    db.attendanceRecord.groupBy({ by: ["status"], where: { session: { classroomId: { in: ids }, date: { gte: new Date(now.getTime() - 30 * DAY) } } }, _count: true }),
    db.activityEvent.findMany({ where: { classroomId: { in: ids }, createdAt: { gte: new Date(now.getTime() - 7 * DAY) } }, select: { createdAt: true } }),
  ]);

  const missingByWork = pastDue
    .map((w) => {
      const assigned = w.assignToAll ? w.classroom.members.map((m) => m.userId) : w.assignees.map((a) => a.userId);
      const missing = assigned.filter((sid) => effectiveStatus(w.submissions.find((s) => s.studentId === sid), w, now) === "MISSING").length;
      return { id: w.id, title: w.title, classroomId: w.classroomId, classroomName: w.classroom.name, missing };
    })
    .filter((w) => w.missing > 0)
    .sort((a, b) => b.missing - a.missing);
  const totalStudents = classes.reduce((s, c) => s + c._count.members, 0);
  const attTotal = attendance.reduce((s, a) => s + a._count, 0);
  const attPresent = attendance.filter((a) => a.status !== "ABSENT").reduce((s, a) => s + a._count, 0);
  const activityByDay = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now.getTime() - (6 - i) * DAY);
    const key = day.toISOString().slice(0, 10);
    return { label: day.toLocaleDateString("en", { weekday: "short" }), value: activity.filter((a) => a.createdAt.toISOString().slice(0, 10) === key).length };
  });

  return (
    <>
      <PageHeader title={greeting(viewer.user.name)} description={`${pluralize(classes.length, "class", "classes")} · ${pluralize(totalStudents, "student")}`} />
      <HeroStatGrid className="mb-6">
        <HeroStat tone="blue" art="review" label="To review" value={toReview} description={toReview ? "Turned-in work is waiting for your feedback" : "You're all caught up on grading"} href="/review" cta="Review now" />
        <HeroStat tone="yellow" art="missing" label="Missing work" value={missingByWork.reduce((s, w) => s + w.missing, 0)} description="Submissions not turned in over the last 30 days" />
        <HeroStat tone="sky" art="attendance" label="Attendance" value={percent(attTotal ? (attPresent / attTotal) * 100 : null)} description="Present or excused across your classes, 30 days" />
        <HeroStat tone="mint" art="alerts" label="Support alerts" value={alerts.length} description="Students who may need a check-in" />
      </HeroStatGrid>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-2">
          <Panel title="Recently turned in" action={<Link href="/review" className="text-sm text-primary hover:underline">Review all</Link>}>
            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">You&apos;re all caught up.</p>
            ) : (
              <ul className="divide-y">
                {recent.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <Link href={`/classes/${s.classwork.classroomId}/classwork/${s.classwork.id}?student=${s.id}`} className="block truncate text-sm font-medium hover:underline">
                        {s.student.name} — {s.classwork.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {s.classwork.classroom.name} · {relativeTime(s.submittedAt)}
                      </p>
                    </div>
                    {s.isLate && <Pill tone="warning">Late</Pill>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Missing work by assignment">
            {missingByWork.length === 0 ? (
              <p className="text-sm text-muted-foreground">No missing work in the last 30 days.</p>
            ) : (
              <ul className="divide-y">
                {missingByWork.slice(0, 6).map((w) => (
                  <li key={w.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <Link href={`/classes/${w.classroomId}/classwork/${w.id}`} className="block truncate text-sm font-medium hover:underline">
                        {w.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">{w.classroomName}</p>
                    </div>
                    <Pill tone="danger">{w.missing} missing</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Class activity, last 7 days">
            <BarChart data={activityByDay} label="Student activity events per day across your classes" height={140} />
          </Panel>
        </div>
        <div className="grid content-start gap-4">
          <Panel title="Today">
            <Schedule events={events} />
          </Panel>
          <Panel title="Students who may need support">
            {alerts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open alerts.</p>
            ) : (
              <ul className="grid gap-2.5">
                {alerts.map((a) => (
                  <li key={a.id} className="text-sm">
                    <Link href={`/classes/${a.classroomId}/insights`} className="font-medium hover:underline">
                      {a.student.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {humanize(a.signal)} · {a.classroom?.name}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted-foreground">Signals are prompts to check in — not labels or decisions.</p>
          </Panel>
          <Panel title="Your classes">
            <ClassChips classes={classes} />
          </Panel>
        </div>
      </div>
    </>
  );
}
