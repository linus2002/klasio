import { NextResponse } from "next/server";
import { getViewer } from "@/server/authz/viewer";
import { storeUpload } from "@/server/storage";
import { AppError } from "@/server/errors";
import { enforceRateLimit } from "@/server/rate-limit";
import { env } from "@/server/env";

export const runtime = "nodejs";

/**
 * Upload a single file (multipart field "file"). Returns the StoredFile id,
 * which callers then attach to a post, submission, message or resource via
 * their own server action — that action performs the domain authorization.
 * Unattached files are only readable by their owner.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(req.url).host) {
    return NextResponse.json({ error: "Cross-origin upload rejected." }, { status: 403 });
  }
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    await enforceRateLimit(`upload:${viewer.user.id}`, 60, 600);
    const length = Number(req.headers.get("content-length") ?? 0);
    if (length > (env.MAX_UPLOAD_MB + 1) * 1024 * 1024) throw new AppError(`Files can be at most ${env.MAX_UPLOAD_MB} MB.`);
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("No file received.");
    const stored = await storeUpload({
      ownerId: viewer.user.id,
      institutionId: viewer.institution?.id ?? null,
      name: file.name,
      mimeType: file.type || "application/octet-stream",
      data: Buffer.from(await file.arrayBuffer()),
    });
    return NextResponse.json({ id: stored.id, name: stored.originalName, size: stored.size, mimeType: stored.mimeType });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.code === "RATE_LIMITED" ? 429 : 400 });
    console.error("[upload]", e);
    return NextResponse.json({ error: "Upload failed. Please try again." }, { status: 500 });
  }
}
