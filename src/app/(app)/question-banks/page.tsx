import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ListChecks } from "lucide-react";
import { db } from "@/server/db";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { Pill } from "@/components/app/status-badge";
import { canUseBanks, visibleBankWhere } from "@/features/assessments/banks";
import { CreateBankDialog } from "@/features/assessments/components/bank-form";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Question banks" };

const VIS_LABEL = { PRIVATE: "Only me", DEPARTMENT: "Department", INSTITUTION: "Institution" } as const;

export default async function QuestionBanksPage({ searchParams }: { searchParams: Promise<{ q?: string; view?: string }> }) {
  const viewer = await requireInstitutionViewer();
  if (!canUseBanks(viewer)) redirect("/dashboard?denied=1");
  const { q, view } = await searchParams;
  const mine = view === "mine";
  const [banks, subjects] = await Promise.all([
    db.questionBank.findMany({
      where: {
        AND: [
          await visibleBankWhere(viewer),
          mine ? { ownerId: viewer.user.id } : {},
          q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }] } : {},
        ],
      },
      include: { subject: { select: { name: true } }, _count: { select: { questions: true, categories: true } } },
      orderBy: { name: "asc" },
    }),
    db.subject.findMany({ where: { institutionId: viewer.institution.id }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
  ]);
  const owners = await db.user.findMany({ where: { id: { in: Array.from(new Set(banks.map((b) => b.ownerId))) } }, select: { id: true, name: true } });
  const canCreate = viewer.hasRole("TEACHER", "INSTITUTION_ADMIN") || viewer.isSystemAdmin;

  return (
    <>
      <PageHeader
        title="Question banks"
        description="Reusable questions for quizzes and exams. Importing copies a question, so edits here never change quizzes students already took."
        actions={canCreate ? <CreateBankDialog subjects={subjects} canShareInstitution={viewer.can("questionbanks.share")} /> : undefined}
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <nav aria-label="Bank filters" className="flex gap-1">
          {[
            { key: "all", label: "All available", href: "/question-banks" },
            { key: "mine", label: "Mine", href: "/question-banks?view=mine" },
          ].map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={(mine ? "mine" : "all") === t.key ? "page" : undefined}
              className={cn("rounded-lg px-3 py-1.5 text-sm", (mine ? "mine" : "all") === t.key ? "bg-primary-soft font-medium text-primary" : "text-muted-foreground hover:bg-accent")}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <form className="ml-auto" role="search">
          {mine && <input type="hidden" name="view" value="mine" />}
          <label htmlFor="bank-search" className="sr-only">
            Search banks
          </label>
          <input id="bank-search" name="q" defaultValue={q} placeholder="Search banks" className="h-9 w-56 rounded-lg border bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40" />
        </form>
      </div>
      {banks.length === 0 ? (
        <EmptyState icon={ListChecks} title={q ? "No banks match your search" : "No question banks yet"} description={canCreate ? "Create a bank, or save questions from a quiz into one." : "Banks shared with you will appear here."} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {banks.map((b) => (
            <li key={b.id}>
              <Link href={`/question-banks/${b.id}`} className="block h-full rounded-xl border bg-card p-4 transition-colors hover:bg-accent">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{b.name}</h2>
                  <Pill tone={b.visibility === "PRIVATE" ? "muted" : "info"}>{VIS_LABEL[b.visibility]}</Pill>
                </div>
                {b.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{b.description}</p>}
                <p className="mt-3 text-xs text-muted-foreground">
                  {b._count.questions} question{b._count.questions === 1 ? "" : "s"}
                  {b._count.categories ? ` · ${b._count.categories} categories` : ""}
                  {b.subject ? ` · ${b.subject.name}` : ""}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {b.ownerId === viewer.user.id ? "Yours" : `By ${owners.find((o) => o.id === b.ownerId)?.name ?? "a colleague"}`} · created {relativeTime(b.createdAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
