import "server-only";
import { db } from "../db";
import type { Viewer } from "./viewer";
import { getClassroomAccess } from "./classroom";

/**
 * Decide whether the viewer may read a stored file. A file is readable when
 * the viewer owns it, or when it is attached to something the viewer can see:
 *   post / classwork          → classroom access (students: published work only)
 *   submission version        → the student, their guardians, or classroom staff
 *   feedback attachment       → same as the submission
 *   message                   → conversation participants
 *   resource version          → resource visibility rules
 *   portfolio item            → owner, staff in the institution, guardians, or share link
 */
export async function canReadFile(viewer: Viewer, fileId: string) {
  const file = await db.storedFile.findUnique({
    where: { id: fileId },
    include: {
      attachments: {
        include: {
          post: { select: { classroomId: true, status: true, audienceIds: true, deletedAt: true } },
          classwork: { select: { classroomId: true, status: true, deletedAt: true } },
          submissionVersion: { select: { submission: { select: { studentId: true, classwork: { select: { classroomId: true } } } } } },
          feedbackFor: { select: { studentId: true, returnedAt: true, classwork: { select: { classroomId: true } } } },
          message: { select: { conversation: { select: { participants: { select: { userId: true, leftAt: true } } } } } },
        },
      },
      resourceVersions: { include: { resource: true } },
      portfolioItems: { select: { studentId: true, visibility: true, institutionId: true } },
    },
  });
  if (!file || file.deletedAt) return null;
  if (file.ownerId === viewer.user.id) return file;

  for (const a of file.attachments) {
    if (a.post && !a.post.deletedAt) {
      const access = await getClassroomAccess(viewer, a.post.classroomId);
      if (access && (access.can.staff || (a.post.status === "PUBLISHED" && (a.post.audienceIds.length === 0 || a.post.audienceIds.includes(viewer.user.id) || access.isGuardian)))) return file;
    }
    if (a.classwork && !a.classwork.deletedAt) {
      const access = await getClassroomAccess(viewer, a.classwork.classroomId);
      if (access && (access.can.staff || a.classwork.status === "PUBLISHED")) return file;
    }
    const sub = a.submissionVersion?.submission ?? a.feedbackFor;
    if (sub) {
      if (sub.studentId === viewer.user.id) return file;
      const access = await getClassroomAccess(viewer, sub.classwork.classroomId);
      if (access && (access.can.staff || access.guardianOf.includes(sub.studentId))) return file;
    }
    if (a.message && a.message.conversation.participants.some((p) => p.userId === viewer.user.id && !p.leftAt)) return file;
  }

  for (const v of file.resourceVersions) {
    const r = v.resource;
    if (r.deletedAt || !viewer.institutions.some((i) => i.id === r.institutionId)) continue;
    if (r.ownerId === viewer.user.id) return file;
    if (r.approvalStatus !== "APPROVED") {
      if (viewer.can("resources.approve")) return file;
      continue;
    }
    if (r.scope === "INSTITUTION") return file;
    if (r.scope === "DEPARTMENT" && viewer.hasRole("TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN", "REGISTRAR")) return file;
    if (r.scope === "CLASSROOM" && r.classroomId && (await getClassroomAccess(viewer, r.classroomId))) return file;
  }

  for (const p of file.portfolioItems) {
    if (p.studentId === viewer.user.id) return file;
    if (p.visibility === "TEACHERS" && viewer.institution?.id === p.institutionId && viewer.hasRole("TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN")) return file;
    if (p.visibility === "GUARDIANS" || p.visibility === "TEACHERS") {
      const link = await db.guardianLink.findFirst({ where: { guardianId: viewer.user.id, studentId: p.studentId, status: "ACTIVE" } });
      if (link) return file;
    }
  }
  return null;
}
