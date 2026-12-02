import Link from "next/link";
import type { Metadata } from "next";
import type { ResourceType } from "@prisma/client";
import { ChevronRight, Library, Search } from "lucide-react";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { NativeSelect } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { availableTabs, libraryFacets, libraryFolders, listResources, publishTargets, TABS, type LibraryTab } from "@/features/resources/queries";
import { isStaff, viewerClassroomIds } from "@/features/resources/server";
import { ResourceCard } from "@/features/resources/components/resource-card";
import { NewFolderDialog, NewResourceDialog } from "@/features/resources/components/resource-dialogs";
import { FolderList } from "@/features/resources/components/folder-list";
import { RESOURCE_TYPE_LABELS } from "@/features/resources/components/labels";
import { RESOURCE_TYPES } from "@/features/resources/schemas";
import { db } from "@/server/db";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Library" };

type SP = { tab?: string; q?: string; type?: string; tag?: string; category?: string; folder?: string; class?: string; dept?: string; sort?: string };

export default async function ResourcesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireInstitutionViewer();
  const sp = await searchParams;
  const tabs = availableTabs(viewer);
  const tab: LibraryTab = TABS.includes(sp.tab as LibraryTab) && tabs.some((t) => t.key === sp.tab) ? (sp.tab as LibraryTab) : "mine";
  const type = RESOURCE_TYPES.includes(sp.type as ResourceType) ? (sp.type as ResourceType) : undefined;
  const sort = sp.sort === "title" || sp.sort === "popular" ? sp.sort : "recent";

  const [items, facets, targets, folderData, classIds] = await Promise.all([
    listResources(viewer, { tab, q: sp.q, type, tag: sp.tag, category: sp.category, folderId: sp.folder, classroomId: sp.class, departmentId: sp.dept, sort }),
    libraryFacets(viewer),
    publishTargets(viewer),
    libraryFolders(viewer, tab, sp.folder, sp.dept),
    tab === "class" ? viewerClassroomIds(viewer) : Promise.resolve([] as string[]),
  ]);
  const [classes, departments] = await Promise.all([
    tab === "class" ? db.classroom.findMany({ where: { id: { in: classIds } }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
    tab === "department" ? db.department.findMany({ where: { institutionId: viewer.institution.id }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
  ]);

  const qs = (over: Partial<SP>) => {
    const p = new URLSearchParams();
    const merged = { tab, q: sp.q, type: sp.type, tag: sp.tag, category: sp.category, folder: sp.folder, class: sp.class, dept: sp.dept, sort: sp.sort, ...over };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/resources?${p.toString()}`;
  };
  const staff = isStaff(viewer);
  const canCreate = staff || viewer.hasRole("STUDENT");
  const folderScope = folderData.scope as "PERSONAL" | "DEPARTMENT" | "INSTITUTION" | null;
  const canMakeFolder = folderScope === "PERSONAL" ? canCreate : folderScope ? targets.canPublish : false;
  const defaultScope = tab === "department" ? "DEPARTMENT" : tab === "institution" ? "INSTITUTION" : tab === "class" ? "CLASSROOM" : "PERSONAL";
  const filtering = Boolean(sp.q || type || sp.tag || sp.category);

  return (
    <>
      <PageHeader
        title="Library"
        description="Learning materials you've saved, your classes' resources and the shared libraries of your institution."
        actions={
          <>
            {canMakeFolder && folderScope && <NewFolderDialog scope={folderScope} parentId={sp.folder} departmentId={sp.dept} />}
            {canCreate && (
              <NewResourceDialog
                targets={{ ...targets, isStaff: staff }}
                folderId={folderScope && (folderScope === "PERSONAL" || targets.canPublish) ? sp.folder : undefined}
                defaultScope={staff ? defaultScope : "PERSONAL"}
              />
            )}
          </>
        }
      />

      <nav aria-label="Library sections" className="mb-4 flex gap-1 overflow-x-auto border-b">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/resources?tab=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm whitespace-nowrap",
              tab === t.key ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <form method="get" action="/resources" className="mb-5 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto_auto]" role="search">
        <input type="hidden" name="tab" value={tab} />
        {sp.folder && <input type="hidden" name="folder" value={sp.folder} />}
        {sp.class && <input type="hidden" name="class" value={sp.class} />}
        {sp.dept && <input type="hidden" name="dept" value={sp.dept} />}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <label htmlFor="lib-q" className="sr-only">
            Search the library
          </label>
          <input
            id="lib-q"
            name="q"
            defaultValue={sp.q}
            placeholder="Search titles, descriptions, tags and text files"
            className="h-9 w-full rounded-lg border border-input bg-transparent pr-3 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
        <label className="sr-only" htmlFor="lib-type">
          Type
        </label>
        <NativeSelect id="lib-type" name="type" defaultValue={type ?? ""} className="sm:w-40">
          <option value="">All types</option>
          {RESOURCE_TYPES.map((t) => (
            <option key={t} value={t}>
              {RESOURCE_TYPE_LABELS[t]}
            </option>
          ))}
        </NativeSelect>
        <label className="sr-only" htmlFor="lib-cat">
          Category
        </label>
        <NativeSelect id="lib-cat" name="category" defaultValue={sp.category ?? ""} className="sm:w-40">
          <option value="">All categories</option>
          {facets.categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </NativeSelect>
        <label className="sr-only" htmlFor="lib-sort">
          Sort
        </label>
        <NativeSelect id="lib-sort" name="sort" defaultValue={sort} className="sm:w-36">
          <option value="recent">Recently updated</option>
          <option value="title">Title</option>
          <option value="popular">Most opened</option>
        </NativeSelect>
        <Button type="submit" variant="outline">
          Apply
        </Button>
      </form>

      {facets.tags.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5" aria-label="Filter by tag">
          <span className="mr-1 text-xs text-muted-foreground">Tags</span>
          {facets.tags.map((t) => (
            <Link
              key={t}
              href={qs({ tag: sp.tag === t ? undefined : t })}
              aria-current={sp.tag === t ? "true" : undefined}
              className={cn("rounded-full border px-2.5 py-0.5 text-xs", sp.tag === t ? "border-primary/40 bg-primary-soft text-foreground" : "text-muted-foreground hover:bg-accent")}
            >
              {t}
            </Link>
          ))}
        </div>
      )}

      {tab === "class" && classes.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          <Link href={qs({ class: undefined })} className={cn("rounded-full border px-3 py-1 text-xs", !sp.class ? "bg-primary-soft" : "hover:bg-accent")}>
            All classes
          </Link>
          {classes.map((c) => (
            <Link key={c.id} href={qs({ class: c.id })} className={cn("rounded-full border px-3 py-1 text-xs", sp.class === c.id ? "bg-primary-soft" : "hover:bg-accent")}>
              {c.name}
            </Link>
          ))}
        </div>
      )}
      {tab === "department" && departments.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          <Link href={qs({ dept: undefined, folder: undefined })} className={cn("rounded-full border px-3 py-1 text-xs", !sp.dept ? "bg-primary-soft" : "hover:bg-accent")}>
            All departments
          </Link>
          {departments.map((d) => (
            <Link key={d.id} href={qs({ dept: d.id, folder: undefined })} className={cn("rounded-full border px-3 py-1 text-xs", sp.dept === d.id ? "bg-primary-soft" : "hover:bg-accent")}>
              {d.name}
            </Link>
          ))}
        </div>
      )}

      {folderData.scope && (sp.folder || folderData.folders.length > 0) && !filtering && (
        <div className="mb-5 grid gap-3">
          {sp.folder && (
            <nav aria-label="Folder path" className="flex flex-wrap items-center gap-1 text-sm">
              <Link href={qs({ folder: undefined })} className="text-primary hover:underline">
                {tabs.find((t) => t.key === tab)?.label}
              </Link>
              {folderData.trail.map((f, i) => (
                <span key={f.id} className="flex items-center gap-1">
                  <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
                  {i === folderData.trail.length - 1 ? (
                    <span className="font-medium">{f.name}</span>
                  ) : (
                    <Link href={qs({ folder: f.id })} className="text-primary hover:underline">
                      {f.name}
                    </Link>
                  )}
                </span>
              ))}
            </nav>
          )}
          <FolderList
            folders={folderData.folders.map((f) => ({
              id: f.id,
              name: f.name,
              count: f._count.resources,
              canManage: f.ownerId === viewer.user.id || (f.scope !== "PERSONAL" && viewer.can("resources.approve")),
            }))}
            allFolders={folderData.all.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId }))}
            hrefFor={Object.fromEntries(folderData.folders.map((f) => [f.id, qs({ folder: f.id })]))}
          />
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={Library}
          title={filtering ? "No resources match your search" : emptyTitle(tab)}
          description={
            filtering
              ? "Try different words or clear the filters. Scanned documents can't be searched by their text yet."
              : emptyDescription(tab)
          }
          action={
            filtering ? (
              <Link href={`/resources?tab=${tab}`} className="text-sm text-primary hover:underline">
                Clear filters
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((r) => (
            <ResourceCard key={r.id} r={r} />
          ))}
        </ul>
      )}
    </>
  );
}

function emptyTitle(tab: LibraryTab) {
  return {
    mine: "Your library is empty",
    class: "No class resources yet",
    department: "No department resources yet",
    institution: "The institution library is empty",
    favorites: "No favorites yet",
    recent: "Nothing opened recently",
    pending: "Nothing waiting for approval",
  }[tab];
}

function emptyDescription(tab: LibraryTab) {
  return {
    mine: "Save files and links here to keep your materials in one place.",
    class: "Resources your teachers share with your classes will appear here.",
    department: "Teachers can publish materials for their colleagues to reuse.",
    institution: "Approved materials shared with everyone at your institution appear here.",
    favorites: "Star a resource to find it quickly later.",
    recent: "Resources you open will be listed here.",
    pending: "Submissions to shared libraries that need review will appear here.",
  }[tab];
}
