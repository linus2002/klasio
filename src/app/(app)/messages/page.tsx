import Link from "next/link";
import type { Metadata } from "next";
import { MessageSquare } from "lucide-react";
import { db } from "@/server/db";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";
import { EmptyState } from "@/components/app/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { relativeTime } from "@/lib/format";
import { canMessage } from "@/features/messaging/server";
import { listConversations, searchMessages } from "@/features/messaging/queries";
import { ConversationList } from "@/features/messaging/components/conversation-list";
import { ComposeMessage } from "@/features/messaging/components/compose";
import { MessagesShell } from "@/features/messaging/components/messages-shell";
import { Highlight } from "@/features/search/components/highlight";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ compose?: string; to?: string; classroomId?: string; q?: string }> }) {
  const sp = await searchParams;
  const viewer = await requireInstitutionViewer();
  const conversations = await listConversations(viewer);

  let preset: { id: string; name: string } | null = null;
  let presetError: string | null = null;
  if (sp.to) {
    if (await canMessage(viewer, sp.to)) preset = await db.user.findUnique({ where: { id: sp.to }, select: { id: true, name: true } });
    else presetError = "You can't message that person.";
  }
  let classroom: { id: string; name: string; students: number } | null = null;
  if (sp.compose === "class" && sp.classroomId) {
    const access = await getClassroomAccess(viewer, sp.classroomId);
    if (access?.can.staff) {
      const students = await db.classroomMember.count({ where: { classroomId: sp.classroomId, role: "STUDENT", status: "ACTIVE" } });
      classroom = { id: access.classroom.id, name: access.classroom.name, students };
    }
  }
  const composing = Boolean(sp.compose || preset || classroom);
  const q = sp.q?.trim() ?? "";
  const results = q ? await searchMessages(viewer, q) : [];

  return (
    <MessagesShell showDetailOnMobile={composing || Boolean(q)} list={<ConversationList items={conversations} query={q} />}>
      {composing ? (
        <div className="h-full overflow-y-auto">
          {presetError && <p className="m-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm">{presetError}</p>}
          <ComposeMessage preset={preset} classroom={classroom} />
        </div>
      ) : q ? (
        <div className="h-full overflow-y-auto p-4">
          <h2 className="mb-3 text-sm font-semibold">
            {results.length} {results.length === 1 ? "result" : "results"} for “{q}”
          </h2>
          {results.length === 0 ? (
            <p className="text-sm text-muted-foreground">{q.length < 2 ? "Type at least two characters." : "No messages match your search."}</p>
          ) : (
            <ul className="grid gap-2">
              {results.map((r) => (
                <li key={r.id}>
                  <Link href={`/messages/${r.conversationId}`} className="block rounded-lg border p-3 hover:bg-accent">
                    <p className="flex justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">
                        {r.title} · {r.sender}
                      </span>
                      <span>{relativeTime(r.createdAt)}</span>
                    </p>
                    <p className="mt-1 line-clamp-2 text-sm">
                      <Highlight text={r.body} query={q} />
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex h-full items-center justify-center p-6">
          <EmptyState
            icon={MessageSquare}
            title="Select a conversation"
            description="Messages are private to the people in each conversation. Who you can message depends on your role and your school's policies."
            action={
              <Link href="/messages?compose=1" className={buttonVariants()}>
                New message
              </Link>
            }
          />
        </div>
      )}
    </MessagesShell>
  );
}
