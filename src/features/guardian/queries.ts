import "server-only";
import { db } from "@/server/db";
import { effectiveStatus, TURNED_IN } from "@/server/work-status";
import { studentReport } from "@/features/gradebook/queries";

/** Active guardian links for a viewer — the only students they may see. */
export async function linkedChildren(guardianId: string) {
  const links = await db.guardianLink.findMany({
    where: { guardianId, status: "ACTIVE", student: { deletedAt: null }, institution: { deletedAt: null } },
    select: { relationship: true, institutionId: true, institution: { select: { name: true } }, student: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return links;
}

export async function childLink(guardianId: string, studentId: string) {
  return db.guardianLink.findFirst({
    where: { guardianId, studentId, status: "ACTIVE", student: { deletedAt: null } },
    select: { relationship: true, institutionId: true, institution: { select: { name: true, settings: true } }, student: { select: { id: true, name: true } } },
  });
}

async function childClassIds(studentId: string, institutionId: string) {
  const rows = await db.classroomMember.findMany({
    where: { userId: studentId, role: "STUDENT", status: "ACTIVE", classroom: { institutionId, deletedAt: null } },
    select: { classroomId: true },
  });
  return rows.map((r) => r.classroomId);
}

/** Upcoming and missing work for one student (assigned to them, published). */
export async function childWork(studentId: string, institutionId: string) {
  const classIds = await childClassIds(studentId, institutionId);
  const now = new Date();
  const work = classIds.length
    ? await db.classwork.findMany({
        where: {
          classroomId: { in: classIds },
          deletedAt: null,
          status: "PUBLISHED",
          type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION"] },
          dueAt: { gte: new Date(now.getTime() - 120 * 86400_000), lte: new Date(now.getTime() + 21 * 86400_000) },
          OR: [{ assignToAll: true }, { assignees: { some: { userId: studentId } } }],
        },
        select: {
          id: true,
          title: true,
          type: true,
          dueAt: true,
          classroom: { select: { id: true, name: true } },
          submissions: { where: { studentId }, select: { status: true, submittedAt: true } },
        },
        orderBy: { dueAt: "asc" },
      })
    : [];
  const upcoming = work.filter((w) => w.dueAt! >= now && !TURNED_IN.includes(w.submissions[0]?.status ?? "ASSIGNED"));
  const missing = work.filter((w) => effectiveStatus(w.submissions[0] ?? null, w, now) === "MISSING");
  const exams = classIds.length
    ? await db.calendarEvent.findMany({
        where: { classroomId: { in: classIds }, type: "EXAM", startsAt: { gte: now, lte: new Date(now.getTime() + 45 * 86400_000) } },
        select: { id: true, title: true, startsAt: true, location: true, classroom: { select: { name: true } } },
        orderBy: { startsAt: "asc" },
        take: 10,
      })
    : [];
  return { upcoming, missing, exams };
}

export async function childAttendance(studentId: string, institutionId: string) {
  const since = new Date(Date.now() - 60 * 86400_000);
  const records = await db.attendanceRecord.findMany({
    where: { studentId, session: { classroom: { institutionId, deletedAt: null } } },
    select: { status: true, note: true, session: { select: { date: true, classroom: { select: { name: true } } } } },
    orderBy: { session: { date: "desc" } },
    take: 400,
  });
  const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
  for (const r of records) counts[r.status]++;
  const total = records.length;
  // Present + late count as attended; excused sessions are left out of the rate.
  const considered = total - counts.EXCUSED;
  const rate = considered > 0 ? Math.round(((counts.PRESENT + counts.LATE) / considered) * 1000) / 10 : null;
  const recent = records.filter((r) => r.session.date >= since && (r.status === "ABSENT" || r.status === "LATE")).slice(0, 10);
  return { counts, total, rate, recent };
}

export async function childAnnouncements(studentId: string, institutionId: string) {
  const classIds = await childClassIds(studentId, institutionId);
  if (!classIds.length) return [];
  return db.post.findMany({
    where: {
      classroomId: { in: classIds },
      type: "ANNOUNCEMENT",
      status: "PUBLISHED",
      deletedAt: null,
      OR: [{ audienceIds: { isEmpty: true } }, { audienceIds: { has: studentId } }],
    },
    select: { id: true, body: true, publishedAt: true, classroom: { select: { id: true, name: true } }, author: { select: { name: true } } },
    orderBy: { publishedAt: "desc" },
    take: 8,
  });
}

export async function childTeachers(studentId: string, institutionId: string) {
  const classIds = await childClassIds(studentId, institutionId);
  if (!classIds.length) return [];
  const staff = await db.classroomMember.findMany({
    where: { classroomId: { in: classIds }, status: "ACTIVE", role: { in: ["TEACHER", "CO_TEACHER"] } },
    select: { user: { select: { id: true, name: true } }, classroom: { select: { name: true } } },
  });
  const map = new Map<string, { id: string; name: string; classes: string[] }>();
  for (const s of staff) {
    const t = map.get(s.user.id) ?? { id: s.user.id, name: s.user.name, classes: [] };
    t.classes.push(s.classroom.name);
    map.set(s.user.id, t);
  }
  return Array.from(map.values());
}

/**
 * Overview figures for a child. Class percentages come from the gradebook
 * (src/features/gradebook) so they follow each class's grading policy; the
 * overall figure here is a simple average of those class percentages.
 */
export async function childOverview(studentId: string, institutionId: string) {
  const report = await studentReport(studentId, institutionId);
  const graded = report.classes.filter((c) => c.percent !== null && !c.archived);
  const average = graded.length ? Math.round((graded.reduce((s, c) => s + c.percent!, 0) / graded.length) * 10) / 10 : null;
  return { report, average };
}
