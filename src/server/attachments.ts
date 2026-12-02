import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { AppError } from "./errors";
import { isVideoUrl, type AttachmentInput } from "@/lib/attachments";

/**
 * Build Attachment create rows, verifying that referenced files were uploaded
 * by the acting user (prevents attaching someone else's file by id).
 */
export async function buildAttachments(ownerId: string, items: AttachmentInput[]): Promise<Prisma.AttachmentCreateWithoutPostInput[]> {
  const fileIds = items.flatMap((i) => (i.kind === "FILE" ? [i.fileId] : []));
  if (fileIds.length) {
    const owned = await db.storedFile.count({ where: { id: { in: fileIds }, ownerId, deletedAt: null } });
    if (owned !== new Set(fileIds).size) throw new AppError("One of the attached files could not be found. Please upload it again.");
  }
  return items.map((i) =>
    i.kind === "FILE"
      ? { kind: "FILE" as const, title: i.title, file: { connect: { id: i.fileId } } }
      : { kind: isVideoUrl(i.url) ? ("VIDEO" as const) : ("LINK" as const), title: i.title?.trim() || hostLabel(i.url), url: i.url },
  );
}

function hostLabel(url: string) {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "") + (u.pathname.length > 1 ? u.pathname : "");
  } catch {
    return url;
  }
}

export const attachmentSelect = {
  id: true,
  kind: true,
  title: true,
  url: true,
  file: { select: { id: true, originalName: true, mimeType: true, size: true } },
} satisfies Prisma.AttachmentSelect;
