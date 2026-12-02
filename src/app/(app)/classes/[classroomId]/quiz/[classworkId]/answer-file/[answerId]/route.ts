import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { getViewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";
import { serveFile } from "@/features/assessments/server";

export const runtime = "nodejs";

/** Files uploaded as quiz answers: readable by the student, their guardians, and classroom staff. */
export async function GET(req: Request, { params }: { params: Promise<{ classroomId: string; classworkId: string; answerId: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { classroomId, classworkId, answerId } = await params;
  const answer = await db.quizAnswer.findUnique({ where: { id: answerId }, include: { attempt: { include: { quiz: { include: { classwork: true } } } } } });
  if (!answer || answer.attempt.quiz.classworkId !== classworkId || answer.attempt.quiz.classwork.classroomId !== classroomId) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const studentId = answer.attempt.studentId;
  if (studentId !== viewer.user.id) {
    const access = await getClassroomAccess(viewer, classroomId);
    if (!access || !(access.can.grade || access.guardianOf.includes(studentId))) return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const response = (answer.response ?? {}) as { fileId?: string };
  if (!response.fileId) return NextResponse.json({ error: "No file." }, { status: 404 });
  // The file must belong to the student who answered (prevents pointing at someone else's file).
  const owned = await db.storedFile.count({ where: { id: response.fileId, ownerId: studentId } });
  if (!owned) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return serveFile(response.fileId, { download: new URL(req.url).searchParams.get("download") === "1" });
}
