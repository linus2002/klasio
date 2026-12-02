import "server-only";
import type { InstitutionRole } from "@prisma/client";
import { db } from "@/server/db";
import { forbidden, notFound } from "@/server/errors";
import type { Viewer } from "@/server/authz/viewer";

const STAFF_ROLES: InstitutionRole[] = ["INSTITUTION_ADMIN", "REGISTRAR", "TEACHER", "TEACHING_ASSISTANT"];

export function isStaffViewer(viewer: Viewer) {
  return viewer.hasRole(...STAFF_ROLES) || viewer.can("messaging.staff");
}

/**
 * Who may the viewer start a conversation with? (single source of truth)
 *
 *  • Nobody can message across institutions — targets must be active members
 *    of the viewer's active institution.
 *  • Staff (admins, registrars, teachers, TAs, or the messaging.staff
 *    permission) may message anyone in the institution.
 *  • Students may message the teachers and TAs of classes they're enrolled in,
 *    and classmates only when the institution enables student-to-student
 *    messaging.
 *  • Parents may message institution admins/registrars, and — when parent–
 *    teacher messaging is enabled — the teachers and TAs of their linked
 *    children's classes.
 *
 * Returns "all" (every institution member) or an explicit set of user IDs.
 */
export async function messageableUserIds(viewer: Viewer): Promise<"all" | Set<string>> {
  if (!viewer.institution) return new Set();
  if (isStaffViewer(viewer)) return "all";
  const institutionId = viewer.institution.id;
  const allowed = new Set<string>();

  if (viewer.hasRole("STUDENT")) {
    const classes = await db.classroomMember.findMany({
      where: { userId: viewer.user.id, role: "STUDENT", status: "ACTIVE", classroom: { institutionId, deletedAt: null } },
      select: { classroomId: true },
    });
    const ids = classes.map((c) => c.classroomId);
    const roles = viewer.policy.studentToStudentMessaging ? undefined : { in: ["TEACHER", "CO_TEACHER", "TEACHING_ASSISTANT"] as ("TEACHER" | "CO_TEACHER" | "TEACHING_ASSISTANT")[] };
    const people = await db.classroomMember.findMany({ where: { classroomId: { in: ids }, status: "ACTIVE", ...(roles ? { role: roles } : {}) }, select: { userId: true } });
    people.forEach((p) => allowed.add(p.userId));
  }

  if (viewer.hasRole("PARENT")) {
    const admins = await db.institutionMembership.findMany({ where: { institutionId, status: "ACTIVE", role: { in: ["INSTITUTION_ADMIN", "REGISTRAR"] } }, select: { userId: true } });
    admins.forEach((a) => allowed.add(a.userId));
    if (viewer.policy.parentTeacherMessaging) {
      const links = await db.guardianLink.findMany({ where: { guardianId: viewer.user.id, status: "ACTIVE", institutionId }, select: { studentId: true } });
      const staff = await db.classroomMember.findMany({
        where: {
          status: "ACTIVE",
          role: { in: ["TEACHER", "CO_TEACHER", "TEACHING_ASSISTANT"] },
          classroom: { institutionId, deletedAt: null, members: { some: { userId: { in: links.map((l) => l.studentId) }, role: "STUDENT", status: "ACTIVE" } } },
        },
        select: { userId: true },
      });
      staff.forEach((s) => allowed.add(s.userId));
    }
  }
  allowed.delete(viewer.user.id);
  return allowed;
}

export async function canMessage(viewer: Viewer, targetUserId: string) {
  if (!viewer.institution || targetUserId === viewer.user.id) return false;
  const member = await db.institutionMembership.findFirst({ where: { userId: targetUserId, institutionId: viewer.institution.id, status: "ACTIVE", user: { deletedAt: null } } });
  if (!member) return false;
  const allowed = await messageableUserIds(viewer);
  return allowed === "all" || allowed.has(targetUserId);
}

/**
 * Minor protection (institution policy `minorProtections`): any conversation
 * that includes a student must also include at least one staff member, so
 * student-only group chats can't be created on the platform. Direct
 * student↔staff conversations satisfy the rule automatically.
 */
export async function assertMinorProtection(institutionId: string, participantIds: string[], enabled: boolean) {
  if (!enabled) return;
  const memberships = await db.institutionMembership.findMany({
    where: { institutionId, userId: { in: participantIds }, status: "ACTIVE" },
    select: { userId: true, role: true },
  });
  const hasStudent = memberships.some((m) => m.role === "STUDENT");
  const hasStaff = memberships.some((m) => STAFF_ROLES.includes(m.role));
  if (hasStudent && !hasStaff) throw forbidden("Conversations that include students must include a teacher or staff member.");
}

/** Load a conversation the viewer currently participates in. */
export async function requireParticipant(viewer: Viewer, conversationId: string) {
  const conversation = await db.conversation.findUnique({
    where: { id: conversationId },
    include: { participants: { include: { user: { select: { id: true, name: true } } } } },
  });
  const me = conversation?.participants.find((p) => p.userId === viewer.user.id && !p.leftAt);
  if (!conversation || !me) throw notFound("Conversation not found.");
  return { conversation, me };
}

/** Users the viewer may start a conversation with, optionally filtered by name or email. */
export async function searchRecipients(viewer: Viewer, q: string, take = 20) {
  if (!viewer.institution) return [];
  const allowed = await messageableUserIds(viewer);
  const rows = await db.institutionMembership.findMany({
    where: {
      institutionId: viewer.institution.id,
      status: "ACTIVE",
      userId: allowed === "all" ? { not: viewer.user.id } : { in: Array.from(allowed) },
      user: { deletedAt: null, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {}) },
    },
    select: { role: true, user: { select: { id: true, name: true, email: true } } },
    orderBy: { user: { name: "asc" } },
    take: take * 3,
  });
  const byUser = new Map<string, { id: string; name: string; email: string; roles: InstitutionRole[] }>();
  for (const r of rows) {
    const e = byUser.get(r.user.id) ?? { ...r.user, roles: [] };
    e.roles.push(r.role);
    byUser.set(r.user.id, e);
  }
  return Array.from(byUser.values()).slice(0, take);
}
