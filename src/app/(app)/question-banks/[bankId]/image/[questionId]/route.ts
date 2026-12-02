import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { getViewer } from "@/server/authz/viewer";
import { canUseBanks, getReadableBank } from "@/features/assessments/banks";
import { fileIdFromUrl, serveFile } from "@/features/assessments/server";
import { AppError } from "@/server/errors";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ bankId: string; questionId: string }> }) {
  const viewer = await getViewer();
  if (!viewer?.institution || !canUseBanks(viewer)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { bankId, questionId } = await params;
  try {
    await getReadableBank(viewer as typeof viewer & { institution: NonNullable<typeof viewer.institution> }, bankId);
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: "Not found." }, { status: 404 });
    throw e;
  }
  const question = await db.question.findFirst({ where: { id: questionId, bankId } });
  const fileId = fileIdFromUrl(question?.imageUrl);
  if (!question || !fileId) return question?.imageUrl ? NextResponse.redirect(question.imageUrl) : NextResponse.json({ error: "Not found." }, { status: 404 });
  return serveFile(fileId);
}
