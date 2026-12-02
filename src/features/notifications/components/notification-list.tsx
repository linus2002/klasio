"use client";

import { useRouter } from "next/navigation";
import type { NotificationCategory } from "@prisma/client";
import { Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/components/app/use-action";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteNotificationAction, markAllNotificationsReadAction, markNotificationReadAction } from "../actions";

type Row = { id: string; title: string; body: string | null; link: string | null; category: string; readAt: Date | null; createdAt: Date };

export function NotificationRow({ n }: { n: Row }) {
  const router = useRouter();
  const read = useServerAction(markNotificationReadAction);
  const del = useServerAction(deleteNotificationAction);
  const open = async () => {
    if (!n.readAt) await read.run({ id: n.id });
    if (n.link) router.push(n.link);
  };
  return (
    <li className={cn("flex items-start gap-3 px-4 py-3", !n.readAt && "bg-primary-soft/40")}>
      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} aria-label={n.readAt ? undefined : "Unread"} />
      <button type="button" onClick={open} className="min-w-0 flex-1 text-left" disabled={!n.link && Boolean(n.readAt)}>
        <span className="block text-sm font-medium">{n.title}</span>
        {n.body && <span className="line-clamp-2 block text-sm text-muted-foreground">{n.body}</span>}
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {n.category} · {formatTime(n.createdAt)}
        </span>
      </button>
      <div className="flex shrink-0 gap-1">
        {!n.readAt && (
          <Button variant="ghost" size="icon-sm" aria-label="Mark as read" disabled={read.pending} onClick={() => read.run({ id: n.id })}>
            <Check />
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" aria-label="Delete notification" disabled={del.pending} onClick={() => del.run({ id: n.id })}>
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}

export function MarkAllReadButton({ category, disabled }: { category?: NotificationCategory; disabled?: boolean }) {
  const { run, pending } = useServerAction(markAllNotificationsReadAction);
  return (
    <Button variant="outline" disabled={disabled || pending} onClick={() => run({ category })}>
      <Check /> Mark all as read
    </Button>
  );
}
