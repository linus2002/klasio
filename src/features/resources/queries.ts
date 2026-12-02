import "server-only";
import type { Prisma, ResourceType } from "@prisma/client";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";
import { isStaff, viewerClassroomIds, visibleResourceWhere } from "./server";

export const TABS = ["mine", "class", "department", "institution", "favorites", "recent", "pending"] as const;
export type LibraryTab = (typeof TABS)[number];

export type LibraryFilters = {
  tab: LibraryTab;
  q?: string;
  type?: ResourceType;
  tag?: string;
  category?: string;
  folderId?: string;
  classroomId?: string;
  departmentId?: string;
  sort?: "recent" | "title" | "popular";
};

export function availableTabs(viewer: Viewer): { key: LibraryTab; label: string }[] {
  const tabs: { key: LibraryTab; label: string }[] = [
    { key: "mine", label: "My library" },
    { key: "class", label: "Class resources" },
  ];
  if (isStaff(viewer)) tabs.push({ key: "department", label: "Departments" });
  tabs.push({ key: "institution", label: "Institution library" }, { key: "favorites", label: "Favorites" }, { key: "recent", label: "Recently opened" });
  if (viewer.can("resources.approve")) tabs.push({ key: "pending", label: "Pending approval" });
  return tabs;
}

const listInclude = {
  owner: { select: { id: true, name: true } },
  classroom: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
  versions: { orderBy: { version: "desc" }, take: 1, select: { version: true, file: { select: { id: true, mimeType: true, size: true, originalName: true } } } },
  _count: { select: { accesses: true, favorites: true } },
} satisfies Prisma.ResourceInclude;

export async function listResources(viewer: Viewer, f: LibraryFilters) {
  const visible = await visibleResourceWhere(viewer);
  const and: Prisma.ResourceWhereInput[] = [visible];

  if (f.tab === "mine") and.push({ ownerId: viewer.user.id, scope: "PERSONAL" });
  if (f.tab === "class") {
    const ids = await viewerClassroomIds(viewer);
    and.push({ scope: "CLASSROOM", classroomId: f.classroomId && ids.includes(f.classroomId) ? f.classroomId : { in: ids } });
  }
  if (f.tab === "department") and.push({ scope: "DEPARTMENT", ...(f.departmentId ? { departmentId: f.departmentId } : {}) });
  if (f.tab === "institution") and.push({ scope: "INSTITUTION", approvalStatus: "APPROVED" });
  if (f.tab === "favorites") and.push({ favorites: { some: { userId: viewer.user.id } } });
  if (f.tab === "pending") and.push({ approvalStatus: "PENDING", scope: { in: ["DEPARTMENT", "INSTITUTION"] } });
  if (f.tab === "recent") and.push({ accesses: { some: { userId: viewer.user.id } } });

  // Folders only narrow the libraries that have them (personal, department, institution).
  if (f.folderId && (f.tab === "mine" || f.tab === "department" || f.tab === "institution")) and.push({ folderId: f.folderId });
  else if (!f.q && (f.tab === "mine" || f.tab === "institution" || (f.tab === "department" && !f.departmentId)) && !f.type && !f.tag && !f.category) {
    // At the library root, show resources that aren't inside a folder.
    and.push({ folderId: null });
  }

  if (f.type) and.push({ type: f.type });
  if (f.tag) and.push({ tags: { has: f.tag.toLowerCase() } });
  if (f.category) and.push({ category: f.category });
  if (f.q) {
    const q = f.q.trim();
    // searchText includes title, description, tags, category, file name and extracted text
    // from plain-text uploads. OCR for scanned PDFs/images is not implemented.
    and.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { tags: { has: q.toLowerCase() } },
        { searchText: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  const orderBy: Prisma.ResourceOrderByWithRelationInput[] =
    f.sort === "title" ? [{ title: "asc" }] : f.sort === "popular" ? [{ accesses: { _count: "desc" } }, { updatedAt: "desc" }] : [{ updatedAt: "desc" }];

  let rows = await db.resource.findMany({ where: { AND: and }, include: listInclude, orderBy, take: 200 });

  if (f.tab === "recent") {
    const recent = await db.resourceAccess.groupBy({
      by: ["resourceId"],
      where: { userId: viewer.user.id, resourceId: { in: rows.map((r) => r.id) } },
      _max: { createdAt: true },
    });
    const last = new Map(recent.map((r) => [r.resourceId, r._max.createdAt?.getTime() ?? 0]));
    rows = rows.sort((a, b) => (last.get(b.id) ?? 0) - (last.get(a.id) ?? 0)).slice(0, 30);
  }

  const favs = new Set(
    (await db.resourceFavorite.findMany({ where: { userId: viewer.user.id, resourceId: { in: rows.map((r) => r.id) } }, select: { resourceId: true } })).map((x) => x.resourceId),
  );
  return rows.map((r) => ({ ...r, favorite: favs.has(r.id), latest: r.versions[0] ?? null }));
}

export type ResourceListItem = Awaited<ReturnType<typeof listResources>>[number];

/** Folders for the current library + breadcrumb trail for the active folder. */
export async function libraryFolders(viewer: Viewer, tab: LibraryTab, folderId?: string, departmentId?: string) {
  const scope = tab === "mine" ? "PERSONAL" : tab === "department" ? "DEPARTMENT" : tab === "institution" ? "INSTITUTION" : null;
  if (!scope) return { folders: [], trail: [], all: [], scope: null };
  if (scope === "DEPARTMENT" && !isStaff(viewer)) return { folders: [], trail: [], all: [], scope: null };
  const base: Prisma.ResourceFolderWhereInput = {
    institutionId: viewer.institution!.id,
    scope,
    ...(scope === "PERSONAL" ? { ownerId: viewer.user.id } : {}),
    ...(scope === "DEPARTMENT" && departmentId ? { departmentId } : {}),
  };
  const all = await db.resourceFolder.findMany({ where: base, orderBy: { name: "asc" }, include: { _count: { select: { resources: { where: { deletedAt: null } } } } } });
  const folders = all.filter((x) => (x.parentId ?? null) === (folderId ?? null));
  const trail: { id: string; name: string }[] = [];
  let cursor = folderId ? all.find((x) => x.id === folderId) : undefined;
  while (cursor) {
    trail.unshift({ id: cursor.id, name: cursor.name });
    const parentId = cursor.parentId;
    cursor = parentId ? all.find((x) => x.id === parentId) : undefined;
  }
  return { folders, trail, all, scope };
}

export async function libraryFacets(viewer: Viewer) {
  const visible = await visibleResourceWhere(viewer);
  const rows = await db.resource.findMany({ where: visible, select: { tags: true, category: true }, take: 1000 });
  const tags = new Map<string, number>();
  const categories = new Set<string>();
  for (const r of rows) {
    r.tags.forEach((t) => tags.set(t, (tags.get(t) ?? 0) + 1));
    if (r.category) categories.add(r.category);
  }
  return {
    tags: Array.from(tags.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(([t]) => t),
    categories: Array.from(categories).sort(),
  };
}

export async function publishTargets(viewer: Viewer) {
  const teachIds = await viewerClassroomIds(viewer, { teachingOnly: true });
  const [classes, departments] = await Promise.all([
    db.classroom.findMany({ where: { id: { in: teachIds }, archivedAt: null }, select: { id: true, name: true, section: true }, orderBy: { name: "asc" } }),
    db.department.findMany({ where: { institutionId: viewer.institution!.id }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return { classes, departments, canPublish: viewer.can("resources.publish") || viewer.isSystemAdmin };
}

export async function getResourceDetail(id: string, viewerId: string) {
  return db.resource.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true } },
      classroom: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      folder: { select: { id: true, name: true } },
      versions: {
        orderBy: { version: "desc" },
        include: { file: { select: { id: true, originalName: true, mimeType: true, size: true } } },
      },
      favorites: { where: { userId: viewerId }, select: { id: true } },
    },
  });
}

/** Usage analytics for owners/approvers: views, downloads and unique users over the last 90 days. */
export async function resourceUsage(resourceId: string) {
  const since = new Date(Date.now() - 90 * 86400_000);
  const rows = await db.resourceAccess.findMany({ where: { resourceId, createdAt: { gte: since } }, select: { action: true, userId: true, createdAt: true } });
  const weeks: { label: string; value: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const start = new Date(Date.now() - (i + 1) * 7 * 86400_000);
    const end = new Date(Date.now() - i * 7 * 86400_000);
    weeks.push({
      label: `${start.getMonth() + 1}/${start.getDate()}`,
      value: rows.filter((r) => r.action === "view" && r.createdAt >= start && r.createdAt < end).length,
    });
  }
  return {
    views: rows.filter((r) => r.action === "view").length,
    downloads: rows.filter((r) => r.action === "download").length,
    uniqueUsers: new Set(rows.map((r) => r.userId)).size,
    favorites: await db.resourceFavorite.count({ where: { resourceId } }),
    weeks,
  };
}
