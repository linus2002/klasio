import { z } from "zod";
import { zf } from "@/server/action";
import { attachmentsField } from "@/lib/attachments";

export const startConversationSchema = z.object({
  recipientIds: zf.ids(),
  classroomId: zf.optionalText(64),
  title: zf.optionalText(120),
  body: zf.text(1, 5000, "Message"),
  attachments: attachmentsField,
});

export const sendMessageSchema = z.object({
  conversationId: zf.id(),
  body: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().max(5000, "Message is too long.")),
  attachments: attachmentsField,
});

export const editMessageSchema = z.object({ messageId: zf.id(), body: zf.text(1, 5000, "Message") });
export const messageIdSchema = z.object({ messageId: zf.id() });
export const conversationIdSchema = z.object({ conversationId: zf.id() });
export const recipientQuerySchema = z.object({ q: z.string().max(100).default("") });
