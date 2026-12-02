"use server";

import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionInstitutionViewer, actionViewer } from "@/server/authz/viewer";
import { requireClassroomAbility } from "@/server/authz/classroom";
import { buildAttachments } from "@/server/attachments";
import { notify } from "@/server/notifications";
import { channels, publish } from "@/server/realtime";
import { enforceRateLimit } from "@/server/rate-limit";
import { assertMinorProtection, messageableUserIds, requireParticipant, searchRecipients } from "./server";
import {
  conversationIdSchema,
  editMessageSchema,
  messageIdSchema,
  recipientQuerySchema,
  sendMessageSchema,
  startConversationSchema,
} from "./schemas";

async function deliver(conversationId: string, senderId: string, senderName: string, body: string, institutionId: string, messageId: string, title: string | null) {
  const participants = await db.conversationParticipant.findMany({ where: { conversationId, leftAt: null }, select: { userId: true } });
  const others = participants.map((p) => p.userId).filter((id) => id !== senderId);
  await Promise.all(participants.map((p) => publish(channels.user(p.userId), { type: "message", conversationId, messageId })));
  await notify({
    userIds: others,
    institutionId,
    category: "MESSAGE",
    title: title ? `${senderName} in ${title}` : `New message from ${senderName}`,
    body: body.slice(0, 160) || "Sent an attachment",
    link: `/messages/${conversationId}`,
    // One unread notification per conversation, refreshed instead of duplicated.
    groupKey: `conversation:${conversationId}`,
  });
}

export const startConversationAction = defineAction(startConversationSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  await enforceRateLimit(`msg:start:${viewer.user.id}`, 30, 600);
  let recipients = Array.from(new Set(input.recipientIds)).filter((id) => id !== viewer.user.id);
  let classroomId: string | null = null;
  let title = input.title ?? null;

  if (input.classroomId) {
    // "Message students" from a class: staff only, sends to every active student.
    const access = await requireClassroomAbility(viewer, input.classroomId, "staff");
    if (access.classroom.institutionId !== viewer.institution.id) throw forbidden();
    const students = await db.classroomMember.findMany({ where: { classroomId: input.classroomId, role: "STUDENT", status: "ACTIVE" }, select: { userId: true } });
    if (!recipients.length) recipients = students.map((s) => s.userId);
    classroomId = input.classroomId;
    title = title ?? `${access.classroom.name} — students`;
  }
  if (!recipients.length) throw new AppError("Choose at least one recipient.", "BAD_REQUEST", { recipientIds: ["Choose at least one recipient."] });
  if (recipients.length > 200) throw new AppError("Group conversations can have up to 200 people.");

  const allowed = await messageableUserIds(viewer);
  const members = await db.institutionMembership.findMany({
    where: { institutionId: viewer.institution.id, userId: { in: recipients }, status: "ACTIVE", user: { deletedAt: null } },
    select: { userId: true },
  });
  const memberIds = new Set(members.map((m) => m.userId));
  const blocked = recipients.filter((id) => !memberIds.has(id) || (allowed !== "all" && !allowed.has(id)));
  if (blocked.length) throw forbidden("You can't message one or more of the selected people.");
  await assertMinorProtection(viewer.institution.id, [viewer.user.id, ...recipients], viewer.policy.minorProtections);

  const attachments = await buildAttachments(viewer.user.id, input.attachments);
  const isDirect = recipients.length === 1 && !classroomId;

  // Reuse an existing direct conversation between the same two people.
  let conversationId: string | null = null;
  if (isDirect) {
    const existing = await db.conversation.findFirst({
      where: {
        institutionId: viewer.institution.id,
        type: "DIRECT",
        AND: [
          { participants: { some: { userId: viewer.user.id } } },
          { participants: { some: { userId: recipients[0] } } },
        ],
      },
      select: { id: true },
    });
    if (existing) {
      conversationId = existing.id;
      await db.conversationParticipant.updateMany({ where: { conversationId, userId: { in: [viewer.user.id, recipients[0]!] } }, data: { leftAt: null } });
    }
  }
  if (!conversationId) {
    const conv = await db.conversation.create({
      data: {
        institutionId: viewer.institution.id,
        classroomId,
        type: isDirect ? "DIRECT" : "GROUP",
        title: isDirect ? null : title,
        createdById: viewer.user.id,
        participants: { create: [{ userId: viewer.user.id, lastReadAt: new Date() }, ...recipients.map((userId) => ({ userId }))] },
      },
    });
    conversationId = conv.id;
  }
  const message = await db.message.create({
    data: { conversationId, senderId: viewer.user.id, body: input.body, attachments: { create: attachments } },
  });
  await db.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: message.createdAt } });
  await db.conversationParticipant.updateMany({ where: { conversationId, userId: viewer.user.id }, data: { lastReadAt: message.createdAt } });
  await deliver(conversationId, viewer.user.id, viewer.user.name, input.body, viewer.institution.id, message.id, isDirect ? null : title);
  redirect(`/messages/${conversationId}`);
});

export const sendMessageAction = defineAction(sendMessageSchema, async (input) => {
  const viewer = await actionViewer();
  await enforceRateLimit(`msg:${viewer.user.id}`, 60, 60);
  const { conversation } = await requireParticipant(viewer, input.conversationId);
  if (!input.body && input.attachments.length === 0) throw new AppError("Write a message or attach a file.");
  // A direct conversation stays usable only while messaging is still permitted (e.g. policy changes, class ended).
  if (conversation.type === "DIRECT") {
    const other = conversation.participants.find((p) => p.userId !== viewer.user.id);
    const allowed = await messageableUserIds(viewer);
    const replyingToStaffInitiated = other && conversation.createdById === other.userId;
    if (other && allowed !== "all" && !allowed.has(other.userId) && !replyingToStaffInitiated) throw forbidden("You can no longer message this person.");
  }
  const message = await db.message.create({
    data: { conversationId: conversation.id, senderId: viewer.user.id, body: input.body, attachments: { create: await buildAttachments(viewer.user.id, input.attachments) } },
  });
  await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: message.createdAt } });
  await db.conversationParticipant.updateMany({ where: { conversationId: conversation.id, userId: viewer.user.id }, data: { lastReadAt: message.createdAt } });
  await deliver(conversation.id, viewer.user.id, viewer.user.name, input.body, conversation.institutionId, message.id, conversation.title);
  return ok(message.id);
});

async function ownMessage(viewerId: string, messageId: string) {
  const m = await db.message.findUnique({ where: { id: messageId }, include: { conversation: { include: { participants: { select: { userId: true } } } } } });
  if (!m || m.deletedAt) throw notFound("Message not found.");
  if (m.senderId !== viewerId) throw forbidden("You can only change your own messages.");
  return m;
}

export const editMessageAction = defineAction(editMessageSchema, async ({ messageId, body }) => {
  const viewer = await actionViewer();
  const m = await ownMessage(viewer.user.id, messageId);
  await db.message.update({ where: { id: messageId }, data: { body, editedAt: new Date() } });
  await Promise.all(m.conversation.participants.map((p) => publish(channels.user(p.userId), { type: "message", conversationId: m.conversationId, messageId })));
  return ok(null, "Message edited.");
});

export const deleteMessageAction = defineAction(messageIdSchema, async ({ messageId }) => {
  const viewer = await actionViewer();
  const m = await ownMessage(viewer.user.id, messageId);
  await db.message.update({ where: { id: messageId }, data: { deletedAt: new Date() } });
  await Promise.all(m.conversation.participants.map((p) => publish(channels.user(p.userId), { type: "message", conversationId: m.conversationId, messageId })));
  return ok(null, "Message deleted.");
});

export const markConversationReadAction = defineAction(conversationIdSchema, async ({ conversationId }) => {
  const viewer = await actionViewer();
  const { conversation } = await requireParticipant(viewer, conversationId);
  await db.conversationParticipant.updateMany({ where: { conversationId, userId: viewer.user.id }, data: { lastReadAt: new Date() } });
  await db.notification.updateMany({ where: { userId: viewer.user.id, groupKey: `conversation:${conversationId}`, readAt: null }, data: { readAt: new Date() } });
  const unread = await db.notification.count({ where: { userId: viewer.user.id, readAt: null } });
  await publish(channels.user(viewer.user.id), { type: "notification", unread });
  await Promise.all(conversation.participants.filter((p) => p.userId !== viewer.user.id).map((p) => publish(channels.user(p.userId), { type: "message_read", conversationId })));
  return ok(null);
});

export const leaveConversationAction = defineAction(conversationIdSchema, async ({ conversationId }) => {
  const viewer = await actionViewer();
  const { conversation } = await requireParticipant(viewer, conversationId);
  if (conversation.type !== "GROUP") throw new AppError("You can only leave group conversations.");
  await db.conversationParticipant.updateMany({ where: { conversationId, userId: viewer.user.id }, data: { leftAt: new Date() } });
  redirect("/messages");
});

export const searchRecipientsAction = defineAction(recipientQuerySchema, async ({ q }) => {
  const viewer = await actionViewer();
  return ok(await searchRecipients(viewer, q.trim(), 15));
});
