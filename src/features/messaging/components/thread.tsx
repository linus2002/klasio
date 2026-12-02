"use client";

import { useEffect, useRef, useState } from "react";
import { LogOut, MoreHorizontal, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ActionForm, SubmitButton } from "@/components/app/form";
import { AttachmentList, AttachmentPicker } from "@/components/app/attachments";
import { Confirm } from "@/components/app/confirm";
import { RichText } from "@/components/app/rich-text";
import { UserAvatar } from "@/components/app/user-avatar";
import { useServerAction } from "@/components/app/use-action";
import { useRealtime } from "@/hooks/use-realtime";
import { formatDate, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ThreadData } from "../queries";
import { deleteMessageAction, editMessageAction, leaveConversationAction, markConversationReadAction, sendMessageAction } from "../actions";

export function Thread({ thread }: { thread: ThreadData }) {
  const bottom = useRef<HTMLDivElement>(null);
  const [key, setKey] = useState(0);
  const markRead = useServerAction(markConversationReadAction, { refresh: false });
  const leave = useServerAction(leaveConversationAction, { refresh: false });
  const lastId = thread.messages[thread.messages.length - 1]?.id;

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
    void markRead.run({ conversationId: thread.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread.id, lastId]);

  useRealtime((e) => {
    if (e.type === "message" && e.conversationId === thread.id && document.visibilityState === "visible") {
      // LiveRefresh in the list re-renders the page; mark read once new messages arrive.
      void markRead.run({ conversationId: thread.id });
    }
  });

  let lastDay = "";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        {thread.type === "GROUP" ? (
          <span className="flex size-9 items-center justify-center rounded-full bg-muted">
            <Users className="size-4 text-muted-foreground" aria-hidden />
          </span>
        ) : (
          <UserAvatar name={thread.title} id={thread.participants.find((p) => p.name === thread.title)?.id} />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{thread.title}</h2>
          <p className="truncate text-xs text-muted-foreground">
            {thread.type === "GROUP" ? `${thread.participants.length} people` : "Direct message"}
            {thread.classroom ? ` · ${thread.classroom.name}` : ""}
          </p>
        </div>
        {thread.type === "GROUP" && (
          <Confirm
            title="Leave this conversation?"
            description="You'll stop receiving new messages in this group."
            confirmLabel="Leave"
            onConfirm={() => leave.run({ conversationId: thread.id })}
            trigger={(open) => (
              <Button variant="ghost" size="sm" onClick={open}>
                <LogOut /> Leave
              </Button>
            )}
          />
        )}
      </header>
      <ol className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-label="Messages" aria-live="polite">
        {thread.messages.map((m) => {
          const day = formatDate(m.createdAt, { weekday: "long", month: "short", day: "numeric" });
          const showDay = day !== lastDay;
          lastDay = day;
          return (
            <li key={m.id}>
              {showDay && <p className="my-3 text-center text-xs text-muted-foreground">{day}</p>}
              <MessageBubble m={m} group={thread.type === "GROUP"} />
              {m.id === thread.lastMineId && thread.seenBy.length > 0 && (
                <p className="mt-1 text-right text-[11px] text-muted-foreground">Seen by {thread.seenBy.join(", ")}</p>
              )}
            </li>
          );
        })}
        <div ref={bottom} />
      </ol>
      <ActionForm key={key} action={sendMessageAction} className="grid gap-2 border-t p-3" onSuccess={() => setKey((k) => k + 1)}>
        <input type="hidden" name="conversationId" value={thread.id} />
        <label htmlFor="message-body" className="sr-only">
          Write a message
        </label>
        <Textarea
          id="message-body"
          name="body"
          rows={2}
          placeholder="Write a message…"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="flex items-start justify-between gap-2">
          <AttachmentPicker compact />
          <SubmitButton pendingLabel="Sending…">Send</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}

function MessageBubble({ m, group }: { m: ThreadData["messages"][number]; group: boolean }) {
  const [editing, setEditing] = useState(false);
  const del = useServerAction(deleteMessageAction);
  return (
    <div className={cn("group flex gap-2", m.mine ? "flex-row-reverse" : "")}>
      {!m.mine && <UserAvatar name={m.sender.name} id={m.sender.id} size="sm" />}
      <div className={cn("max-w-[80%] min-w-0", m.mine && "items-end text-right")}>
        {group && !m.mine && <p className="mb-0.5 text-xs text-muted-foreground">{m.sender.name}</p>}
        {editing ? (
          <ActionForm action={editMessageAction} className="grid w-72 max-w-full gap-2" onSuccess={() => setEditing(false)}>
            <input type="hidden" name="messageId" value={m.id} />
            <Textarea name="body" defaultValue={m.body} rows={3} aria-label="Edit message" />
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <SubmitButton size="sm">Save</SubmitButton>
            </div>
          </ActionForm>
        ) : (
          <div className={cn("inline-block rounded-2xl px-3 py-2 text-left", m.deleted ? "border border-dashed text-muted-foreground" : m.mine ? "bg-primary text-primary-foreground" : "bg-muted")}>
            {m.deleted ? <p className="text-sm italic">Message deleted</p> : m.body && <RichText text={m.body} className={m.mine ? "[&_a]:text-primary-foreground [&_a]:underline" : undefined} />}
          </div>
        )}
        {m.attachments.length > 0 && <AttachmentList items={m.attachments} className="mt-1.5 text-left" />}
        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground" style={{ justifyContent: m.mine ? "flex-end" : "flex-start" }}>
          {formatTime(m.createdAt)}
          {m.editedAt && !m.deleted && " · edited"}
          {m.mine && !m.deleted && !editing && (
            <Confirm
              title="Delete this message?"
              description="Everyone in the conversation will see that a message was deleted."
              confirmLabel="Delete"
              onConfirm={() => del.run({ messageId: m.id })}
              trigger={(open) => (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs" className="opacity-60 group-hover:opacity-100" aria-label="Message options" />}>
                    <MoreHorizontal />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setEditing(true)}>Edit</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={open}>
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            />
          )}
        </p>
      </div>
    </div>
  );
}
