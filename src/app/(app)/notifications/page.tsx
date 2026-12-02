import Link from "next/link";
import type { Metadata } from "next";
import type { NotificationCategory } from "@prisma/client";
import { BellOff } from "lucide-react";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { LiveRefresh } from "@/components/app/live-refresh";
import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { NotificationRow, MarkAllReadButton } from "@/features/notifications/components/notification-list";
import { CATEGORY_LABELS } from "@/features/notifications/categories";

export const metadata: Metadata = { title: "Notifications" };

const PAGE = 50;

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ category?: string; filter?: string; page?: string }> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  const category = sp.category && sp.category in CATEGORY_LABELS ? (sp.category as NotificationCategory) : undefined;
  const unreadOnly = sp.filter === "unread";
  const page = Math.max(1, Number(sp.page) || 1);
  const where = { userId: viewer.user.id, ...(category ? { category } : {}), ...(unreadOnly ? { readAt: null } : {}) };
  const [items, total, counts] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE, skip: (page - 1) * PAGE }),
    db.notification.count({ where }),
    db.notification.groupBy({ by: ["category"], where: { userId: viewer.user.id, readAt: null }, _count: true }),
  ]);
  const unreadBy = new Map(counts.map((c) => [c.category, c._count]));
  const totalUnread = counts.reduce((s, c) => s + c._count, 0);

  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { category, filter: unreadOnly ? "unread" : undefined, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/notifications?${s}` : "/notifications";
  };

  const groups: { day: string; items: typeof items }[] = [];
  for (const n of items) {
    const day = dayLabel(n.createdAt);
    const g = groups[groups.length - 1];
    if (g && g.day === day) g.items.push(n);
    else groups.push({ day, items: [n] });
  }

  return (
    <div className="mx-auto max-w-3xl">
      <LiveRefresh types={["notification"]} />
      <PageHeader
        title="Notifications"
        description={totalUnread ? `${totalUnread} unread` : "You're all caught up."}
        actions={
          <>
            <MarkAllReadButton category={category} disabled={totalUnread === 0} />
            <Link href="/settings/notifications" className={buttonVariants({ variant: "outline" })}>
              Preferences
            </Link>
          </>
        }
      />
      <nav aria-label="Notification categories" className="mb-4 flex gap-1 overflow-x-auto border-b">
        {[{ key: undefined, label: "All" }, ...Object.entries(CATEGORY_LABELS).map(([key, label]) => ({ key, label }))].map((t) => {
          const active = category === t.key;
          const n = t.key ? unreadBy.get(t.key as NotificationCategory) : totalUnread;
          return (
            <Link
              key={t.label}
              href={qs({ category: t.key, page: undefined })}
              aria-current={active ? "page" : undefined}
              className={cn("-mb-px shrink-0 border-b-2 px-3 py-2 text-sm whitespace-nowrap", active ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              {t.label}
              {n ? <span className="ml-1.5 rounded-full bg-primary-soft px-1.5 text-xs text-primary">{n}</span> : null}
            </Link>
          );
        })}
      </nav>
      <div className="mb-4 flex gap-2 text-sm">
        <Link href={qs({ filter: undefined, page: undefined })} className={cn("rounded-full border px-3 py-1", !unreadOnly && "border-primary bg-primary-soft")} aria-current={!unreadOnly ? "true" : undefined}>
          All
        </Link>
        <Link href={qs({ filter: "unread", page: undefined })} className={cn("rounded-full border px-3 py-1", unreadOnly && "border-primary bg-primary-soft")} aria-current={unreadOnly ? "true" : undefined}>
          Unread
        </Link>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={BellOff} title={unreadOnly ? "No unread notifications" : "No notifications yet"} description="Updates about classwork, grades, messages and announcements appear here." />
      ) : (
        <div className="grid gap-6">
          {groups.map((g) => (
            <section key={g.day} aria-label={g.day}>
              <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{g.day}</h2>
              <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                {g.items.map((n) => (
                  <NotificationRow
                    key={n.id}
                    n={{ id: n.id, title: n.title, body: n.body, link: n.link, category: CATEGORY_LABELS[n.category], readAt: n.readAt, createdAt: n.createdAt }}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {total > PAGE && (
        <div className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={qs({ page: String(page - 1) })} className={buttonVariants({ variant: "outline" })}>Newer</Link> : <span />}
          <span className="text-muted-foreground">
            Page {page} of {Math.ceil(total / PAGE)}
          </span>
          {page * PAGE < total ? <Link href={qs({ page: String(page + 1) })} className={buttonVariants({ variant: "outline" })}>Older</Link> : <span />}
        </div>
      )}
    </div>
  );
}

function dayLabel(d: Date) {
  const today = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return formatDate(d, { weekday: "long", month: "long", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}
