import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { notify } from "@/server/notifications";
import { effectiveStatus } from "@/server/work-status";
import { readPolicy } from "@/config/policies";

/**
 * Early-intervention scan.
 *
 * Produces *signals* that a student may need support so a teacher can look
 * closer. Signals never label students, never change grades or enrollment,
 * and are always reviewed by a person. Each (student, class, signal) has at
 * most one active alert; it is refreshed while the signal persists and closed
 * automatically when the signal clears.
 *
 * Signals:
 *   missing_work       missing assignments ≥ policy.missingWorkAlertThreshold
 *   absences           absences in the last 30 days ≥ policy.absenceAlertThreshold
 *   declining_grades   mean of the last 3 returned grades is ≥15 points below the previous 3
 *   low_participation  no activity in the class for 14 days while work was assigned
 */
export { SIGNAL_LABELS, type Signal } from "./constants";
import type { Signal } from "./constants";

type Found = { studentId: string; signal: Signal; severity: "low" | "medium" | "high"; details: Prisma.InputJsonValue };

const DAY = 86400_000;

export async function scanClassroom(classroomId: string, policy: ReturnType<typeof readPolicy>, now = new Date()): Promise<Found[]> {
  const students = (await db.classroomMember.findMany({ where: { classroomId, status: "ACTIVE", role: "STUDENT" }, select: { userId: true } })).map((s) => s.userId);
  if (!students.length) return [];
  const classwork = await db.classwork.findMany({
    where: { classroomId, deletedAt: null, status: "PUBLISHED", type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION"] } },
    select: {
      id: true,
      type: true,
      title: true,
      dueAt: true,
      maxPoints: true,
      publishedAt: true,
      assignToAll: true,
      assignees: { select: { userId: true } },
      submissions: { select: { studentId: true, status: true, grade: true, returnedAt: true, submittedAt: true } },
    },
  });
  const since30 = new Date(now.getTime() - 30 * DAY);
  const since14 = new Date(now.getTime() - 14 * DAY);
  const [absences, activity] = await Promise.all([
    db.attendanceRecord.groupBy({
      by: ["studentId"],
      where: { status: "ABSENT", studentId: { in: students }, session: { classroomId, date: { gte: since30 } } },
      _count: true,
    }),
    db.activityEvent.groupBy({ by: ["userId"], where: { classroomId, userId: { in: students }, createdAt: { gte: since14 } }, _count: true }),
  ]);

  const found: Found[] = [];
  for (const studentId of students) {
    const assigned = classwork.filter((c) => c.assignToAll || c.assignees.some((a) => a.userId === studentId));

    const missing = assigned.filter((c) => effectiveStatus(c.submissions.find((s) => s.studentId === studentId), c, now) === "MISSING");
    if (missing.length >= policy.missingWorkAlertThreshold) {
      found.push({
        studentId,
        signal: "missing_work",
        severity: missing.length >= policy.missingWorkAlertThreshold * 2 ? "high" : "medium",
        details: { count: missing.length, threshold: policy.missingWorkAlertThreshold, items: missing.slice(0, 8).map((m) => ({ id: m.id, title: m.title, dueAt: m.dueAt?.toISOString() ?? null })) },
      });
    }

    const absent = absences.find((a) => a.studentId === studentId)?._count ?? 0;
    if (absent >= policy.absenceAlertThreshold) {
      found.push({
        studentId,
        signal: "absences",
        severity: absent >= policy.absenceAlertThreshold * 2 ? "high" : "medium",
        details: { count: absent, threshold: policy.absenceAlertThreshold, windowDays: 30 },
      });
    }

    const graded = assigned
      .flatMap((c) => {
        const s = c.submissions.find((x) => x.studentId === studentId);
        return s && s.returnedAt && s.grade !== null && c.maxPoints ? [{ at: s.returnedAt, pct: (s.grade / c.maxPoints) * 100 }] : [];
      })
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    if (graded.length >= 6) {
      const last = graded.slice(-3);
      const prev = graded.slice(-6, -3);
      const avg = (xs: { pct: number }[]) => xs.reduce((s, x) => s + x.pct, 0) / xs.length;
      const drop = avg(prev) - avg(last);
      if (drop >= 15) {
        found.push({
          studentId,
          signal: "declining_grades",
          severity: drop >= 25 ? "high" : "medium",
          details: { previousAverage: Math.round(avg(prev)), recentAverage: Math.round(avg(last)), drop: Math.round(drop) },
        });
      }
    }

    const recentWork = assigned.filter((c) => c.publishedAt && c.publishedAt >= since14);
    const active = (activity.find((a) => a.userId === studentId)?._count ?? 0) > 0;
    const submittedRecently = assigned.some((c) => c.submissions.some((s) => s.studentId === studentId && s.submittedAt && s.submittedAt >= since14));
    if (recentWork.length > 0 && !active && !submittedRecently) {
      found.push({ studentId, signal: "low_participation", severity: "low", details: { daysWithoutActivity: 14, assignedSince: recentWork.length } });
    }
  }
  return found;
}

export async function scanInterventions(institutionId: string, now = new Date()) {
  const institution = await db.institution.findUnique({ where: { id: institutionId }, select: { settings: true } });
  if (!institution) return { created: 0, updated: 0, resolved: 0 };
  const policy = readPolicy(institution.settings);
  const classrooms = await db.classroom.findMany({ where: { institutionId, deletedAt: null, archivedAt: null }, select: { id: true, name: true } });
  let created = 0;
  let updated = 0;
  let resolved = 0;

  for (const classroom of classrooms) {
    const found = await scanClassroom(classroom.id, policy, now);
    const existing = await db.interventionAlert.findMany({ where: { classroomId: classroom.id, status: { in: ["OPEN", "ACKNOWLEDGED"] } } });
    const newOnes: string[] = [];
    for (const f of found) {
      const match = existing.find((e) => e.studentId === f.studentId && e.signal === f.signal);
      if (match) {
        await db.interventionAlert.update({ where: { id: match.id }, data: { details: f.details, severity: f.severity } });
        updated++;
      } else {
        await db.interventionAlert.create({ data: { institutionId, classroomId: classroom.id, studentId: f.studentId, signal: f.signal, severity: f.severity, details: f.details } });
        newOnes.push(f.studentId);
        created++;
      }
    }
    for (const e of existing) {
      if (!found.some((f) => f.studentId === e.studentId && f.signal === e.signal)) {
        await db.interventionAlert.update({
          where: { id: e.id },
          data: { status: "RESOLVED", handledAt: now, note: [e.note, "Signal cleared automatically on the latest scan."].filter(Boolean).join("\n") },
        });
        resolved++;
      }
    }
    if (newOnes.length) {
      const teachers = await db.classroomMember.findMany({
        where: { classroomId: classroom.id, status: "ACTIVE", role: { in: ["TEACHER", "CO_TEACHER"] } },
        select: { userId: true },
      });
      const n = new Set(newOnes).size;
      await notify({
        userIds: teachers.map((t) => t.userId),
        institutionId,
        category: "INTERVENTION",
        title: `${n} ${n === 1 ? "student" : "students"} in ${classroom.name} may need support`,
        body: "New early signals are ready for your review. They're prompts to check in, not conclusions.",
        link: `/classes/${classroom.id}/insights`,
        groupKey: `intervention:${classroom.id}`,
      });
    }
  }
  return { created, updated, resolved };
}
