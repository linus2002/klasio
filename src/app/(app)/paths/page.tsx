import Link from "next/link";
import type { Metadata } from "next";
import { Route } from "lucide-react";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader, SectionTitle } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { ProgressBar } from "@/components/app/charts";
import { Pill } from "@/components/app/status-badge";
import { pluralize } from "@/lib/format";
import { listPaths } from "@/features/paths/queries";
import { CreatePathDialog } from "@/features/paths/components/path-editor";

export const metadata: Metadata = { title: "Learning paths" };

export default async function PathsPage() {
  const viewer = await requireInstitutionViewer();
  const { teaching, learning, teachClasses } = await listPaths(viewer);
  return (
    <>
      <PageHeader
        title="Learning paths"
        description="Step-by-step routes through a topic, with prerequisites, mastery targets and extra support when it's needed."
        actions={<CreatePathDialog classes={teachClasses} />}
      />
      {learning.length > 0 && (
        <section className="mb-8">
          <SectionTitle>Your paths</SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {learning.map((p) => (
              <li key={p.id}>
                <Link href={`/paths/${p.id}`} className="block rounded-xl border bg-card p-4 transition-colors hover:bg-accent">
                  <p className="text-xs text-muted-foreground">{p.classroom?.name}</p>
                  <p className="mt-0.5 font-medium">{p.title}</p>
                  <ProgressBar value={p.progress} className="mt-3" label={`${p.title} progress`} />
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{p.progress}% complete</span>
                    {p.next > 0 && <span>· {pluralize(p.next, "step")} ready</span>}
                    {p.recommended > 0 && <Pill tone="info">{p.recommended} suggested for you</Pill>}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {teaching.length > 0 && (
        <section className="mb-8">
          <SectionTitle>Paths in your classes</SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teaching.map((p) => (
              <li key={p.id}>
                <Link href={`/paths/${p.id}`} className="block rounded-xl border bg-card p-4 transition-colors hover:bg-accent">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-muted-foreground">{p.classroom?.name}</p>
                    <Pill tone={p.published ? "success" : "muted"}>{p.published ? "Published" : "Draft"}</Pill>
                  </div>
                  <p className="mt-0.5 font-medium">{p.title}</p>
                  <p className="mt-2 text-xs text-muted-foreground">{pluralize(p.steps.length, "step")}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {teaching.length === 0 && learning.length === 0 && (
        <EmptyState
          icon={Route}
          title="No learning paths yet"
          description={
            teachClasses.length
              ? "Create a path to guide students through a topic, with remedial and challenge steps based on how they do."
              : "When your teachers publish learning paths, they'll appear here with your progress."
          }
          action={<CreatePathDialog classes={teachClasses} />}
        />
      )}
    </>
  );
}
