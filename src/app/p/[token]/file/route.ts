import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { readStoredFile } from "@/server/storage";
import { rateLimit } from "@/server/rate-limit";

export const runtime = "nodejs";

/**
 * Serves the file attached to a portfolio item shared by link. The share token
 * is the only credential, so only that item's own file is reachable — never
 * submission files or anything else in the student's account.
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!(await rateLimit(`share-file:${ip}`, 120, 600)).ok) return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  if (!/^[\w-]{10,64}$/.test(token)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const item = await db.portfolioItem.findFirst({
    where: { shareToken: token, visibility: "LINK", student: { deletedAt: null }, institution: { deletedAt: null } },
    include: { file: true },
  });
  if (!item?.file || item.file.deletedAt) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const data = await readStoredFile(item.file.storageKey);
  const inline = /^(image\/(png|jpeg|gif|webp)|application\/pdf)/.test(item.file.mimeType);
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": item.file.mimeType,
      "Content-Length": String(data.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(item.file.originalName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
