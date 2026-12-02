import "server-only";
import type { SubmissionStatus } from "@prisma/client";
import { db } from "@/server/db";
import { effectiveStatus } from "@/server/work-status";
import { readClassroomSettings, readPolicy } from "@/config/policies";
import {
  addStatus,
  attendanceRate,
  descriptor,
  distribution,
  emptyCounts,
  parseBands,
  stats,
  studentOverall,
  trend,
  type AttendanceCounts,
  type Band,
  type GradeEntry,
  type GradeItem,
  type GradePolicy,
} from "./calc";

export const GRADEABLE_TYPES = ["ASSIGNMENT", "QUIZ", "QUESTION", "OFFLINE"] as const;

/** Gradebook options stored under Classroom.settings.gradebook (owned by this module). */
export type GradebookOptions = { missingAsZero: boolean; attendanceWeight: number };

export function readGradebookOptions(settings: unknown): GradebookOptions {
  const raw = (settings && typeof settings === "object" ? (settings as Record<string, unknown>).gradebook : null) as Record<string, unknown> | null;
  return {
    missingAsZero: typeof raw?.missingAsZero === "boolean" ? raw.missingAsZero : true,
    attendanceWeight: typeof raw?.attendanceWeight === "number" ? Math.min(50, Math.max(0, raw.attendanceWeight)) : 0,
  };
}

export async function scaleFor(institutionId: string, scaleId: string | null) {
  const scales = await db.gradingScale.findMany({ where: { institutionId }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
  const selected = scales.find((s) => s.id === scaleId) ?? scales.find((s) => s.isDefault) ?? null;
  return { scales: scales.map((s) => ({ id: s.id, name: s.name, isDefault: s.isDefault })), selected, bands: selected ? parseBands(selected.bands) : ([] as Band[]) };
}

/** Attendance counts per student for a classroom. */
export async function attendanceCounts(classroomId: string, studentIds?: string[]) {
  const records = await db.attendanceRecord.findMany({
    where: { session: { classroomId }, ...(studentIds ? { studentId: { in: studentIds } } : {}) },
    select: { studentId: true, status: true },
  });
  const map = new Map<string, AttendanceCounts>();
  for (const r of records) map.set(r.studentId, addStatus(map.get(r.studentId) ?? emptyCounts(), r.status));
  return map;
}

export type Cell = {
  assigned: boolean;
  status: SubmissionStatus;
  grade: number | null;
  draftGrade: number | null;
  returned: boolean;
  isLate: boolean;
};

/**
 * Load everything needed to render a gradebook. `studentIds` restricts the
 * rows (students see only themselves, guardians only their children);
 * `staff` controls whether unreturned draft grades are included.
 */
export async function loadGradebook(classroomId: string, opts: { studentIds?: string[]; staff: boolean }) {
  const classroom = await db.classroom.findUniqueOrThrow({
    where: { id: classroomId },
    include: { institution: { select: { id: true, name: true, settings: true } }, owner: { select: { name: true } }, term: { select: { name: true } } },
  });
  const settings = readClassroomSettings(classroom.settings);
  const options = readGradebookOptions(classroom.settings);
  const policy = readPolicy(classroom.institution.settings);
  const attendanceEnabled = policy.attendanceAffectsGrades && options.attendanceWeight > 0;
  const [{ scales, selected, bands }, categories, classwork, members] = await Promise.all([
    scaleFor(classroom.institutionId, settings.gradingScaleId),
    db.gradeCategory.findMany({ where: { classroomId }, orderBy: [{ position: "asc" }, { name: "asc" }] }),
    db.classwork.findMany({
      where: { classroomId, deletedAt: null, status: "PUBLISHED", type: { in: [...GRADEABLE_TYPES] }, maxPoints: { gt: 0 } },
      select: { id: true, title: true, type: true, maxPoints: true, dueAt: true, gradeCategoryId: true, assignToAll: true, assignees: { select: { userId: true } }, createdAt: true },
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    }),
    db.classroomMember.findMany({
      where: { classroomId, role: "STUDENT", status: "ACTIVE", ...(opts.studentIds ? { userId: { in: opts.studentIds } } : {}) },
      select: { user: { select: { id: true, name: true, email: true, memberships: { where: { institutionId: classroom.institutionId, role: "STUDENT" }, select: { externalId: true } } } } },
      orderBy: { user: { name: "asc" } },
    }),
  ]);
  const students = members.map((m) => ({ id: m.user.id, name: m.user.name, email: m.user.email, externalId: m.user.memberships[0]?.externalId ?? null }));
  const studentIds = students.map((s) => s.id);
  const submissions = classwork.length && studentIds.length
    ? await db.submission.findMany({
        where: { classworkId: { in: classwork.map((c) => c.id) }, studentId: { in: studentIds } },
        select: { classworkId: true, studentId: true, status: true, grade: true, draftGrade: true, returnedAt: true, isLate: true, submittedAt: true },
      })
    : [];
  const subMap = new Map(submissions.map((s) => [`${s.studentId}:${s.classworkId}`, s]));
  const att = attendanceEnabled ? await attendanceCounts(classroomId, studentIds) : new Map<string, AttendanceCounts>();
  const now = new Date();

  const items: GradeItem[] = classwork.map((c) => ({ id: c.id, maxPoints: c.maxPoints ?? 0, categoryId: c.gradeCategoryId, dueAt: c.dueAt }));
  const cats = categories.map((c) => ({ id: c.id, name: c.name, weight: c.weight }));

  const rows = students.map((s) => {
    const cells: Record<string, Cell> = {};
    const entries: GradeEntry[] = [];
    for (const c of classwork) {
      const assigned = c.assignToAll || c.assignees.some((a) => a.userId === s.id);
      const sub = subMap.get(`${s.id}:${c.id}`);
      const returned = Boolean(sub?.returnedAt) && sub?.grade !== null && sub?.grade !== undefined;
      const status = effectiveStatus(sub ?? null, c, now);
      cells[c.id] = {
        assigned,
        status,
        grade: returned ? sub!.grade : null,
        draftGrade: opts.staff ? (sub?.draftGrade ?? null) : null,
        returned,
        isLate: Boolean(sub?.isLate),
      };
      entries.push({ itemId: c.id, score: returned ? sub!.grade! : null, missing: status === "MISSING", excluded: !assigned });
    }
    const counts = att.get(s.id) ?? null;
    const gp: GradePolicy = {
      method: settings.gradingMethod,
      missingAsZero: options.missingAsZero,
      attendance: attendanceEnabled ? { weight: options.attendanceWeight, rate: counts ? attendanceRate(counts) : null } : null,
    };
    const result = studentOverall(items, entries, cats, gp);
    return {
      student: s,
      cells,
      result,
      descriptor: descriptor(result.percent, bands),
      attendanceRate: counts ? attendanceRate(counts) : null,
      trend: trend(items, entries, cats, gp),
      missing: classwork.filter((c) => cells[c.id]!.status === "MISSING" && cells[c.id]!.assigned).map((c) => ({ id: c.id, title: c.title, dueAt: c.dueAt })),
    };
  });

  const columns = classwork.map((c) => {
    const pcts = rows.map((r) => {
      const cell = r.cells[c.id]!;
      return cell.returned && cell.grade !== null && c.maxPoints ? (cell.grade / c.maxPoints) * 100 : null;
    });
    const s = stats(rows.map((r) => r.cells[c.id]!.grade));
    return {
      id: c.id,
      title: c.title,
      type: c.type,
      maxPoints: c.maxPoints ?? 0,
      dueAt: c.dueAt,
      categoryId: c.gradeCategoryId,
      stats: s,
      averagePercent: stats(pcts).average,
      missing: rows.filter((r) => r.cells[c.id]!.assigned && r.cells[c.id]!.status === "MISSING").length,
      toReturn: rows.filter((r) => r.cells[c.id]!.draftGrade !== null && (!r.cells[c.id]!.returned || r.cells[c.id]!.draftGrade !== r.cells[c.id]!.grade)).length,
    };
  });

  const overall = rows.map((r) => r.result.percent);
  const weightTotal = categories.reduce((s, c) => s + c.weight, 0);
  return {
    classroom: {
      id: classroom.id,
      name: classroom.name,
      section: classroom.section,
      institutionId: classroom.institutionId,
      institutionName: classroom.institution.name,
      teacher: classroom.owner.name,
      term: classroom.term?.name ?? null,
    },
    settings,
    options,
    policy,
    attendanceEnabled,
    scales,
    scale: selected ? { id: selected.id, name: selected.name, bands } : null,
    categories: categories.map((c) => ({ id: c.id, name: c.name, weight: c.weight, position: c.position })),
    weightTotal,
    uncategorisedCount: classwork.filter((c) => !c.gradeCategoryId).length,
    columns,
    rows,
    classStats: stats(overall),
    distribution: distribution(overall),
  };
}

export type Gradebook = Awaited<ReturnType<typeof loadGradebook>>;

/** Validate that a guardian/student/staff viewer may see a given student's records. */
export async function guardianChildren(guardianId: string) {
  const links = await db.guardianLink.findMany({
    where: { guardianId, status: "ACTIVE" },
    select: { student: { select: { id: true, name: true } }, institutionId: true },
    orderBy: { createdAt: "asc" },
  });
  return links.map((l) => ({ ...l.student, institutionId: l.institutionId }));
}

/** CSV cell escaping, including protection against spreadsheet formula injection. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csv(rows: unknown[][]): string {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}
