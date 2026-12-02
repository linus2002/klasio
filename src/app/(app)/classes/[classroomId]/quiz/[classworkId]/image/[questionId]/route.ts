import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { getViewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";
import { fileIdFromUrl, serveFile } from "@/features/assessments/server";

export const runtime = "nodejs";

/** Question images for quizzes: visible to classroom staff, and to students once the quiz is published. */
export async function GET(_req: Request, { params }: { params: Promise<{ classroomId: string; classworkId: string; questionId: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { classroomId, classworkId, questionId } = await params;
  const access = await getClassroomAccess(viewer, classroomId);
  if (!access) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const question = await db.question.findFirst({ where: { id: questionId, quiz: { classworkId, classwork: { classroomId, deletedAt: null } } }, include: { quiz: { include: { classwork: true } } } });
  if (!question || !question.quiz) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!access.can.staff && question.quiz.classwork.status !== "PUBLISHED") return NextResponse.json({ error: "Not found." }, { status: 404 });
  const fileId = fileIdFromUrl(question.imageUrl);
  if (!fileId) return question.imageUrl ? NextResponse.redirect(question.imageUrl) : NextResponse.json({ error: "Not found." }, { status: 404 });
  return serveFile(fileId);
}
