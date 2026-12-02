import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { getViewer } from "@/server/authz/viewer";
import { canManageResource, canViewResource } from "@/features/resources/server";

export const runtime = "nodejs";

/**
 * Download the current version of a resource. Records the download for usage
 * analytics and enforces the resource's download setting before handing off
 * to the permission-checked file endpoint.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer?.institution) return NextResponse.redirect(new URL("/login", req.url));
  const { id } = await params;
  const r = await db.resource.findUnique({ where: { id } });
  if (!r || !(await canViewResource(viewer, r))) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!r.allowDownload && !(await canManageResource(viewer, r))) return NextResponse.json({ error: "Downloads are turned off for this resource." }, { status: 403 });
  const version = await db.resourceVersion.findFirst({ where: { resourceId: id }, orderBy: { version: "desc" } });
  if (!version?.fileId) return NextResponse.json({ error: "This resource has no file to download." }, { status: 404 });
  await db.resourceAccess.create({ data: { userId: viewer.user.id, resourceId: id, action: "download" } });
  return NextResponse.redirect(new URL(`/api/files/${version.fileId}?download=1`, req.url));
}
