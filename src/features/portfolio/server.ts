import "server-only";
import type { PortfolioVisibility } from "@prisma/client";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";

/**
 * Who may see a student's portfolio items:
 *   the student         → everything
 *   linked guardians    → GUARDIANS, TEACHERS and LINK items
 *   staff               → TEACHERS and LINK items, if they teach the student in a
 *                         class (or hold records.view in the student's institution)
 *   anyone with a link  → only that LINK item, through /p/<token>
 * Returns the visibilities the viewer may see, or null for no access.
 */
export async function portfolioAccess(viewer: Viewer, studentId: string): Promise<{ visibilities: PortfolioVisibility[] | "all"; relation: "self" | "guardian" | "staff" } | null> {
  if (viewer.user.id === studentId) return { visibilities: "all", relation: "self" };
  const guardian = await db.guardianLink.findFirst({ where: { guardianId: viewer.user.id, studentId, status: "ACTIVE" } });
  if (guardian) return { visibilities: ["GUARDIANS", "TEACHERS", "LINK"], relation: "guardian" };
  if (!viewer.institution) return null;
  const studentInInstitution = await db.institutionMembership.findFirst({ where: { userId: studentId, institutionId: viewer.institution.id, role: "STUDENT" } });
  if (!studentInInstitution) return null;
  if (viewer.can("records.view")) return { visibilities: ["TEACHERS", "LINK"], relation: "staff" };
  const sharedClass = await db.classroomMember.findFirst({
    where: {
      userId: viewer.user.id,
      status: "ACTIVE",
      role: { in: ["TEACHER", "CO_TEACHER", "TEACHING_ASSISTANT"] },
      classroom: { deletedAt: null, members: { some: { userId: studentId, role: "STUDENT", status: "ACTIVE" } } },
    },
  });
  return sharedClass ? { visibilities: ["TEACHERS", "LINK"], relation: "staff" } : null;
}

export const VISIBILITY_LABELS: Record<PortfolioVisibility, string> = {
  PRIVATE: "Only me",
  TEACHERS: "My teachers and family",
  GUARDIANS: "My family only",
  LINK: "Anyone with the link",
};
