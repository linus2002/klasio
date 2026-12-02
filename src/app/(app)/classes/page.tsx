import Link from "next/link";
import type { Metadata } from "next";
import { BookOpen } from "lucide-react";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { academicOptions, listClassrooms } from "@/features/classrooms/queries";
import { ClassCard } from "@/features/classrooms/components/class-card";
import { CreateClassDialog, JoinClassDialog } from "@/features/classrooms/components/class-dialogs";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Classes" };

export default async function ClassesPage({ searchParams }: { searchParams: Promise<{ view?: string; join?: string; create?: string }> }) {
  const viewer = await requireInstitutionViewer();
  const { view, join, create } = await searchParams;
  const canOversee = viewer.can("classrooms.oversee");
  // Class codes enrol students, so only students (or people with no role yet) are offered "Join class".
  const canJoin = viewer.roles.length === 0 || viewer.roles.every((r) => r === "STUDENT");
  const tab = view === "archived" ? "archived" : view === "all" && canOversee ? "all" : "active";
  const [classes, options] = await Promise.all([
    listClassrooms(viewer, { archived: tab === "archived", all: tab === "all" }),
    viewer.can("classrooms.create") ? academicOptions(viewer.institution.id) : null,
  ]);
  const tabs = [
    { key: "active", label: "My classes", href: "/classes" },
    ...(canOversee ? [{ key: "all", label: "All school classes", href: "/classes?view=all" }] : []),
    { key: "archived", label: "Archived", href: "/classes?view=archived" },
  ];
  return (
    <>
      <PageHeader
        title="Classes"
        description={tab === "all" ? `Every class at ${viewer.institution.name}.` : "Classes you teach or are enrolled in."}
        actions={
          <>
            {canJoin && <JoinClassDialog key={`join-${join ?? ""}`} defaultOpen={join === "1"} />}
            {options && <CreateClassDialog key={`create-${create ?? ""}`} options={options} defaultOpen={create === "1"} />}
          </>
        }
      />
      <nav aria-label="Class filters" className="mb-5 flex gap-1 border-b">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === t.key ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {classes.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={tab === "archived" ? "No archived classes" : "No classes yet"}
          description={
            tab === "archived"
              ? "Archived classes appear here. Archiving keeps all work and grades, but stops new activity."
              : options
                ? "Create your first class."
                : canJoin
                  ? "Join a class with the code your teacher shared."
                  : "Classes you're added to will appear here."
          }
          action={tab !== "archived" ? (options ? <CreateClassDialog options={options} /> : canJoin ? <JoinClassDialog variant="default" /> : undefined) : undefined}
        />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18.5rem),1fr))] gap-6">
          {classes.map((c) => (
            <ClassCard key={c.id} c={c} />
          ))}
        </div>
      )}
    </>
  );
}
