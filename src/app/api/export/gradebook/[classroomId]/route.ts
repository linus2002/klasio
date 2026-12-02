import { NextResponse } from "next/server";
import { getViewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";
import { audit } from "@/server/audit";
import { csv, loadGradebook } from "@/features/gradebook/server";

export const runtime = "nodejs";

/** Gradebook CSV for classroom staff. Opens directly in Excel (UTF-8 with BOM). */
export async function GET(_req: Request, { params }: { params: Promise<{ classroomId: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { classroomId } = await params;
  const access = await getClassroomAccess(viewer, classroomId);
  if (!access || !access.can.staff) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const gb = await loadGradebook(classroomId, { staff: true });
  const header = ["Student", "Email", "Student ID", ...gb.columns.map((c) => `${c.title} (/${c.maxPoints})`), "Missing", "Overall %", "Descriptor"];
  const rows = gb.rows.map((r) => [
    r.student.name,
    r.student.email,
    r.student.externalId ?? "",
    ...gb.columns.map((c) => {
      const cell = r.cells[c.id]!;
      if (!cell.assigned) return "n/a";
      if (cell.returned && cell.draftGrade !== null && cell.draftGrade !== cell.grade) return `${cell.grade} (draft ${cell.draftGrade})`;
      if (cell.returned) return cell.grade;
      if (cell.draftGrade !== null) return `${cell.draftGrade} (draft)`;
      return cell.status === "MISSING" ? "missing" : "";
    }),
    r.missing.length,
    r.result.percent ?? "",
    r.descriptor ?? "",
  ]);
  await audit({ actorId: viewer.user.id, institutionId: gb.classroom.institutionId, action: "gradebook.export", entityType: "Classroom", entityId: classroomId });
  const name = `${gb.classroom.name.replace(/[^\w-]+/g, "-")}-grades-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse(csv([header, ...rows]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
