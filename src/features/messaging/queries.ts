import "server-only";
import { db } from "@/server/db";
import { attachmentSelect } from "@/server/attachments";
import type { Viewer } from "@/server/authz/viewer";

export async function listConversations(viewer: Viewer) {
  if (!viewer.institution) return [];
  const rows = await db.conversationParticipant.findMany({
    where: { userId: viewer.user.id, leftAt: null, conversation: { institutionId: viewer.institution.id } },
    include: {
      conversation: {
        include: {
          participants: { where: { leftAt: null }, select: { userId: true, user: { select: { id: true, name: true } } } },
          messages: { where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { body: true, createdAt: true, senderId: true } },
        },
      },
    },
    orderBy: { conversation: { lastMessageAt: "desc" } },
    take: 100,
  });
  const unreadCounts = await Promise.all(
    rows.map((r) =>
      db.message.count({
        where: { conversationId: r.conversationId, deletedAt: null, senderId: { not: viewer.user.id }, ...(r.lastReadAt ? { createdAt: { gt: r.lastReadAt } } : {}) },
      }),
    ),
  );
  return rows.map((r, i) => {
    const others = r.conversation.participants.filter((p) => p.userId !== viewer.user.id).map((p) => p.user);
    const last = r.conversation.messages[0];
    return {
      id: r.conversationId,
      type: r.conversation.type,
      title: conversationTitle(r.conversation.type, r.conversation.title, others),
      others,
      lastMessage: last ? { body: last.body || "Attachment", createdAt: last.createdAt, mine: last.senderId === viewer.user.id } : null,
      lastMessageAt: r.conversation.lastMessageAt,
      unread: unreadCounts[i] ?? 0,
    };
  });
}

export function conversationTitle(type: string, title: string | null, others: { name: string }[]) {
  if (type === "GROUP") return title || others.map((o) => o.name.split(" ")[0]).join(", ") || "Group conversation";
  return others[0]?.name ?? "Conversation";
}

export async function getThread(viewer: Viewer, conversationId: string) {
  const conversation = await db.conversation.findUnique({
    where: { id: conversationId },
    include: {
      participants: { include: { user: { select: { id: true, name: true } } } },
      classroom: { select: { id: true, name: true } },
    },
  });
  if (!conversation || !conversation.participants.some((p) => p.userId === viewer.user.id && !p.leftAt)) return null;
  const messages = await db.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    take: 300,
    include: { sender: { select: { id: true, name: true } }, attachments: { select: attachmentSelect } },
  });
  const active = conversation.participants.filter((p) => !p.leftAt);
  const others = active.filter((p) => p.userId !== viewer.user.id);
  // Read receipts: for the viewer's most recent message, who has read it?
  const lastMine = [...messages].reverse().find((m) => m.senderId === viewer.user.id && !m.deletedAt);
  const seenBy = lastMine ? others.filter((p) => p.lastReadAt && p.lastReadAt >= lastMine.createdAt).map((p) => p.user.name) : [];
  return {
    id: conversation.id,
    type: conversation.type,
    title: conversationTitle(conversation.type, conversation.title, others.map((o) => o.user)),
    classroom: conversation.classroom,
    participants: active.map((p) => p.user),
    messages: messages.map((m) => ({
      id: m.id,
      body: m.deletedAt ? "" : m.body,
      deleted: Boolean(m.deletedAt),
      editedAt: m.editedAt,
      createdAt: m.createdAt,
      sender: m.sender,
      mine: m.senderId === viewer.user.id,
      attachments: m.deletedAt ? [] : m.attachments,
    })),
    lastMineId: lastMine?.id ?? null,
    seenBy,
  };
}

export type ThreadData = NonNullable<Awaited<ReturnType<typeof getThread>>>;

export async function searchMessages(viewer: Viewer, q: string) {
  if (!viewer.institution || q.length < 2) return [];
  const rows = await db.message.findMany({
    where: {
      deletedAt: null,
      body: { contains: q, mode: "insensitive" },
      conversation: { institutionId: viewer.institution.id, participants: { some: { userId: viewer.user.id, leftAt: null } } },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: {
      sender: { select: { name: true } },
      conversation: { select: { id: true, type: true, title: true, participants: { select: { userId: true, user: { select: { name: true } } } } } },
    },
  });
  return rows.map((m) => ({
    id: m.id,
    conversationId: m.conversationId,
    body: m.body,
    sender: m.sender.name,
    createdAt: m.createdAt,
    title: conversationTitle(
      m.conversation.type,
      m.conversation.title,
      m.conversation.participants.filter((p) => p.userId !== viewer.user.id).map((p) => p.user),
    ),
  }));
}
