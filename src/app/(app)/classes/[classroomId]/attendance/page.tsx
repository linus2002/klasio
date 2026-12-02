import Link from "next/link";
import type { Metadata } from "next";
import { CalendarCheck, Download, QrCode } from "lucide-react";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { Panel } from "@/components/app/stat";
import { Pill } from "@/components/app/status-badge";
import { LiveRefresh } from "@/components/app/live-refresh";
import { attendanceAnalytics } from "@/features/attendance/server";
import { ClassAttendanceAnalytics, StudentAttendance } from "@/features/attendance/components/analytics";
import { NewSessionButton } from "@/features/attendance/components/new-session";
import { formatDate, formatTime } from "@/lib/format";

export const metadata: Metadata = { title: "Attendance" };

export default async function AttendancePage({ params, searchParams }: { params: Promise<{ classroomId: string }>; searchParams: Promise<{ student?: string }> }) {
  const { classroomId } = await params;
  const { student } = await searchParams;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);

  if (!access.can.staff) {
    const allowed = access.isGuardian ? access.guardianOf : [viewer.user.id];
    const target = student && allowed.includes(student) ? student : allowed[0]!;
    const [a, children, open] = await Promise.all([
      attendanceAnalytics(classroomId, { studentIds: [target] }),
      access.isGuardian ? db.user.findMany({ where: { id: { in: allowed } }, select: { id: true, name: true } }) : [],
      access.isStudent ? db.attendanceSession.findFirst({ where: { classroomId, isOpen: true }, select: { id: true } }) : null,
    ]);
    return (
      <div className="grid gap-4">
        <LiveRefresh types={["attendance"]} classroomId={classroomId} />
        {open && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary-soft/50 p-4">
            <p className="text-sm font-medium">Your teacher has opened check-in for today&apos;s class.</p>
            <Link href={`/attendance/check-in?s=${open.id}`} className={buttonVariants()}>
              <QrCode /> Check in
            </Link>
          </div>
        )}
        {children.length > 1 && (
          <nav aria-label="Choose child" className="flex flex-wrap gap-2">
            {children.map((c) => (
              <Link key={c.id} href={`?student=${c.id}`} className={buttonVariants({ variant: c.id === target ? "default" : "outline", size: "sm" })}>
                {c.name}
              </Link>
            ))}
          </nav>
        )}
        <StudentAttendance a={a} name={access.isGuardian ? a.students[0]?.name : undefined} />
      </div>
    );
  }

  // Staff drill-down into one student
  if (student) {
    const a = await attendanceAnalytics(classroomId, { studentIds: [student] });
    if (!a.students[0]) return <EmptyState icon={CalendarCheck} title="Student not found in this class" />;
    return (
      <div className="grid gap-4">
        <Link href={`/classes/${classroomId}/attendance`} className="text-sm text-muted-foreground hover:text-foreground">
          ← All attendance
        </Link>
        <StudentAttendance a={a} name={a.students[0].name} />
      </div>
    );
  }

  const a = await attendanceAnalytics(classroomId);
  const sessions = [...a.sessions].reverse();
  const studentCount = a.students.length;
  return (
    <div className="grid gap-5">
      <LiveRefresh types={["attendance"]} classroomId={classroomId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Attendance</h2>
          <p className="text-sm text-muted-foreground">Take attendance yourself or open self check-in with a rotating code.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/export/attendance/${classroomId}`} className={buttonVariants({ variant: "outline" })}>
            <Download /> Export CSV (opens in Excel)
          </a>
          {access.can.takeAttendance && <NewSessionButton classroomId={classroomId} />}
        </div>
      </div>
      {sessions.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="No attendance taken yet" description="Create a session to take attendance for a class meeting." action={access.can.takeAttendance ? <NewSessionButton classroomId={classroomId} /> : undefined} />
      ) : (
        <>
          <Panel title="Sessions" bodyClassName="p-0">
            <ul className="max-h-96 divide-y overflow-y-auto">
              {sessions.map((s) => (
                <li key={s.id}>
                  <Link href={`/classes/${classroomId}/attendance/${s.id}`} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm hover:bg-accent/50">
                    <span className="w-44 shrink-0">
                      {formatDate(s.date, { weekday: "short", month: "short", day: "numeric" })} <span className="text-muted-foreground">{formatTime(s.date)}</span>
                    </span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{s.title ?? "Class session"}</span>
                    {s.isOpen && <Pill tone="info">Check-in open</Pill>}
                    {s.marked < studentCount && <Pill tone="warning">{studentCount - s.marked} not marked</Pill>}
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {s.counts.present} present · {s.counts.late} late · {s.counts.absent} absent{s.counts.excused ? ` · ${s.counts.excused} excused` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
          <ClassAttendanceAnalytics a={a} classroomId={classroomId} />
        </>
      )}
    </div>
  );
}
