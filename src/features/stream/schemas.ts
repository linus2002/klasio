import { z } from "zod";
import { zf } from "@/server/action";
import { attachmentsField } from "@/lib/attachments";

export const createPostSchema = z.object({
  classroomId: zf.id(),
  body: zf.text(1, 10000, "Post"),
  type: z.enum(["ANNOUNCEMENT", "DISCUSSION", "QUESTION"]).default("ANNOUNCEMENT"),
  isAnonymous: zf.checkbox(),
  scheduledAt: zf.optionalDate(),
  audienceIds: zf.ids(),
  attachments: attachmentsField,
});

export const editPostSchema = z.object({ postId: zf.id(), body: zf.text(1, 10000, "Post") });
export const postIdSchema = z.object({ postId: zf.id() });
export const pinSchema = z.object({ postId: zf.id(), pinned: z.boolean() });
export const lockSchema = z.object({ postId: zf.id(), locked: z.boolean() });

export const commentSchema = z.object({
  postId: zf.id(),
  body: zf.text(1, 4000, "Comment"),
  parentId: zf.optionalText(64),
});
export const editCommentSchema = z.object({ commentId: zf.id(), body: zf.text(1, 4000, "Comment") });
export const commentIdSchema = z.object({ commentId: zf.id() });
export const hideCommentSchema = z.object({ commentId: zf.id(), hidden: z.boolean() });

export const REACTIONS = ["👍", "❤️", "🎉", "💡", "❓"] as const;
export const reactSchema = z.object({ postId: zf.optionalText(64), commentId: zf.optionalText(64), emoji: z.enum(REACTIONS) });
