"use client";

import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { formatDateTime } from "@/lib/format";
import { deletePostAction, publishNowAction } from "../actions";

export function ScheduledPosts({ posts }: { posts: { id: string; body: string; scheduledAt: Date | null }[] }) {
  const publishNow = useServerAction(publishNowAction);
  const del = useServerAction(deletePostAction, { success: "Scheduled post deleted." });
  return (
    <section className="rounded-xl border border-dashed bg-surface p-4" aria-label="Scheduled posts">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <CalendarClock className="size-4 text-muted-foreground" aria-hidden /> Scheduled
      </h2>
      <ul className="grid gap-2">
        {posts.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-xs text-muted-foreground">{formatDateTime(p.scheduledAt)}</span>
            <span className="min-w-0 flex-1 truncate">{p.body}</span>
            <Button size="xs" variant="outline" disabled={publishNow.pending} onClick={() => publishNow.run({ postId: p.id })}>
              Publish now
            </Button>
            <Confirm
              title="Delete scheduled post?"
              confirmLabel="Delete"
              onConfirm={() => del.run({ postId: p.id })}
              trigger={(open) => (
                <Button size="xs" variant="ghost" onClick={open}>
                  Delete
                </Button>
              )}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
