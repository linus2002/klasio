import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { readPolicy } from "@/config/policies";
import { Panel } from "@/components/app/stat";
import { LiveRefresh } from "@/components/app/live-refresh";
import { Register } from "@/features/attendance/components/register";
import { CheckInPanel } from "@/features/attendance/components/check-in-panel";
import { DeleteSessionButton } from "@/features/attendance/components/delete-session";
import { currentCode } from "@/features/attendance/server";
import { formatDate, formatTime } from "@/lib/format";

export const metadata: Metadata = { title: "Attendance session" };

export default async function AttendanceSessionPage({ params }: { params: Promise<{ classroomId: string; sessionId: string }> }) {
  const { classroomId, sessionId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  if (!access.can.staff) notFound();
  const session = await db.attendanceSession.findFirst({
    where: { id: sessionId, classroomId },
    include: {
      records: { include: { corrections: { orderBy: { createdAt: "desc" } } } },
      createdBy: { select: { name: true } },
    },
  });
  if (!session) notFound();
  const [members, institution] = await Promise.all([
    db.classroomMember.findMany({ where: { classroomId, role: "STUDENT", status: "ACTIVE" }, select: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } }),
    db.institution.findUniqueOrThrow({ where: { id: access.classroom.institutionId }, select: { settings: true } }),
  ]);
  const policy = readPolicy(institution.settings);
  const students = members.map((m) => m.user);
  const saved = Object.fromEntries(
    session.records.map((r) => [r.studentId, { status: r.status, note: r.note, method: r.method, checkedInAt: r.checkedInAt, locationVerified: r.locationVerified }]),
  );
  const corrections = session.records.flatMap((r) => r.corrections.map((c) => ({ ...c, student: students.find((s) => s.id === r.studentId)?.name ?? "Former student" })));
  const actorIds = Array.from(new Set(corrections.map((c) => c.actorId)));
  const actors = actorIds.length ? await db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } }) : [];
  const canEdit = access.can.takeAttendance;
  const unmarked = students.filter((s) => !saved[s.id]).length;

  return (
    <div className="grid gap-5">
      <LiveRefresh types={["attendance"]} classroomId={classroomId} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/classes/${classroomId}/attendance`} className="text-sm text-muted-foreground hover:text-foreground">
            ← All sessions
          </Link>
          <h2 className="mt-1 text-lg font-semibold">
            {formatDate(session.date, { weekday: "long", month: "long", day: "numeric" })} · {formatTime(session.date)}
          </h2>
          <p className="text-sm text-muted-foreground">
            {session.title ?? "Class session"} · created by {session.createdBy.name}
          </p>
        </div>
        {(access.isTeacher || access.isOverseer) && canEdit && <DeleteSessionButton sessionId={session.id} />}
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <section aria-label="Register" className="min-w-0">
          {students.length === 0 ? (
            <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No students in this class yet.</p>
          ) : (
            <Register sessionId={session.id} students={students} saved={saved} readOnly={!canEdit} />
          )}
        </section>
        <aside className="grid content-start gap-4">
          {canEdit && (
            <Panel title="Self check-in">
              <CheckInPanel
                sessionId={session.id}
                isOpen={session.isOpen}
                code={currentCode(session.code)}
                expiresAt={session.codeExpiresAt?.toISOString() ?? null}
                lateAfter={session.lateAfter?.toISOString() ?? null}
                requireLocation={session.requireLocation}
                locationAllowed={policy.attendanceLocation}
                unmarked={unmarked}
              />
            </Panel>
          )}
          {corrections.length > 0 && (
            <Panel title="Corrections">
              <ul className="grid gap-3 text-sm">
                {corrections.map((c) => (
                  <li key={c.id}>
                    <p>
                      <span className="font-medium">{c.student}</span>: {c.fromStatus.toLowerCase()} → {c.toStatus.toLowerCase()}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {c.reason} · {actors.find((a) => a.id === c.actorId)?.name ?? "Staff"} · {formatDate(c.createdAt, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}
