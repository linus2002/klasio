import Link from "next/link";
import type { Metadata } from "next";
import { Search as SearchIcon } from "lucide-react";
import { db } from "@/server/db";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { cn } from "@/lib/utils";
import { runSearch, SEARCH_TYPES, TYPE_LABELS, type SearchType } from "@/features/search/server";
import { Highlight } from "@/features/search/components/highlight";
import { SearchForm, ClearHistoryButton } from "@/features/search/components/search-form";

export const metadata: Metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; type?: string }> }) {
  const sp = await searchParams;
  const viewer = await requireInstitutionViewer();
  const q = (sp.q ?? "").trim().slice(0, 100);
  const type = SEARCH_TYPES.includes(sp.type as SearchType) ? (sp.type as SearchType) : null;

  if (q.length >= 2) {
    // Record the search (skip if identical to the most recent entry).
    const last = await db.searchHistory.findFirst({ where: { userId: viewer.user.id }, orderBy: { createdAt: "desc" } });
    if (last?.query.toLowerCase() !== q.toLowerCase()) await db.searchHistory.create({ data: { userId: viewer.user.id, query: q } });
  }
  const [results, history] = await Promise.all([
    q.length >= 2 ? runSearch(viewer, q, type ? [type] : [...SEARCH_TYPES], type ? 40 : 6) : null,
    db.searchHistory.findMany({ where: { userId: viewer.user.id }, orderBy: { createdAt: "desc" }, take: 30, select: { query: true } }),
  ]);
  const recent = Array.from(new Set(history.map((h) => h.query))).slice(0, 8);
  const total = results ? SEARCH_TYPES.reduce((s, t) => s + results[t].length, 0) : 0;
  const href = (t: SearchType | null) => `/search?q=${encodeURIComponent(q)}${t ? `&type=${t}` : ""}`;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Search" description="Results only include things you have access to." />
      <SearchForm initial={q} type={type} />

      {!results ? (
        <section className="mt-8" aria-labelledby="recent-h">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="recent-h" className="text-sm font-semibold">
              Recent searches
            </h2>
            {recent.length > 0 && <ClearHistoryButton />}
          </div>
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">{q ? "Type at least two characters." : "Your recent searches will appear here."}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {recent.map((r) => (
                <li key={r}>
                  <Link href={`/search?q=${encodeURIComponent(r)}`} className="inline-block rounded-full border px-3 py-1 text-sm hover:bg-accent">
                    {r}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <>
          <nav aria-label="Result types" className="mt-5 mb-5 flex gap-1 overflow-x-auto border-b">
            <Link href={href(null)} aria-current={!type ? "page" : undefined} className={cn("-mb-px shrink-0 border-b-2 px-3 py-2 text-sm", !type ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>
              All
            </Link>
            {SEARCH_TYPES.map((t) => (
              <Link key={t} href={href(t)} aria-current={type === t ? "page" : undefined} className={cn("-mb-px shrink-0 border-b-2 px-3 py-2 text-sm whitespace-nowrap", type === t ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>
                {TYPE_LABELS[t]}
                {!type && results[t].length > 0 && <span className="ml-1 text-xs text-muted-foreground">{results[t].length}</span>}
              </Link>
            ))}
          </nav>
          {total === 0 ? (
            <EmptyState icon={SearchIcon} title={`No results for “${q}”`} description="Try a different word, or check the spelling." />
          ) : (
            <div className="grid gap-8">
              {SEARCH_TYPES.filter((t) => results[t].length > 0).map((t) => (
                <section key={t} aria-labelledby={`h-${t}`}>
                  <div className="mb-2 flex items-center justify-between">
                    <h2 id={`h-${t}`} className="text-sm font-semibold">
                      {TYPE_LABELS[t]}
                    </h2>
                    {!type && results[t].length >= 6 && (
                      <Link href={href(t)} className="text-sm text-primary hover:underline">
                        See all
                      </Link>
                    )}
                  </div>
                  <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                    {results[t].map((r) => (
                      <li key={`${r.type}-${r.id}`}>
                        <Link href={r.href} className="block px-4 py-3 hover:bg-accent">
                          <p className="truncate text-sm font-medium">
                            <Highlight text={r.title} query={q} max={120} />
                          </p>
                          {r.snippet && (
                            <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
                              <Highlight text={r.snippet} query={q} />
                            </p>
                          )}
                          {r.meta && <p className="mt-0.5 truncate text-xs text-muted-foreground">{r.meta}</p>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
