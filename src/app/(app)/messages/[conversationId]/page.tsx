import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { getThread, listConversations } from "@/features/messaging/queries";
import { ConversationList } from "@/features/messaging/components/conversation-list";
import { MessagesShell } from "@/features/messaging/components/messages-shell";
import { Thread } from "@/features/messaging/components/thread";

export const metadata: Metadata = { title: "Messages" };

export default async function ConversationPage({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = await params;
  const viewer = await requireInstitutionViewer();
  const [thread, conversations] = await Promise.all([getThread(viewer, conversationId), listConversations(viewer)]);
  if (!thread) notFound();
  return (
    <MessagesShell showDetailOnMobile list={<ConversationList items={conversations} activeId={conversationId} />}>
      <Thread thread={thread} />
    </MessagesShell>
  );
}
