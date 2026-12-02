import "server-only";
import type { AttendanceStatus } from "@prisma/client";
import { db } from "@/server/db";
import { notify } from "@/server/notifications";
import { randomCode } from "@/server/crypto";
import { readClassroomSettings, readPolicy } from "@/config/policies";
import { addStatus, attendanceRate, emptyCounts, type AttendanceCounts } from "@/features/gradebook/calc";

/** How long a self check-in code is valid, and how long the previous code keeps working after rotation. */
export const CODE_TTL_SECONDS = 90;
export const CODE_GRACE_SECONDS = 20;

/**
 * Check-in codes are stored as "current:previous" in AttendanceSession.code so
 * a student who typed the code just before it rotated isn't rejected.
 */
export function newCodeValue(existing: string | null) {
  const current = randomCode(6);
  const previous = existing?.split(":")[0] ?? "";
  return { code: previous ? `${current}:${previous}` : current, current, expiresAt: new Date(Date.now() + CODE_TTL_SECONDS * 1000) };
}

export function currentCode(stored: string | null) {
  return stored?.split(":")[0] ?? null;
}

export function codeMatches(stored: string | null, expiresAt: Date | null, input: string, now = new Date()) {
  if (!stored || !expiresAt) return false;
  const [current, previous] = stored.split(":");
  const code = input.trim().toLowerCase();
  if (code === current && now < expiresAt) return true;
  const rotatedAt = expiresAt.getTime() - CODE_TTL_SECONDS * 1000;
  return Boolean(previous) && code === previous && now.getTime() < rotatedAt + CODE_GRACE_SECONDS * 1000;
}

const STATUS_WORD: Record<AttendanceStatus, string> = { PRESENT: "present", ABSENT: "absent", LATE: "late", EXCUSED: "excused" };

/**
 * Notify students (and, when the institution allows, their guardians) about
 * absent/late marks. One notification per session+student (groupKey) so
 * corrections update the existing alert instead of duplicating it.
 */
export async function notifyAttendance(sessionId: string, changes: { studentId: string; status: AttendanceStatus }[]) {
  const relevant = changes.filter((c) => c.status === "ABSENT" || c.status === "LATE");
  // A correction to present/excused withdraws an earlier alert that hasn't been read yet.
  const cleared = changes.filter((c) => c.status === "PRESENT" || c.status === "EXCUSED");
  if (cleared.length) {
    await db.notification.deleteMany({ where: { groupKey: { in: cleared.map((c) => `attendance:${sessionId}:${c.studentId}`) }, readAt: null } });
  }
  if (!relevant.length) return;
  const session = await db.attendanceSession.findUniqueOrThrow({
    where: { id: sessionId },
    include: { classroom: { select: { id: true, name: true, settings: true, institutionId: true, institution: { select: { settings: true } } } } },
  });
  const policy = readPolicy(session.classroom.institution.settings);
  const settings = readClassroomSettings(session.classroom.settings);
  const day = session.date.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" });
  const students = await db.user.findMany({ where: { id: { in: relevant.map((c) => c.studentId) } }, select: { id: true, name: true } });
  const links =
    policy.parentAttendanceAlerts && settings.notifyGuardians
      ? await db.guardianLink.findMany({ where: { studentId: { in: relevant.map((c) => c.studentId) }, status: "ACTIVE" }, select: { guardianId: true, studentId: true } })
      : [];
  for (const c of relevant) {
    const name = students.find((s) => s.id === c.studentId)?.name ?? "Your child";
    const link = `/classes/${session.classroom.id}/attendance`;
    const groupKey = `attendance:${sessionId}:${c.studentId}`;
    await notify({
      userIds: [c.studentId],
      institutionId: session.classroom.institutionId,
      category: "ATTENDANCE",
      title: `Marked ${STATUS_WORD[c.status]} in ${session.classroom.name}`,
      body: `${day}${session.title ? ` · ${session.title}` : ""}. Talk to your teacher if this is wrong.`,
      link,
      groupKey,
    });
    const guardians = links.filter((l) => l.studentId === c.studentId).map((l) => l.guardianId);
    if (guardians.length) {
      await notify({
        userIds: guardians,
        institutionId: session.classroom.institutionId,
        category: "ATTENDANCE",
        title: `${name} was marked ${STATUS_WORD[c.status]} in ${session.classroom.name}`,
        body: `${day}${session.title ? ` · ${session.title}` : ""}.`,
        link: `${link}?student=${c.studentId}`,
        groupKey,
      });
    }
  }
}

export type StudentAttendance = { id: string; name: string; counts: AttendanceCounts; rate: number | null; reachedThreshold: boolean };

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Attendance analytics for a classroom (optionally restricted to some students). */
export async function attendanceAnalytics(classroomId: string, opts: { studentIds?: string[] } = {}) {
  const classroom = await db.classroom.findUniqueOrThrow({ where: { id: classroomId }, select: { institution: { select: { settings: true } } } });
  const policy = readPolicy(classroom.institution.settings);
  const [sessions, members] = await Promise.all([
    db.attendanceSession.findMany({
      where: { classroomId },
      orderBy: { date: "asc" },
      include: { records: { where: opts.studentIds ? { studentId: { in: opts.studentIds } } : {}, select: { studentId: true, status: true, note: true, method: true, checkedInAt: true, locationVerified: true } } },
    }),
    db.classroomMember.findMany({
      where: { classroomId, role: "STUDENT", status: "ACTIVE", ...(opts.studentIds ? { userId: { in: opts.studentIds } } : {}) },
      select: { user: { select: { id: true, name: true } } },
      orderBy: { user: { name: "asc" } },
    }),
  ]);
  const byStudent = new Map<string, AttendanceCounts>();
  const weekday = WEEKDAYS.map((label) => ({ label, value: 0 }));
  const total = emptyCounts();
  for (const s of sessions) {
    for (const r of s.records) {
      byStudent.set(r.studentId, addStatus(byStudent.get(r.studentId) ?? emptyCounts(), r.status));
      addStatus(total, r.status);
      if (r.status === "ABSENT") weekday[s.date.getDay()]!.value++;
    }
  }
  const students: StudentAttendance[] = members.map((m) => {
    const counts = byStudent.get(m.user.id) ?? emptyCounts();
    return { id: m.user.id, name: m.user.name, counts, rate: attendanceRate(counts), reachedThreshold: counts.absent >= policy.absenceAlertThreshold };
  });
  const sessionRows = sessions.map((s) => {
    const c = emptyCounts();
    for (const r of s.records) addStatus(c, r.status);
    return { id: s.id, date: s.date, title: s.title, isOpen: s.isOpen, counts: c, rate: attendanceRate(c), marked: s.records.length };
  });
  return {
    threshold: policy.absenceAlertThreshold,
    locationAllowed: policy.attendanceLocation,
    sessions: sessionRows,
    students,
    total,
    overallRate: attendanceRate(total),
    // Only weekdays that had classes, Monday first
    weekday: [...weekday.slice(1), weekday[0]!].filter((w) => sessions.some((s) => WEEKDAYS[s.date.getDay()] === w.label)),
    records: sessions.flatMap((s) => s.records.map((r) => ({ ...r, sessionId: s.id, date: s.date, title: s.title }))),
  };
}
