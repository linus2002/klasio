import "server-only";
import { db } from "@/server/db";
import { TURNED_IN } from "@/server/work-status";

const DAY = 86400_000;

/** Headline institution metrics — every number is computed from live records. */
export async function institutionOverview(institutionId: string, now = new Date()) {
  const since30 = new Date(now.getTime() - 30 * DAY);
  const since7 = new Date(now.getTime() - 7 * DAY);
  const [roleCounts, activeClasses, enrollment, attendance, departments, announcements, sessionsUsers, activityUsers] = await Promise.all([
    db.institutionMembership.groupBy({ by: ["role"], where: { institutionId, status: "ACTIVE" }, _count: true }),
    db.classroom.count({ where: { institutionId, deletedAt: null, archivedAt: null } }),
    db.enrollment.groupBy({ by: ["status"], where: { institutionId }, _count: true }),
    db.attendanceRecord.groupBy({ by: ["status"], where: { session: { date: { gte: since30 }, classroom: { institutionId } } }, _count: true }),
    db.department.findMany({
      where: { institutionId },
      select: {
        id: true,
        name: true,
        code: true,
        _count: { select: { members: { where: { status: "ACTIVE", role: { in: ["TEACHER", "TEACHING_ASSISTANT"] } } }, subjects: true } },
        subjects: { select: { _count: { select: { classrooms: { where: { deletedAt: null, archivedAt: null } } } } } },
      },
      orderBy: { name: "asc" },
    }),
    db.institutionAnnouncement.findMany({ where: { institutionId }, orderBy: { publishedAt: "desc" }, take: 5 }),
    db.session.findMany({ where: { lastSeenAt: { gte: since7 }, user: { memberships: { some: { institutionId, status: "ACTIVE" } } } }, distinct: ["userId"], select: { userId: true } }),
    db.activityEvent.findMany({ where: { institutionId, createdAt: { gte: since7 } }, distinct: ["userId"], select: { userId: true } }),
  ]);
  const count = (r: string) => roleCounts.find((x) => x.role === r)?._count ?? 0;
  const att = summariseAttendance(attendance);
  const completion = await completionRate({ classroom: { institutionId, deletedAt: null } }, since30, now);
  const activeUsers = new Set([...sessionsUsers.map((s) => s.userId), ...activityUsers.map((a) => a.userId)]).size;
  return {
    students: count("STUDENT"),
    teachers: count("TEACHER"),
    assistants: count("TEACHING_ASSISTANT"),
    parents: count("PARENT"),
    activeClasses,
    enrollment: Object.fromEntries(enrollment.map((e) => [e.status, e._count])) as Record<string, number>,
    attendance: att,
    completion,
    activeUsers,
    departments: departments.map((d) => ({
      id: d.id,
      name: d.name,
      code: d.code,
      staff: d._count.members,
      subjects: d._count.subjects,
      classes: d.subjects.reduce((s, x) => s + x._count.classrooms, 0),
    })),
    announcements,
  };
}

export function summariseAttendance(rows: { status: string; _count: number }[]) {
  const total = rows.reduce((s, r) => s + r._count, 0);
  const get = (s: string) => rows.find((r) => r.status === s)?._count ?? 0;
  const attended = get("PRESENT") + get("LATE");
  return { total, present: get("PRESENT"), late: get("LATE"), absent: get("ABSENT"), excused: get("EXCUSED"), rate: total ? (attended / total) * 100 : null };
}

/**
 * Share of assigned, gradeable work due in the window that was turned in.
 * Denominator counts each (student, item) pair the item was assigned to.
 */
export async function completionRate(where: { classroom: object; classroomId?: string }, since: Date, now: Date) {
  const items = await db.classwork.findMany({
    where: { ...where, deletedAt: null, status: "PUBLISHED", type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION"] }, dueAt: { gte: since, lt: now } },
    select: {
      classroomId: true,
      assignToAll: true,
      _count: { select: { assignees: true, submissions: { where: { status: { in: TURNED_IN } } } } },
    },
  });
  if (!items.length) return { assigned: 0, turnedIn: 0, rate: null as number | null };
  const classIds = Array.from(new Set(items.map((i) => i.classroomId)));
  const studentCounts = await db.classroomMember.groupBy({ by: ["classroomId"], where: { classroomId: { in: classIds }, status: "ACTIVE", role: "STUDENT" }, _count: true });
  let assigned = 0;
  let turnedIn = 0;
  for (const i of items) {
    assigned += i.assignToAll ? (studentCounts.find((s) => s.classroomId === i.classroomId)?._count ?? 0) : i._count.assignees;
    turnedIn += i._count.submissions;
  }
  return { assigned, turnedIn, rate: assigned ? Math.min(100, (turnedIn / assigned) * 100) : null };
}

/** Per-class institutional report rows. */
export async function classReport(institutionId: string, now = new Date()) {
  const since30 = new Date(now.getTime() - 30 * DAY);
  const classes = await db.classroom.findMany({
    where: { institutionId, deletedAt: null, archivedAt: null },
    select: {
      id: true,
      name: true,
      section: true,
      owner: { select: { name: true } },
      subject: { select: { name: true } },
      _count: { select: { members: { where: { status: "ACTIVE", role: "STUDENT" } } } },
    },
    orderBy: { name: "asc" },
  });
  const rows = [];
  for (const c of classes) {
    const [att, graded, engagement, completion] = await Promise.all([
      db.attendanceRecord.groupBy({ by: ["status"], where: { session: { classroomId: c.id, date: { gte: since30 } } }, _count: true }),
      db.submission.findMany({
        where: { returnedAt: { not: null }, grade: { not: null }, classwork: { classroomId: c.id, deletedAt: null, maxPoints: { gt: 0 } } },
        select: { grade: true, classwork: { select: { maxPoints: true } } },
      }),
      db.activityEvent.count({ where: { classroomId: c.id, createdAt: { gte: since30 } } }),
      completionRate({ classroom: { institutionId }, classroomId: c.id }, since30, now),
    ]);
    const pcts = graded.map((g) => (g.grade! / g.classwork.maxPoints!) * 100);
    rows.push({
      id: c.id,
      name: c.name,
      section: c.section,
      teacher: c.owner.name,
      subject: c.subject?.name ?? null,
      students: c._count.members,
      attendanceRate: summariseAttendance(att).rate,
      averageGrade: pcts.length ? pcts.reduce((s, x) => s + x, 0) / pcts.length : null,
      gradedCount: pcts.length,
      completionRate: completion.rate,
      engagement,
    });
  }
  return rows;
}

export async function enrollmentStats(institutionId: string) {
  const [byStatus, bySection, byProgram] = await Promise.all([
    db.enrollment.groupBy({ by: ["status"], where: { institutionId }, _count: true }),
    db.enrollment.groupBy({ by: ["sectionId"], where: { institutionId, status: "APPROVED" }, _count: true }),
    db.enrollment.groupBy({ by: ["programId"], where: { institutionId, status: "APPROVED" }, _count: true }),
  ]);
  const [sections, programs] = await Promise.all([
    db.section.findMany({ where: { institutionId }, select: { id: true, name: true, capacity: true } }),
    db.program.findMany({ where: { institutionId }, select: { id: true, name: true } }),
  ]);
  return {
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])) as Record<string, number>,
    bySection: bySection.map((s) => ({ name: sections.find((x) => x.id === s.sectionId)?.name ?? "No section", capacity: sections.find((x) => x.id === s.sectionId)?.capacity ?? null, count: s._count })),
    byProgram: byProgram.map((p) => ({ name: programs.find((x) => x.id === p.programId)?.name ?? "No program", count: p._count })),
  };
}
