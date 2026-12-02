import Link from "next/link";
import type { Metadata } from "next";
import { CheckSquare } from "lucide-react";
import { db } from "@/server/db";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { dueLabel, formatScore } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getTodo } from "@/features/classwork/queries";
import { TypeIcon } from "@/features/classwork/components/type-icon";

export const metadata: Metadata = { title: "To-do" };

const TABS = [
  { key: "assigned", label: "Assigned" },
  { key: "missing", label: "Missing" },
  { key: "done", label: "Done" },
] as const;

export default async function TodoPage({ searchParams }: { searchParams: Promise<{ tab?: string; class?: string }> }) {
  const viewer = await requireInstitutionViewer();
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "assigned";
  const classes = await db.classroom.findMany({
    where: { institutionId: viewer.institution.id, deletedAt: null, archivedAt: null, members: { some: { userId: viewer.user.id, role: "STUDENT", status: "ACTIVE" } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const classFilter = classes.some((c) => c.id === sp.class) ? sp.class : undefined;
  const all = await getTodo(viewer.user.id, viewer.institution.id, classFilter);
  const groups = {
    assigned: all.filter((i) => ["ASSIGNED", "IN_PROGRESS", "RESUBMISSION_REQUESTED"].includes(i.status)),
    missing: all.filter((i) => i.status === "MISSING"),
    done: all.filter((i) => ["SUBMITTED", "LATE", "GRADED", "RETURNED"].includes(i.status)).reverse(),
  };
  const items = groups[tab];
  const href = (t: string, c?: string) => `/todo?tab=${t}${c ? `&class=${c}` : ""}`;

  return (
    <>
      <PageHeader title="To-do" description="Work assigned to you across your classes." />
      <div className="mb-5 flex flex-wrap items-center gap-3 border-b">
        <nav aria-label="To-do status" className="flex gap-1">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={href(t.key, classFilter)}
              aria-current={tab === t.key ? "page" : undefined}
              className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === t.key ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              {t.label} <span className="tabular-nums text-muted-foreground">{groups[t.key].length}</span>
            </Link>
          ))}
        </nav>
        {classes.length > 1 && (
          <form className="ml-auto pb-2" action="/todo">
            <input type="hidden" name="tab" value={tab} />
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
            <button type="submit" className="ml-2 rounded-lg border px-2.5 py-1 text-sm hover:bg-accent">
              Filter
            </button>
          </form>
        )}
      </div>
      {items.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title={tab === "missing" ? "No missing work" : tab === "done" ? "Nothing turned in yet" : "You're all caught up"}
          description={tab === "assigned" ? "New assignments from your teachers will show up here." : undefined}
        />
      ) : (
        <ul className="grid gap-1">
          {items.map((i) => (
            <li key={i.id}>
              <Link
                href={i.type === "QUIZ" ? `/classes/${i.classroom.id}/quiz/${i.id}` : `/classes/${i.classroom.id}/classwork/${i.id}`}
                className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-accent"
              >
                <TypeIcon type={i.type} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{i.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {i.classroom.name} · {i.dueAt ? dueLabel(i.dueAt) : "No due date"}
                  </span>
                </span>
                {i.grade !== null && <span className="text-sm tabular-nums">{formatScore(i.grade, i.maxPoints)}</span>}
                <StatusBadge status={i.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
