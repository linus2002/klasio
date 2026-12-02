import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { getViewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";
import { audit } from "@/server/audit";
import { csv } from "@/features/gradebook/server";
import { attendanceAnalytics } from "@/features/attendance/server";

export const runtime = "nodejs";

const SHORT = { PRESENT: "P", ABSENT: "A", LATE: "L", EXCUSED: "E" } as const;

/** Attendance register export (students × sessions) for classroom staff. */
export async function GET(_req: Request, { params }: { params: Promise<{ classroomId: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { classroomId } = await params;
  const access = await getClassroomAccess(viewer, classroomId);
  if (!access || !access.can.staff) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const a = await attendanceAnalytics(classroomId);
  const records = await db.attendanceRecord.findMany({ where: { session: { classroomId } }, select: { sessionId: true, studentId: true, status: true } });
  const map = new Map(records.map((r) => [`${r.studentId}:${r.sessionId}`, r.status]));
  const header = ["Student", ...a.sessions.map((s) => `${s.date.toISOString().slice(0, 10)}${s.title ? ` ${s.title}` : ""}`), "Present", "Late", "Absent", "Excused", "Rate %"];
  const rows = a.students.map((st) => [
    st.name,
    ...a.sessions.map((s) => {
      const status = map.get(`${st.id}:${s.id}`);
      return status ? SHORT[status] : "";
    }),
    st.counts.present,
    st.counts.late,
    st.counts.absent,
    st.counts.excused,
    st.rate ?? "",
  ]);
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "attendance.export", entityType: "Classroom", entityId: classroomId });
  const name = `${access.classroom.name.replace(/[^\w-]+/g, "-")}-attendance-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse(csv([header, ...rows, [], ["Key: P present, L late, A absent, E excused"]]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
