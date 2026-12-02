import { NextResponse } from "next/server";
import { getViewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";
import { loadQuizClasswork } from "@/features/assessments/server";
import { getResultsData } from "@/features/assessments/queries";
import { percentScore } from "@/features/assessments/grading";

export const runtime = "nodejs";

function csvCell(v: unknown) {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function GET(_req: Request, { params }: { params: Promise<{ classroomId: string; classworkId: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { classroomId, classworkId } = await params;
  const access = await getClassroomAccess(viewer, classroomId);
  if (!access?.can.grade) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const loaded = await loadQuizClasswork(classroomId, classworkId);
  if (!loaded) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { classwork, quiz } = loaded;
  const data = await getResultsData(quiz, classroomId, classwork.assignToAll, classwork.assignees.map((a) => a.userId));

  const lines = [["Student", "Attempt", "Status", "Score", "Max score", "Percent", "Started", "Submitted", "Auto-submitted", "Version", "Integrity events", "Counting score", "Released"].map(csvCell).join(",")];
  for (const r of data.rows) {
    if (r.attempts.length === 0) {
      lines.push([r.student.name, "", "Not started", "", "", "", "", "", "", "", 0, "", ""].map(csvCell).join(","));
      continue;
    }
    for (const a of r.attempts) {
      lines.push(
        [
          r.student.name,
          a.attemptNumber,
          a.status === "IN_PROGRESS" ? "In progress" : a.status === "SUBMITTED" ? "Needs grading" : "Graded",
          a.score,
          a.maxScore,
          percentScore(a.score, a.maxScore),
          a.startedAt.toISOString(),
          a.submittedAt?.toISOString() ?? "",
          a.autoSubmitted ? "yes" : "no",
          a.version ?? "",
          a.integrity.length,
          r.countingScore,
          r.released ? "yes" : "no",
        ]
          .map(csvCell)
          .join(","),
      );
    }
  }
  const filename = `${classwork.title.replace(/[^\w\- ]+/g, "").trim() || "quiz"} results.csv`;
  return new NextResponse("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
