"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PenSquare, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { UserAvatar } from "@/components/app/user-avatar";
import { LiveRefresh } from "@/components/app/live-refresh";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export type ConversationItem = {
  id: string;
  type: "DIRECT" | "GROUP";
  title: string;
  others: { id: string; name: string }[];
  lastMessage: { body: string; createdAt: Date; mine: boolean } | null;
  lastMessageAt: Date;
  unread: number;
};

export function ConversationList({ items, activeId, query }: { items: ConversationItem[]; activeId?: string; query?: string }) {
  const router = useRouter();
  const [q, setQ] = useState(query ?? "");
  return (
    <div className="flex h-full flex-col">
      <LiveRefresh types={["message", "message_read"]} />
      <div className="flex items-center justify-between gap-2 border-b p-3">
        <h1 className="text-lg font-semibold">Messages</h1>
        <Link href="/messages?compose=1" className={buttonVariants({ size: "sm" })}>
          <PenSquare /> New
        </Link>
      </div>
      <form
        role="search"
        className="relative border-b p-3"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(q.trim() ? `/messages?q=${encodeURIComponent(q.trim())}` : "/messages");
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-5.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <label htmlFor="msg-search" className="sr-only">
          Search messages
        </label>
        <input
          id="msg-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search messages"
          className="h-9 w-full rounded-lg border bg-surface pr-3 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
        />
      </form>
      {items.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">No conversations yet.</p>
      ) : (
        <ul className="flex-1 overflow-y-auto">
          {items.map((c) => (
            <li key={c.id}>
              <Link
                href={`/messages/${c.id}`}
                aria-current={activeId === c.id ? "page" : undefined}
                className={cn("flex gap-3 border-b px-3 py-3 transition-colors hover:bg-accent", activeId === c.id && "bg-accent")}
              >
                <UserAvatar name={c.type === "GROUP" ? c.title : (c.others[0]?.name ?? "?")} id={c.others[0]?.id} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("truncate text-sm", c.unread ? "font-semibold" : "font-medium")}>{c.title}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{relativeTime(c.lastMessageAt)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={cn("min-w-0 flex-1 truncate text-xs", c.unread ? "text-foreground" : "text-muted-foreground")}>
                      {c.lastMessage ? `${c.lastMessage.mine ? "You: " : ""}${c.lastMessage.body}` : "No messages yet"}
                    </span>
                    {c.unread > 0 && (
                      <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-medium text-primary-foreground" aria-label={`${c.unread} unread`}>
                        {c.unread}
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
