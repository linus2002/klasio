import "server-only";
import { db } from "@/server/db";
import { effectiveStatus, TURNED_IN } from "@/server/work-status";

const DAY = 86400_000;

export type WorkItem = {
  id: string;
  classroomId: string;
  classroomName: string;
  title: string;
  type: string;
  dueAt: Date | null;
  maxPoints: number | null;
  publishedAt: Date | null;
};

/**
 * Learning analytics for one student across the given classes, computed from
 * real records only: returned grades, submissions, attendance and activity.
 */
export async function studentAnalytics(studentId: string, classroomIds: string[], now = new Date()) {
  const [work, attendance, activity] = await Promise.all([
    db.classwork.findMany({
      where: {
        classroomId: { in: classroomIds },
        deletedAt: null,
        status: "PUBLISHED",
        type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION", "OFFLINE"] },
        OR: [{ assignToAll: true }, { assignees: { some: { userId: studentId } } }],
      },
      select: {
        id: true,
        title: true,
        type: true,
        dueAt: true,
        maxPoints: true,
        publishedAt: true,
        classroomId: true,
        classroom: { select: { name: true } },
        submissions: { where: { studentId }, select: { status: true, grade: true, returnedAt: true, submittedAt: true, isLate: true } },
      },
      orderBy: [{ dueAt: "asc" }],
    }),
    db.attendanceRecord.findMany({
      where: { studentId, session: { classroomId: { in: classroomIds } } },
      select: { status: true, session: { select: { date: true, classroomId: true } } },
      orderBy: { session: { date: "asc" } },
    }),
    db.activityEvent.findMany({ where: { userId: studentId, createdAt: { gte: new Date(now.getTime() - 60 * DAY) } }, select: { createdAt: true, type: true } }),
  ]);

  const items = work.map((w) => {
    const sub = w.submissions[0] ?? null;
    const status = effectiveStatus(sub, w, now);
    const pct = sub?.returnedAt && sub.grade !== null && w.maxPoints ? (sub.grade / w.maxPoints) * 100 : null;
    return {
      id: w.id,
      classroomId: w.classroomId,
      classroomName: w.classroom.name,
      title: w.title,
      type: w.type,
      dueAt: w.dueAt,
      maxPoints: w.maxPoints,
      status,
      grade: sub?.returnedAt ? sub.grade : null,
      pct,
      returnedAt: sub?.returnedAt ?? null,
      onTime: sub?.submittedAt ? !sub.isLate : null,
    };
  });

  const gradeable = items.filter((i) => i.type !== "OFFLINE" && (i.dueAt ? i.dueAt < now : TURNED_IN.includes(i.status)));
  const completed = gradeable.filter((i) => TURNED_IN.includes(i.status));
  const completionRate = gradeable.length ? (completed.length / gradeable.length) * 100 : null;
  const onTimeRate = completed.length ? (completed.filter((i) => i.onTime !== false).length / completed.length) * 100 : null;

  const graded = items.filter((i) => i.pct !== null).sort((a, b) => (a.returnedAt?.getTime() ?? 0) - (b.returnedAt?.getTime() ?? 0));
  const averagePct = graded.length ? graded.reduce((s, i) => s + i.pct!, 0) / graded.length : null;

  // Per-class performance (points-based average of returned work).
  const byClass = new Map<string, { classroomId: string; name: string; earned: number; possible: number; missing: number; total: number }>();
  for (const i of items) {
    const c = byClass.get(i.classroomId) ?? { classroomId: i.classroomId, name: i.classroomName, earned: 0, possible: 0, missing: 0, total: 0 };
    c.total++;
    if (i.status === "MISSING") c.missing++;
    if (i.grade !== null && i.maxPoints) {
      c.earned += i.grade;
      c.possible += i.maxPoints;
    }
    byClass.set(i.classroomId, c);
  }
  const subjects = Array.from(byClass.values()).map((c) => ({ ...c, pct: c.possible ? (c.earned / c.possible) * 100 : null }));

  // Trend: monthly average of returned work over the last 6 months.
  const trend: { label: string; value: number | null }[] = [];
  for (let m = 5; m >= 0; m--) {
    const start = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const end = new Date(now.getFullYear(), now.getMonth() - m + 1, 1);
    const inMonth = graded.filter((g) => g.returnedAt! >= start && g.returnedAt! < end);
    trend.push({
      label: start.toLocaleString("en", { month: "short" }),
      value: inMonth.length ? inMonth.reduce((s, g) => s + g.pct!, 0) / inMonth.length : null,
    });
  }

  const recentAtt = attendance.filter((a) => a.session.date >= new Date(now.getTime() - 30 * DAY));
  const attRate = (rows: typeof attendance) =>
    rows.length ? (rows.filter((r) => r.status === "PRESENT" || r.status === "LATE" || r.status === "EXCUSED").length / rows.length) * 100 : null;
  const attendanceSummary = {
    rate30: attRate(recentAtt),
    rateAll: attRate(attendance),
    present: attendance.filter((a) => a.status === "PRESENT").length,
    late: attendance.filter((a) => a.status === "LATE").length,
    absent: attendance.filter((a) => a.status === "ABSENT").length,
    excused: attendance.filter((a) => a.status === "EXCUSED").length,
  };

  // Consistency: distinct active days in the last 4 weeks and current streak.
  const days = new Set(activity.map((a) => a.createdAt.toISOString().slice(0, 10)));
  for (const i of items) if (i.returnedAt) days.add(i.returnedAt.toISOString().slice(0, 10));
  let streak = 0;
  for (let d = 0; d < 60; d++) {
    const key = new Date(now.getTime() - d * DAY).toISOString().slice(0, 10);
    if (days.has(key)) streak++;
    else if (d > 0) break;
  }
  const activeDays28 = Array.from(days).filter((d) => new Date(d) >= new Date(now.getTime() - 28 * DAY)).length;

  // Strengths / growth areas by class (needs at least two graded items).
  const ranked = subjects.filter((s) => s.pct !== null && graded.filter((g) => g.classroomId === s.classroomId).length >= 2).sort((a, b) => b.pct! - a.pct!);

  return {
    items,
    completionRate,
    onTimeRate,
    averagePct,
    graded,
    subjects,
    trend,
    attendance: attendanceSummary,
    streak,
    activeDays28,
    strengths: ranked.slice(0, 2).filter((s) => s.pct! >= 80),
    growthAreas: ranked.slice(-2).filter((s) => s.pct! < 75),
    missing: items.filter((i) => i.status === "MISSING"),
    upcoming: items.filter((i) => i.dueAt && i.dueAt >= now && !TURNED_IN.includes(i.status)).slice(0, 8),
  };
}

/** Class-level analytics for staff: per-student rows and per-item stats. */
export async function classAnalytics(classroomId: string, now = new Date()) {
  const [students, work, sessions, activity] = await Promise.all([
    db.classroomMember.findMany({ where: { classroomId, status: "ACTIVE", role: "STUDENT" }, select: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } }),
    db.classwork.findMany({
      where: { classroomId, deletedAt: null, status: "PUBLISHED", type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION", "OFFLINE"] } },
      select: { id: true, title: true, type: true, dueAt: true, maxPoints: true, assignToAll: true, assignees: { select: { userId: true } }, submissions: { select: { studentId: true, status: true, grade: true, returnedAt: true, submittedAt: true } } },
      orderBy: { dueAt: "asc" },
    }),
    db.attendanceSession.findMany({ where: { classroomId }, select: { date: true, records: { select: { studentId: true, status: true } } }, orderBy: { date: "asc" } }),
    db.activityEvent.groupBy({ by: ["userId"], where: { classroomId, createdAt: { gte: new Date(now.getTime() - 14 * DAY) } }, _count: true }),
  ]);

  const rows = students.map(({ user }) => {
    let earned = 0;
    let possible = 0;
    let missing = 0;
    let due = 0;
    let done = 0;
    for (const w of work) {
      if (!w.assignToAll && !w.assignees.some((a) => a.userId === user.id)) continue;
      const s = w.submissions.find((x) => x.studentId === user.id);
      const status = effectiveStatus(s, w, now);
      if (w.type !== "OFFLINE" && w.dueAt && w.dueAt < now) {
        due++;
        if (TURNED_IN.includes(status)) done++;
      }
      if (status === "MISSING") missing++;
      if (s?.returnedAt && s.grade !== null && w.maxPoints) {
        earned += s.grade;
        possible += w.maxPoints;
      }
    }
    const att = sessions.flatMap((se) => se.records.filter((r) => r.studentId === user.id));
    const absences = att.filter((r) => r.status === "ABSENT").length;
    return {
      id: user.id,
      name: user.name,
      pct: possible ? (earned / possible) * 100 : null,
      completion: due ? (done / due) * 100 : null,
      missing,
      absences,
      attendanceRate: att.length ? ((att.length - absences) / att.length) * 100 : null,
      activity14: activity.find((a) => a.userId === user.id)?._count ?? 0,
    };
  });

  const itemStats = work
    .filter((w) => w.maxPoints)
    .map((w) => {
      const graded = w.submissions.filter((s) => s.returnedAt && s.grade !== null);
      const pcts = graded.map((s) => (s.grade! / w.maxPoints!) * 100);
      return {
        id: w.id,
        title: w.title,
        dueAt: w.dueAt,
        average: pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null,
        turnedIn: w.submissions.filter((s) => TURNED_IN.includes(s.status)).length,
        graded: graded.length,
      };
    });

  const classAvg = rows.filter((r) => r.pct !== null);
  const distribution = [
    { label: "Below 75", value: classAvg.filter((r) => r.pct! < 75).length },
    { label: "75–79", value: classAvg.filter((r) => r.pct! >= 75 && r.pct! < 80).length },
    { label: "80–84", value: classAvg.filter((r) => r.pct! >= 80 && r.pct! < 85).length },
    { label: "85–89", value: classAvg.filter((r) => r.pct! >= 85 && r.pct! < 90).length },
    { label: "90+", value: classAvg.filter((r) => r.pct! >= 90).length },
  ];
  const attendanceTrend = sessions.slice(-12).map((s) => ({
    label: s.date.toLocaleDateString("en", { month: "short", day: "numeric" }),
    value: s.records.length ? (s.records.filter((r) => r.status !== "ABSENT").length / s.records.length) * 100 : null,
  }));

  return {
    rows,
    itemStats,
    distribution,
    attendanceTrend,
    average: classAvg.length ? classAvg.reduce((a, r) => a + r.pct!, 0) / classAvg.length : null,
    completion: rows.filter((r) => r.completion !== null).length
      ? rows.filter((r) => r.completion !== null).reduce((a, r) => a + r.completion!, 0) / rows.filter((r) => r.completion !== null).length
      : null,
    missingTotal: rows.reduce((a, r) => a + r.missing, 0),
  };
}
