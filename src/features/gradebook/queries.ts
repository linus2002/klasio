import "server-only";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";
import { attendanceRate } from "./calc";
import { attendanceCounts, guardianChildren, loadGradebook } from "./server";

/**
 * Decide whose grades the viewer is looking at on /grades and report cards.
 *   student            → themselves
 *   guardian           → a linked child (?student=, defaults to the first)
 *   records.view staff → any student in the active institution (?student=)
 * Returns null when the viewer has nobody they may view.
 */
export async function resolveReportTarget(viewer: Viewer, requested?: string) {
  const children = await guardianChildren(viewer.user.id);
  const isStudent = viewer.roles.includes("STUDENT");
  if (requested && requested !== viewer.user.id) {
    if (children.some((c) => c.id === requested)) return { studentId: requested, children, mode: "guardian" as const };
    if ((viewer.can("records.view") || viewer.isSystemAdmin) && viewer.institution) {
      const member = await db.institutionMembership.findFirst({ where: { userId: requested, institutionId: viewer.institution.id, role: "STUDENT" } });
      if (member) return { studentId: requested, children, mode: "staff" as const };
    }
    return null;
  }
  if (isStudent) return { studentId: viewer.user.id, children, mode: "self" as const };
  if (children[0]) return { studentId: children[0].id, children, mode: "guardian" as const };
  return null;
}

/** One student's standing across every class they're enrolled in. */
export async function studentReport(studentId: string, institutionId: string | null) {
  const student = await db.user.findUniqueOrThrow({
    where: { id: studentId },
    select: { id: true, name: true, memberships: { where: { role: "STUDENT", ...(institutionId ? { institutionId } : {}) }, select: { externalId: true, institution: { select: { name: true } } } } },
  });
  const memberships = await db.classroomMember.findMany({
    where: {
      userId: studentId,
      role: "STUDENT",
      status: "ACTIVE",
      classroom: { deletedAt: null, ...(institutionId ? { institutionId } : {}) },
    },
    select: { classroom: { select: { id: true, name: true, section: true, archivedAt: true, coverColor: true } } },
    orderBy: { classroom: { name: "asc" } },
  });
  const classes = [];
  for (const m of memberships) {
    const gb = await loadGradebook(m.classroom.id, { studentIds: [studentId], staff: false });
    const row = gb.rows[0];
    const counts = (await attendanceCounts(m.classroom.id, [studentId])).get(studentId) ?? null;
    classes.push({
      id: m.classroom.id,
      name: m.classroom.name,
      section: m.classroom.section,
      coverColor: m.classroom.coverColor,
      archived: Boolean(m.classroom.archivedAt),
      teacher: gb.classroom.teacher,
      term: gb.classroom.term,
      method: gb.settings.gradingMethod,
      percent: row?.result.percent ?? null,
      descriptor: row?.descriptor ?? null,
      categories: row?.result.categories ?? [],
      missing: row?.missing.length ?? 0,
      graded: row ? gb.columns.filter((c) => row.cells[c.id]?.returned).length : 0,
      trend: row?.trend ?? [],
      attendance: counts ? { ...counts, rate: attendanceRate(counts) } : null,
    });
  }
  return {
    student: { id: student.id, name: student.name, externalId: student.memberships[0]?.externalId ?? null, institution: student.memberships[0]?.institution.name ?? null },
    classes,
  };
}
