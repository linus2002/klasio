import { NextResponse } from "next/server";
import { getViewer } from "@/server/authz/viewer";
import { audit } from "@/server/audit";
import { classReport, enrollmentStats } from "@/features/admin/queries";
import { toCsv } from "@/features/admin/server";

export const runtime = "nodejs";

const r1 = (n: number | null) => (n === null ? "" : n.toFixed(1));

/** CSV export of the institutional report (opens in Excel, Sheets, Numbers). */
export async function GET(req: Request) {
  const viewer = await getViewer();
  if (!viewer?.institution) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!viewer.can("reports.view") && !viewer.isSystemAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const kind = new URL(req.url).searchParams.get("kind") === "enrollment" ? "enrollment" : "classes";
  let csv: string;
  if (kind === "enrollment") {
    const e = await enrollmentStats(viewer.institution.id);
    csv = toCsv([
      ["Group", "Name", "Count", "Capacity"],
      ...Object.entries(e.byStatus).map(([s, n]) => ["Status", s, n, ""]),
      ...e.byProgram.map((p) => ["Program", p.name, p.count, ""]),
      ...e.bySection.map((s) => ["Section", s.name, s.count, s.capacity ?? ""]),
    ]);
  } else {
    const rows = await classReport(viewer.institution.id);
    csv = toCsv([
      ["Class", "Section", "Subject", "Teacher", "Students", "Attendance rate (30d) %", "Average returned grade %", "Graded items", "Work turned in (30d) %", "Activity events (30d)"],
      ...rows.map((r) => [r.name, r.section, r.subject, r.teacher, r.students, r1(r.attendanceRate), r1(r.averageGrade), r.gradedCount, r1(r.completionRate), r.engagement]),
    ]);
  }
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "report.export", entityType: "Institution", entityId: viewer.institution.id, metadata: { kind } });
  return new NextResponse("﻿" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-report-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
