import Link from "next/link";
import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import { db } from "@/server/db";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { UserAvatar } from "@/components/app/user-avatar";
import { formatDateTime, pluralize } from "@/lib/format";
import { getReviewQueue } from "@/features/classwork/queries";

export const metadata: Metadata = { title: "To review" };

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ class?: string }> }) {
  const viewer = await requireInstitutionViewer();
  const sp = await searchParams;
  const classes = await db.classroom.findMany({
    where: { institutionId: viewer.institution.id, deletedAt: null, members: { some: { userId: viewer.user.id, status: "ACTIVE", role: { not: "STUDENT" } } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const classFilter = classes.some((c) => c.id === sp.class) ? sp.class : undefined;
  const subs = await getReviewQueue(viewer.user.id, viewer.institution.id, classFilter);
  const byWork = new Map<string, typeof subs>();
  for (const s of subs) byWork.set(s.classwork.id, [...(byWork.get(s.classwork.id) ?? []), s]);

  return (
    <>
      <PageHeader
        title="To review"
        description={subs.length ? `${pluralize(subs.length, "submission")} waiting for feedback or return.` : "Turned-in work waiting for your feedback."}
        actions={
          classes.length > 1 ? (
            <form action="/review" className="flex items-center gap-2">
              <label htmlFor="class" className="sr-only">
                Class
              </label>
              <select id="class" name="class" defaultValue={classFilter ?? ""} className="h-8 rounded-lg border bg-transparent px-2 text-sm">
                <option value="">All classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="rounded-lg border px-2.5 py-1 text-sm hover:bg-accent">
                Filter
              </button>
            </form>
          ) : undefined
        }
      />
      {subs.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="Nothing to review" description="When students turn in work, it appears here until you return it." />
      ) : (
        <div className="grid gap-5">
          {[...byWork.values()].map((list) => {
            const w = list[0]!.classwork;
            return (
              <section key={w.id} className="rounded-xl border bg-card">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                  <div className="min-w-0">
                    <Link href={`/classes/${w.classroom.id}/classwork/${w.id}`} className="block truncate font-medium hover:underline">
                      {w.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">{w.classroom.name}</p>
                  </div>
                  <span className="text-sm text-muted-foreground">{pluralize(list.length, "to review")}</span>
                </header>
                <ul>
                  {list.map((s) => (
                    <li key={s.id} className="border-b last:border-0">
                      <Link href={`/classes/${w.classroom.id}/classwork/${w.id}/grade/${s.student.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-accent">
                        <UserAvatar name={s.student.name} id={s.student.id} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-sm">{s.student.name}</span>
                        <span className="hidden text-xs text-muted-foreground sm:inline">{formatDateTime(s.submittedAt)}</span>
                        <StatusBadge status={s.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
