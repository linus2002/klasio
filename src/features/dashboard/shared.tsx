import Link from "next/link";
import { db } from "@/server/db";
import { dueLabel, formatTime, relativeTime } from "@/lib/format";
import { coverClass } from "@/config/cover";

/** Events visible to the viewer today (personal, their classes, institution). */
export async function todaysEvents(userId: string, institutionId: string, classroomIds: string[]) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 86400_000);
  return db.calendarEvent.findMany({
    where: {
      institutionId,
      startsAt: { lt: end },
      endsAt: { gte: start },
      OR: [{ visibility: "PERSONAL", ownerId: userId }, { visibility: "CLASSROOM", classroomId: { in: classroomIds } }, { visibility: "INSTITUTION" }],
    },
    orderBy: { startsAt: "asc" },
    take: 8,
    select: { id: true, title: true, startsAt: true, endsAt: true, allDay: true, location: true, classroom: { select: { name: true } } },
  });
}

export function Schedule({ events }: { events: Awaited<ReturnType<typeof todaysEvents>> }) {
  if (events.length === 0) return <p className="text-sm text-muted-foreground">Nothing scheduled today.</p>;
  return (
    <ul className="grid gap-2.5">
      {events.map((e) => (
        <li key={e.id} className="flex gap-3 text-sm">
          <span className="w-16 shrink-0 text-muted-foreground tabular-nums">{e.allDay ? "All day" : formatTime(e.startsAt)}</span>
          <span className="min-w-0">
            <span className="block truncate font-medium">{e.title}</span>
            <span className="block truncate text-xs text-muted-foreground">{[e.classroom?.name, e.location].filter(Boolean).join(" · ")}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function WorkList({
  items,
  empty,
  showClass = true,
  hrefFor,
  meta,
}: {
  items: { id: string; title: string; classroomId: string; classroomName?: string; dueAt: Date | null }[];
  empty: string;
  showClass?: boolean;
  hrefFor?: (i: { id: string; classroomId: string }) => string;
  meta?: (i: { id: string }) => React.ReactNode;
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y">
      {items.map((i) => (
        <li key={i.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <Link href={hrefFor ? hrefFor(i) : `/classes/${i.classroomId}/classwork/${i.id}`} className="block truncate text-sm font-medium hover:underline">
              {i.title}
            </Link>
            <p className="truncate text-xs text-muted-foreground">
              {showClass && i.classroomName ? `${i.classroomName} · ` : ""}
              {dueLabel(i.dueAt)}
            </p>
          </div>
          {meta?.(i)}
        </li>
      ))}
    </ul>
  );
}

export async function recentAnnouncements(classroomIds: string[], viewerId: string, audienceIds?: string[]) {
  const ids = audienceIds ?? [viewerId];
  return db.post.findMany({
    where: {
      classroomId: { in: classroomIds },
      deletedAt: null,
      status: "PUBLISHED",
      type: "ANNOUNCEMENT",
      OR: [{ audienceIds: { isEmpty: true } }, { audienceIds: { hasSome: ids } }],
    },
    orderBy: { publishedAt: "desc" },
    take: 5,
    select: { id: true, body: true, publishedAt: true, classroomId: true, classroom: { select: { name: true } }, author: { select: { name: true } } },
  });
}

export function Announcements({ posts }: { posts: Awaited<ReturnType<typeof recentAnnouncements>> }) {
  if (posts.length === 0) return <p className="text-sm text-muted-foreground">No recent announcements.</p>;
  return (
    <ul className="grid gap-3">
      {posts.map((p) => (
        <li key={p.id}>
          <Link href={`/classes/${p.classroomId}#post-${p.id}`} className="block rounded-md hover:bg-accent/50">
            <p className="text-xs text-muted-foreground">
              {p.classroom.name} · {p.author.name} · {relativeTime(p.publishedAt)}
            </p>
            <p className="line-clamp-2 text-sm">{p.body}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ClassChips({ classes }: { classes: { id: string; name: string; coverColor: string; section?: string | null }[] }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {classes.map((c) => (
        <li key={c.id}>
          <Link href={`/classes/${c.id}`} className="flex items-center gap-3 rounded-lg border p-2.5 hover:bg-accent">
            <span className={`flex size-8 shrink-0 items-center justify-center rounded-md text-sm font-medium text-white ${coverClass(c.coverColor)}`} aria-hidden>
              {c.name.charAt(0)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{c.name}</span>
              {c.section && <span className="block truncate text-xs text-muted-foreground">{c.section}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function greeting(name: string) {
  const h = new Date().getHours();
  const part = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return `${part}, ${name.split(" ")[0]}`;
}
