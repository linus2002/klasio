import "server-only";
import type { Prisma, Resource, ResourceType } from "@prisma/client";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";

/**
 * Resource visibility (kept consistent with canReadFile in src/server/authz/files.ts):
 *   owner                 → always
 *   PERSONAL              → owner only
 *   CLASSROOM             → members of that classroom (students, staff, guardians of enrolled students)
 *   DEPARTMENT            → staff of the institution (teachers, TAs, registrars, admins), once approved
 *   INSTITUTION           → every member of the institution, once approved
 *   PENDING / REJECTED    → owner and approvers (resources.approve) only
 * Department collections are visible to all institution staff so teachers can
 * borrow across departments; the department is used for grouping/filtering.
 */
export const STAFF_ROLES = ["TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN", "REGISTRAR"] as const;

export function isStaff(viewer: Viewer) {
  return viewer.hasRole(...STAFF_ROLES);
}

export async function viewerClassroomIds(viewer: Viewer, opts: { teachingOnly?: boolean } = {}) {
  if (!viewer.institution) return [];
  const rows = await db.classroomMember.findMany({
    where: {
      userId: viewer.user.id,
      status: "ACTIVE",
      classroom: { institutionId: viewer.institution.id, deletedAt: null },
      ...(opts.teachingOnly ? { role: { in: ["TEACHER", "CO_TEACHER", "TEACHING_ASSISTANT"] } } : {}),
    },
    select: { classroomId: true },
  });
  const ids = rows.map((r) => r.classroomId);
  if (!opts.teachingOnly && viewer.hasRole("PARENT")) {
    const kids = await db.guardianLink.findMany({ where: { guardianId: viewer.user.id, status: "ACTIVE" }, select: { studentId: true } });
    if (kids.length) {
      const kidClasses = await db.classroomMember.findMany({
        where: { userId: { in: kids.map((k) => k.studentId) }, status: "ACTIVE", role: "STUDENT", classroom: { institutionId: viewer.institution.id } },
        select: { classroomId: true },
      });
      ids.push(...kidClasses.map((k) => k.classroomId));
    }
  }
  return Array.from(new Set(ids));
}

/** Prisma filter for every resource the viewer can see in the active institution. */
export async function visibleResourceWhere(viewer: Viewer): Promise<Prisma.ResourceWhereInput> {
  const institutionId = viewer.institution!.id;
  const classIds = await viewerClassroomIds(viewer);
  const or: Prisma.ResourceWhereInput[] = [
    { ownerId: viewer.user.id },
    { scope: "INSTITUTION", approvalStatus: "APPROVED" },
    { scope: "CLASSROOM", classroomId: { in: classIds }, approvalStatus: "APPROVED" },
  ];
  if (isStaff(viewer)) or.push({ scope: "DEPARTMENT", approvalStatus: "APPROVED" });
  if (viewer.can("resources.approve")) or.push({ scope: { in: ["DEPARTMENT", "INSTITUTION"] }, approvalStatus: { in: ["PENDING", "REJECTED"] } });
  return { institutionId, deletedAt: null, OR: or };
}

export async function canViewResource(viewer: Viewer, r: Pick<Resource, "id" | "institutionId" | "ownerId" | "scope" | "classroomId" | "approvalStatus" | "deletedAt">) {
  if (r.deletedAt || r.institutionId !== viewer.institution?.id) return false;
  if (r.ownerId === viewer.user.id) return true;
  if (r.approvalStatus !== "APPROVED") return viewer.can("resources.approve") && r.scope !== "PERSONAL" && r.scope !== "CLASSROOM";
  if (r.scope === "INSTITUTION") return true;
  if (r.scope === "DEPARTMENT") return isStaff(viewer);
  if (r.scope === "CLASSROOM" && r.classroomId) return Boolean(await getClassroomAccess(viewer, r.classroomId));
  return false;
}

/** Owners, class staff (for class resources) and approvers (for shared libraries) may manage a resource. */
export async function canManageResource(viewer: Viewer, r: Pick<Resource, "ownerId" | "scope" | "classroomId" | "institutionId">) {
  if (r.institutionId !== viewer.institution?.id) return false;
  if (r.ownerId === viewer.user.id) return true;
  if ((r.scope === "DEPARTMENT" || r.scope === "INSTITUTION") && viewer.can("resources.approve")) return true;
  if (r.scope === "CLASSROOM" && r.classroomId) {
    const access = await getClassroomAccess(viewer, r.classroomId);
    return Boolean(access?.can.manageMaterials);
  }
  return false;
}

export function detectType(mime: string | null | undefined, name?: string): ResourceType {
  const m = mime ?? "";
  if (m.startsWith("image/")) return "IMAGE";
  if (m.startsWith("video/")) return "VIDEO";
  if (m.startsWith("audio/")) return "AUDIO";
  if (m === "application/epub+zip") return "EBOOK";
  if (m.includes("presentation") || m.includes("powerpoint")) return "PRESENTATION";
  if (m.includes("spreadsheet") || m.includes("excel") || m === "text/csv") return "SPREADSHEET";
  if (m === "application/pdf" || m.includes("word") || m.includes("opendocument.text") || m.startsWith("text/")) return "DOCUMENT";
  if (name && /\.(pdf|docx?|txt|md)$/i.test(name)) return "DOCUMENT";
  return "OTHER";
}

export function linkType(url: string): ResourceType {
  return /youtube\.com|youtu\.be|vimeo\.com|\.(mp4|webm)(\?|$)/i.test(url) ? "VIDEO" : "LINK";
}

/** Build searchable text from metadata and any extracted file text (text files only — OCR is not implemented). */
export function buildSearchText(parts: (string | null | undefined)[]) {
  return parts.filter(Boolean).join("\n").slice(0, 200_000);
}

/** Recompute Resource.searchText from its metadata and the current version's file. */
export async function refreshSearchText(resourceId: string) {
  const r = await db.resource.findUnique({
    where: { id: resourceId },
    include: { versions: { orderBy: { version: "desc" }, take: 1, include: { file: { select: { originalName: true, extractedText: true } } } } },
  });
  if (!r) return;
  const file = r.versions[0]?.file;
  await db.resource.update({
    where: { id: resourceId },
    data: { searchText: buildSearchText([r.title, r.description, r.tags.join(" "), r.category, file?.originalName, file?.extractedText]) },
  });
}

/** Resolve the department folder/collection scope for a viewer (used when publishing). */
export async function validateScopeTarget(
  viewer: Viewer,
  scope: "PERSONAL" | "CLASSROOM" | "DEPARTMENT" | "INSTITUTION",
  classroomId?: string,
  departmentId?: string,
) {
  const institutionId = viewer.institution!.id;
  if (scope === "CLASSROOM") {
    if (!classroomId) return { error: "Choose a class." } as const;
    const access = await getClassroomAccess(viewer, classroomId);
    if (!access?.can.manageMaterials) return { error: "You can only share to classes you teach." } as const;
    return { classroomId, departmentId: null } as const;
  }
  if (scope === "DEPARTMENT") {
    if (!viewer.can("resources.publish") && !viewer.isSystemAdmin) return { error: "You don't have permission to publish to department libraries." } as const;
    if (!departmentId) return { error: "Choose a department." } as const;
    const dep = await db.department.findFirst({ where: { id: departmentId, institutionId } });
    if (!dep) return { error: "That department doesn't exist." } as const;
    return { classroomId: null, departmentId } as const;
  }
  if (scope === "INSTITUTION") {
    if (!viewer.can("resources.publish") && !viewer.isSystemAdmin) return { error: "You don't have permission to publish to the institution library." } as const;
    return { classroomId: null, departmentId: departmentId ?? null } as const;
  }
  return { classroomId: null, departmentId: null } as const;
}
