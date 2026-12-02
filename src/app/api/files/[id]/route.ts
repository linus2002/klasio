import { NextResponse } from "next/server";
import { getViewer } from "@/server/authz/viewer";
import { canReadFile } from "@/server/authz/files";
import { readStoredFile } from "@/server/storage";

export const runtime = "nodejs";

/** Serve a stored file after a server-side permission check. `?download=1` forces a download. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await params;
  const file = await canReadFile(viewer, id);
  if (!file) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const data = await readStoredFile(file.storageKey);
  // Library resources with downloads turned off are only served inline (preview) to
  // people other than the owner and approvers.
  const viewOnly =
    file.ownerId !== viewer.user.id &&
    file.attachments.length === 0 &&
    file.resourceVersions.length > 0 &&
    file.resourceVersions.every((v) => !v.resource.allowDownload) &&
    !(viewer.can("resources.approve") || file.resourceVersions.some((v) => v.resource.ownerId === viewer.user.id));
  const download = new URL(req.url).searchParams.get("download") === "1" && !viewOnly;
  // Only images, PDFs, audio and video render inline; everything else downloads.
  const inlineSafe = /^(image\/(png|jpeg|gif|webp)|application\/pdf|audio\/|video\/)/.test(file.mimeType);
  if (viewOnly && !inlineSafe) return NextResponse.json({ error: "Downloads are turned off for this resource." }, { status: 403 });
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(data.length),
      "Content-Disposition": `${download || !inlineSafe ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
