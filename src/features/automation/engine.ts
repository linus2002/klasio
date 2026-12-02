import "server-only";
import type { AutomationRule, Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { notify } from "@/server/notifications";
import { publishDue } from "@/server/scheduling";
import { TURNED_IN, effectiveStatus } from "@/server/work-status";
import { readPolicy } from "@/config/policies";
import { scanInterventions } from "@/features/interventions/engine";
import { triggerConfig, type Trigger } from "./schemas";

/**
 * Automation engine. `runAutomations` is called by the cron tick; `runRule`
 * also powers "Run now". Every run is logged in AutomationRun with the number
 * of people affected. Notifications are deduplicated with group keys so a rule
 * never sends the same reminder twice.
 */

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** Minimum time between runs per trigger (cron ticks more often than this). */
function intervalMs(rule: AutomationRule): number {
  switch (rule.trigger as Trigger) {
    case "weekly_summary":
      return 7 * DAY;
    case "intervention_scan": {
      const c = triggerConfig.intervention_scan.safeParse(rule.config);
      return (c.success ? c.data.intervalHours : 24) * HOUR;
    }
    case "ungraded_reminder":
      return 6 * HOUR;
    default:
      return 0;
  }
}

/** Users who already received a notification with this key (read or unread). */
async function alreadyNotified(userIds: string[], groupKey: string) {
  if (!userIds.length) return new Set<string>();
  const rows = await db.notification.findMany({ where: { userId: { in: userIds }, groupKey }, select: { userId: true } });
  return new Set(rows.map((r) => r.userId));
}

async function classroomsInScope(rule: AutomationRule) {
  return db.classroom.findMany({
    where: { institutionId: rule.institutionId, deletedAt: null, archivedAt: null, ...(rule.classroomId ? { id: rule.classroomId } : {}) },
    select: { id: true, name: true },
  });
}

async function teacherIds(classroomId: string) {
  const rows = await db.classroomMember.findMany({ where: { classroomId, status: "ACTIVE", role: { in: ["TEACHER", "CO_TEACHER"] } }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

type Result = { affected: number; summary: string };

async function deadlineReminder(rule: AutomationRule, now: Date): Promise<Result> {
  const { hoursBefore } = triggerConfig.deadline_reminder.parse(rule.config);
  const classrooms = await classroomsInScope(rule);
  const work = await db.classwork.findMany({
    where: {
      classroomId: { in: classrooms.map((c) => c.id) },
      deletedAt: null,
      status: "PUBLISHED",
      type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION"] },
      dueAt: { gt: now, lte: new Date(now.getTime() + hoursBefore * HOUR) },
    },
    select: { id: true, title: true, dueAt: true, classroomId: true, assignToAll: true, assignees: { select: { userId: true } }, submissions: { select: { studentId: true, status: true } } },
  });
  let affected = 0;
  for (const w of work) {
    const assigned = w.assignToAll
      ? (await db.classroomMember.findMany({ where: { classroomId: w.classroomId, status: "ACTIVE", role: "STUDENT" }, select: { userId: true } })).map((m) => m.userId)
      : w.assignees.map((a) => a.userId);
    const pending = assigned.filter((id) => !w.submissions.some((s) => s.studentId === id && TURNED_IN.includes(s.status)));
    const key = `deadline:${w.id}`;
    const sent = await alreadyNotified(pending, key);
    const targets = pending.filter((id) => !sent.has(id));
    if (!targets.length) continue;
    const className = classrooms.find((c) => c.id === w.classroomId)?.name ?? "your class";
    await notify({
      userIds: targets,
      institutionId: rule.institutionId,
      category: "ASSIGNMENT",
      title: `Due soon: ${w.title}`,
      body: `${className} · due ${w.dueAt!.toLocaleString("en", { weekday: "short", hour: "numeric", minute: "2-digit" })}`,
      link: `/classes/${w.classroomId}/classwork/${w.id}`,
      groupKey: key,
    });
    affected += targets.length;
  }
  return { affected, summary: `${work.length} upcoming items checked, ${affected} reminders sent.` };
}

async function attendanceThreshold(rule: AutomationRule): Promise<Result> {
  const { absences } = triggerConfig.attendance_threshold.parse(rule.config);
  const institution = await db.institution.findUniqueOrThrow({ where: { id: rule.institutionId }, select: { settings: true } });
  const policy = readPolicy(institution.settings);
  const classrooms = await classroomsInScope(rule);
  let affected = 0;
  for (const c of classrooms) {
    const counts = await db.attendanceRecord.groupBy({ by: ["studentId"], where: { status: "ABSENT", session: { classroomId: c.id } }, _count: true });
    const teachers = await teacherIds(c.id);
    for (const row of counts) {
      if (row._count < absences) continue;
      const level = Math.floor(row._count / absences);
      const key = `absence:${c.id}:${row.studentId}:${absences}x${level}`;
      const guardians = policy.parentAttendanceAlerts
        ? (await db.guardianLink.findMany({ where: { studentId: row.studentId, status: "ACTIVE" }, select: { guardianId: true } })).map((g) => g.guardianId)
        : [];
      const recipients = [...teachers, ...guardians];
      const sent = await alreadyNotified(recipients, key);
      const targets = recipients.filter((id) => !sent.has(id));
      if (!targets.length) continue;
      const student = await db.user.findUnique({ where: { id: row.studentId }, select: { name: true } });
      await notify({
        userIds: targets,
        institutionId: rule.institutionId,
        category: "ATTENDANCE",
        title: `${student?.name ?? "A student"} has ${row._count} absences in ${c.name}`,
        body: "Consider checking in with the student and family.",
        link: `/classes/${c.id}/attendance`,
        groupKey: key,
      });
      affected += targets.length;
    }
  }
  return { affected, summary: `${affected} attendance notifications sent.` };
}

async function ungradedReminder(rule: AutomationRule, now: Date): Promise<Result> {
  const { days } = triggerConfig.ungraded_reminder.parse(rule.config);
  const classrooms = await classroomsInScope(rule);
  const day = now.toISOString().slice(0, 10);
  let affected = 0;
  for (const c of classrooms) {
    const waiting = await db.submission.count({
      where: { status: { in: ["SUBMITTED", "LATE"] }, submittedAt: { lt: new Date(now.getTime() - days * DAY) }, classwork: { classroomId: c.id, deletedAt: null } },
    });
    if (!waiting) continue;
    const key = `ungraded:${c.id}:${day}`;
    const teachers = await teacherIds(c.id);
    const sent = await alreadyNotified(teachers, key);
    const targets = teachers.filter((t) => !sent.has(t));
    if (!targets.length) continue;
    await notify({
      userIds: targets,
      institutionId: rule.institutionId,
      category: "ASSIGNMENT",
      title: `${waiting} ${waiting === 1 ? "submission has" : "submissions have"} waited over ${days} days in ${c.name}`,
      link: `/review?class=${c.id}`,
      groupKey: key,
    });
    affected += targets.length;
  }
  return { affected, summary: `${affected} grading reminders sent.` };
}

async function weeklySummary(rule: AutomationRule, now: Date): Promise<Result> {
  const since = new Date(now.getTime() - 7 * DAY);
  const classrooms = await classroomsInScope(rule);
  let affected = 0;
  for (const c of classrooms) {
    const [turnedIn, dueWork, records] = await Promise.all([
      db.submission.count({ where: { submittedAt: { gte: since }, classwork: { classroomId: c.id, deletedAt: null } } }),
      db.classwork.findMany({
        where: { classroomId: c.id, deletedAt: null, status: "PUBLISHED", type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION"] }, dueAt: { gte: since, lt: now } },
        select: { id: true, type: true, dueAt: true, assignToAll: true, assignees: { select: { userId: true } }, submissions: { select: { studentId: true, status: true } } },
      }),
      db.attendanceRecord.groupBy({ by: ["status"], where: { session: { classroomId: c.id, date: { gte: since } } }, _count: true }),
    ]);
    const students = (await db.classroomMember.findMany({ where: { classroomId: c.id, status: "ACTIVE", role: "STUDENT" }, select: { userId: true } })).map((s) => s.userId);
    let missing = 0;
    for (const w of dueWork) {
      const assigned = w.assignToAll ? students : w.assignees.map((a) => a.userId);
      missing += assigned.filter((id) => effectiveStatus(w.submissions.find((s) => s.studentId === id), w, now) === "MISSING").length;
    }
    const total = records.reduce((s, r) => s + r._count, 0);
    const present = records.filter((r) => r.status === "PRESENT" || r.status === "LATE").reduce((s, r) => s + r._count, 0);
    const attendance = total ? `${Math.round((present / total) * 100)}% attendance` : "no attendance taken";
    const teachers = await teacherIds(c.id);
    await notify({
      userIds: teachers,
      institutionId: rule.institutionId,
      category: "ADMIN",
      title: `Weekly summary: ${c.name}`,
      body: `${turnedIn} submissions turned in · ${missing} missing on ${dueWork.length} items due · ${attendance}.`,
      link: `/classes/${c.id}/insights`,
      groupKey: `weekly:${c.id}:${now.toISOString().slice(0, 10)}`,
    });
    affected += teachers.length;
  }
  return { affected, summary: `Summaries sent for ${classrooms.length} classes.` };
}

export async function runRule(rule: AutomationRule, now = new Date()) {
  const run = await db.automationRun.create({ data: { ruleId: rule.id, status: "running" } });
  try {
    let result: Result;
    switch (rule.trigger as Trigger) {
      case "deadline_reminder":
        result = await deadlineReminder(rule, now);
        break;
      case "attendance_threshold":
        result = await attendanceThreshold(rule);
        break;
      case "ungraded_reminder":
        result = await ungradedReminder(rule, now);
        break;
      case "weekly_summary":
        result = await weeklySummary(rule, now);
        break;
      case "intervention_scan": {
        const r = await scanInterventions(rule.institutionId, now);
        result = { affected: r.created, summary: `${r.created} new signals, ${r.updated} still active, ${r.resolved} cleared.` };
        break;
      }
      case "publish_scheduled": {
        const r = await publishDue(rule.classroomId ?? undefined);
        result = { affected: r.posts + r.classwork, summary: `${r.posts} posts and ${r.classwork} classwork items published.` };
        break;
      }
      default:
        throw new Error(`Unknown trigger "${rule.trigger}"`);
    }
    const data: Prisma.AutomationRunUpdateInput = { status: "success", affected: result.affected, summary: result.summary, finishedAt: new Date() };
    await db.automationRun.update({ where: { id: run.id }, data });
    await db.automationRule.update({ where: { id: rule.id }, data: { lastRunAt: now } });
    return { status: "success" as const, ...result };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error("[automation]", rule.id, e);
    await db.automationRun.update({ where: { id: run.id }, data: { status: "failed", error: error.slice(0, 1000), finishedAt: new Date() } });
    await db.automationRule.update({ where: { id: rule.id }, data: { lastRunAt: now } });
    return { status: "failed" as const, affected: 0, summary: error };
  }
}

/** Run every enabled rule that is due. Safe to call frequently. */
export async function runAutomations(now = new Date()) {
  const rules = await db.automationRule.findMany({ where: { enabled: true, institution: { deletedAt: null, status: "active" } } });
  const results: { ruleId: string; status: string; affected: number }[] = [];
  for (const rule of rules) {
    const every = intervalMs(rule);
    if (every && rule.lastRunAt && now.getTime() - rule.lastRunAt.getTime() < every) continue;
    const r = await runRule(rule, now);
    results.push({ ruleId: rule.id, status: r.status, affected: r.affected });
  }
  return results;
}
