import "server-only";
import { cache } from "react";
import { notFound as nextNotFound } from "next/navigation";
import type { ClassRole } from "@prisma/client";
import { db } from "../db";
import { forbidden, notFound } from "../errors";
import type { Viewer } from "./viewer";
import { readClassroomSettings } from "@/config/policies";

export type ClassroomAccess = Awaited<ReturnType<typeof resolveAccess>> & {};

/**
 * Resolve what the viewer may do in a classroom. All classroom pages and
 * actions call this on the server — the client never decides access.
 *
 * Ability matrix:
 *   teacher / co-teacher  → everything (owner additionally transfers ownership / deletes)
 *   teaching assistant    → view, grade, give feedback, moderate, manage materials
 *   student               → view, participate, submit
 *   guardian              → read-only view of announcements and their own child's work
 *   admin with classrooms.oversee → manage (institutional oversight)
 */
const resolveAccess = cache(async (viewerId: string, isSystemAdmin: boolean, overseeInstitutionId: string | null, institutionIds: string[], classroomId: string) => {
  const classroom = await db.classroom.findFirst({
    where: { id: classroomId, deletedAt: null },
    include: {
      members: { where: { userId: viewerId, status: "ACTIVE" }, select: { role: true } },
      subject: { select: { id: true, name: true, code: true } },
    },
  });
  if (!classroom) return null;
  const memberRole: ClassRole | null = classroom.members[0]?.role ?? null;
  const inInstitution = institutionIds.includes(classroom.institutionId) || isSystemAdmin;
  if (!inInstitution) return null;

  let guardianOf: string[] = [];
  if (!memberRole) {
    const links = await db.guardianLink.findMany({
      where: {
        guardianId: viewerId,
        status: "ACTIVE",
        student: { classroomMembers: { some: { classroomId, status: "ACTIVE", role: "STUDENT" } } },
      },
      select: { studentId: true },
    });
    guardianOf = links.map((l) => l.studentId);
  }

  const isOwner = classroom.ownerId === viewerId;
  const isTeacher = memberRole === "TEACHER" || memberRole === "CO_TEACHER";
  const isTA = memberRole === "TEACHING_ASSISTANT";
  const isStudent = memberRole === "STUDENT";
  const isGuardian = guardianOf.length > 0;
  const isOverseer = !memberRole && overseeInstitutionId === classroom.institutionId;

  if (!memberRole && !isGuardian && !isOverseer) return null;

  const settings = readClassroomSettings(classroom.settings);
  const archived = Boolean(classroom.archivedAt);
  const manage = isTeacher || isOverseer;
  return {
    classroom,
    settings,
    role: memberRole,
    isOwner,
    isTeacher,
    isTA,
    isStudent,
    isGuardian,
    isOverseer,
    guardianOf,
    archived,
    can: {
      view: true,
      manage: manage,
      teach: (isTeacher || isOverseer) && !archived,
      grade: isTeacher || isTA || isOverseer,
      moderate: isTeacher || isTA || isOverseer,
      manageMaterials: (isTeacher || isTA) && !archived,
      post: !archived && (isTeacher || isTA || (isStudent && settings.studentPosting === "all")),
      comment: !archived && (isTeacher || isTA || (isStudent && settings.studentPosting !== "teachers_only")),
      submit: isStudent && !archived,
      takeAttendance: (isTeacher || isTA) && !archived,
      seeRoster: !isGuardian,
      staff: isTeacher || isTA || isOverseer,
    },
  };
});

function args(viewer: Viewer, classroomId: string) {
  const oversee = viewer.institution && (viewer.can("classrooms.oversee") || viewer.isSystemAdmin) ? viewer.institution.id : null;
  return [viewer.user.id, viewer.isSystemAdmin, oversee, viewer.institutions.map((i) => i.id), classroomId] as const;
}

export async function getClassroomAccess(viewer: Viewer, classroomId: string) {
  return resolveAccess(...args(viewer, classroomId));
}

/** For pages — renders the 404 page when the viewer has no access. */
export async function requireClassroomPage(viewer: Viewer, classroomId: string) {
  const access = await getClassroomAccess(viewer, classroomId);
  if (!access) nextNotFound();
  return access;
}

type Ability = keyof NonNullable<Awaited<ReturnType<typeof resolveAccess>>>["can"];

/** For actions — throws AppError when access or the specific ability is missing. */
export async function requireClassroomAbility(viewer: Viewer, classroomId: string, ability: Ability) {
  const access = await getClassroomAccess(viewer, classroomId);
  if (!access) throw notFound("Classroom not found.");
  if (!access.can[ability]) throw forbidden();
  return access;
}

/** IDs of students the viewer is allowed to see records for inside a classroom. */
export function visibleStudentFilter(access: NonNullable<Awaited<ReturnType<typeof getClassroomAccess>>>, viewerId: string) {
  if (access.can.staff) return undefined; // all students
  if (access.isGuardian) return access.guardianOf;
  return [viewerId];
}
