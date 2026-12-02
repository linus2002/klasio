import { z } from "zod";

/** Attachment payload sent from forms as a JSON string in the "attachments" field. */
export const attachmentInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("FILE"), fileId: z.string().min(1).max(64), title: z.string().min(1).max(200) }),
  z.object({
    kind: z.enum(["LINK", "VIDEO"]),
    url: z.url("Enter a valid link.").refine((u) => /^https?:\/\//i.test(u), "Links must start with http:// or https://"),
    title: z.string().max(200).optional(),
  }),
]);
export type AttachmentInput = z.infer<typeof attachmentInput>;

export const attachmentsField = z.preprocess((v) => {
  if (typeof v !== "string" || v.trim() === "") return [];
  try {
    return JSON.parse(v);
  } catch {
    return [];
  }
}, z.array(attachmentInput).max(20, "Up to 20 attachments."));

export type AttachmentView = {
  id: string;
  kind: "FILE" | "LINK" | "VIDEO";
  title: string;
  url: string | null;
  file: { id: string; originalName: string; mimeType: string; size: number } | null;
};

export function youtubeId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1]! : null;
}

export function isVideoUrl(url: string) {
  return Boolean(youtubeId(url)) || /vimeo\.com\/\d+/.test(url) || /\.(mp4|webm)(\?|$)/i.test(url);
}
