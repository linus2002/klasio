import "server-only";
import { Prisma, type CalendarEvent, type EventType, type EventVisibility } from "@prisma/client";
import { db } from "@/server/db";
import { hmac, safeEqual } from "@/server/crypto";

export type CalendarItem = {
  /** Unique per occurrence (recurring events repeat the eventId with different ids) */
  id: string;
  kind: "event" | "deadline" | "quiz";
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  type: EventType | "DEADLINE" | "QUIZ";
  location: string | null;
  description: string | null;
  classroom: { id: string; name: string; color: string } | null;
  href: string | null;
  eventId: string | null;
  visibility: EventVisibility | null;
  editable: boolean;
  recurring: boolean;
  /** For events: the stored (series) start and end, used when editing */
  seriesStart: string | null;
  seriesEnd: string | null;
};

/** Everything that decides which calendar entries a user can see. */
export type CalendarSubject = {
  userId: string;
  institutionIds: string[];
  canInstitutionEvents: boolean;
};

export async function calendarScope(subject: CalendarSubject) {
  const memberships = await db.classroomMember.findMany({
    where: { userId: subject.userId, status: "ACTIVE", classroom: { deletedAt: null, institutionId: { in: subject.institutionIds } } },
    select: { classroomId: true, role: true },
  });
  const links = await db.guardianLink.findMany({ where: { guardianId: subject.userId, status: "ACTIVE" }, select: { studentId: true } });
  const childIds = links.map((l) => l.studentId);
  const childClasses = childIds.length
    ? await db.classroomMember.findMany({
        where: { userId: { in: childIds }, role: "STUDENT", status: "ACTIVE", classroom: { deletedAt: null, institutionId: { in: subject.institutionIds } } },
        select: { classroomId: true },
      })
    : [];
  const staffClassIds = memberships.filter((m) => m.role !== "STUDENT").map((m) => m.classroomId);
  const studentClassIds = memberships.filter((m) => m.role === "STUDENT").map((m) => m.classroomId);
  const guardianClassIds = Array.from(new Set(childClasses.map((c) => c.classroomId)));
  return {
    staffClassIds,
    studentClassIds,
    guardianClassIds,
    childIds,
    allClassIds: Array.from(new Set([...staffClassIds, ...studentClassIds, ...guardianClassIds])),
  };
}

export function eventVisibilityWhere(subject: CalendarSubject, classIds: string[]): Prisma.CalendarEventWhereInput {
  return {
    institutionId: { in: subject.institutionIds },
    OR: [
      { visibility: "PERSONAL", ownerId: subject.userId },
      { visibility: "CLASSROOM", classroomId: { in: classIds } },
      { visibility: "INSTITUTION" },
    ],
  };
}

type Recurrence = { weekly?: boolean; until?: string } | null;

/** Expand an event (with optional weekly recurrence) into occurrences overlapping [from, to). */
function occurrences(e: CalendarEvent, from: Date, to: Date): { start: Date; end: Date; index: number }[] {
  const rec = (e.recurrence as Recurrence) ?? null;
  const duration = e.endsAt.getTime() - e.startsAt.getTime();
  if (!rec?.weekly) return e.startsAt < to && e.endsAt > from ? [{ start: e.startsAt, end: e.endsAt, index: 0 }] : [];
  const until = rec.until ? new Date(rec.until) : to;
  const out = [];
  const week = 7 * 86400_000;
  // Jump close to the range start, then step week by week.
  let i = Math.max(0, Math.floor((from.getTime() - e.endsAt.getTime()) / week));
  for (; i < 520; i++) {
    const start = new Date(e.startsAt.getTime() + i * week);
    if (start >= to || start > until) break;
    const end = new Date(start.getTime() + duration);
    if (end > from) out.push({ start, end, index: i });
  }
  return out;
}

export async function getCalendarItems(subject: CalendarSubject, from: Date, to: Date): Promise<CalendarItem[]> {
  const scope = await calendarScope(subject);
  const classes = scope.allClassIds.length
    ? await db.classroom.findMany({ where: { id: { in: scope.allClassIds } }, select: { id: true, name: true, coverColor: true } })
    : [];
  const classMap = new Map(classes.map((c) => [c.id, { id: c.id, name: c.name, color: c.coverColor }]));

  const events = await db.calendarEvent.findMany({
    where: {
      ...eventVisibilityWhere(subject, scope.allClassIds),
      AND: [{ startsAt: { lt: to } }, { OR: [{ endsAt: { gt: from } }, { recurrence: { not: Prisma.AnyNull } }] }],
    },
    orderBy: { startsAt: "asc" },
  });

  const items: CalendarItem[] = [];
  for (const e of events) {
    const editable =
      e.ownerId === subject.userId ||
      (e.visibility === "CLASSROOM" && !!e.classroomId && scope.staffClassIds.includes(e.classroomId)) ||
      (e.visibility === "INSTITUTION" && subject.canInstitutionEvents);
    for (const o of occurrences(e, from, to)) {
      items.push({
        id: o.index ? `${e.id}:${o.index}` : e.id,
        kind: "event",
        title: e.title,
        start: o.start.toISOString(),
        end: o.end.toISOString(),
        allDay: e.allDay,
        type: e.type,
        location: e.location,
        description: e.description,
        classroom: e.classroomId ? (classMap.get(e.classroomId) ?? null) : null,
        href: null,
        eventId: e.id,
        visibility: e.visibility,
        editable,
        recurring: Boolean((e.recurrence as Recurrence)?.weekly),
        seriesStart: e.startsAt.toISOString(),
        seriesEnd: e.endsAt.toISOString(),
      });
    }
  }

  // Deadlines from published classwork. Students see work assigned to them,
  // guardians see work assigned to their children, staff see their classes' work.
  if (scope.allClassIds.length) {
    const work = await db.classwork.findMany({
      where: {
        deletedAt: null,
        status: "PUBLISHED",
        dueAt: { gte: from, lt: to },
        OR: [
          { classroomId: { in: scope.staffClassIds } },
          { classroomId: { in: scope.studentClassIds }, OR: [{ assignToAll: true }, { assignees: { some: { userId: subject.userId } } }] },
          { classroomId: { in: scope.guardianClassIds }, OR: [{ assignToAll: true }, { assignees: { some: { userId: { in: scope.childIds } } } }] },
        ],
      },
      select: { id: true, title: true, dueAt: true, classroomId: true, type: true },
    });
    for (const w of work) {
      items.push({
        id: `cw:${w.id}`,
        kind: "deadline",
        title: `${w.type === "QUIZ" ? "Quiz due" : "Due"}: ${w.title}`,
        start: w.dueAt!.toISOString(),
        end: w.dueAt!.toISOString(),
        allDay: false,
        type: "DEADLINE",
        location: null,
        description: null,
        classroom: classMap.get(w.classroomId) ?? null,
        href: `/classes/${w.classroomId}/classwork/${w.id}`,
        eventId: null,
        visibility: null,
        editable: false,
        recurring: false,
        seriesStart: null,
        seriesEnd: null,
      });
    }
    const quizzes = await db.quiz.findMany({
      where: {
        startsAt: { not: null, lt: to },
        OR: [{ endsAt: { gt: from } }, { endsAt: null, startsAt: { gte: from } }],
        classwork: {
          deletedAt: null,
          status: "PUBLISHED",
          OR: [
            { classroomId: { in: scope.staffClassIds } },
            { classroomId: { in: scope.studentClassIds }, OR: [{ assignToAll: true }, { assignees: { some: { userId: subject.userId } } }] },
            { classroomId: { in: scope.guardianClassIds } },
          ],
        },
      },
      select: { startsAt: true, endsAt: true, isExam: true, classwork: { select: { id: true, title: true, classroomId: true } } },
    });
    for (const q of quizzes) {
      const start = q.startsAt!;
      const end = q.endsAt ?? new Date(start.getTime() + 3600_000);
      items.push({
        id: `qz:${q.classwork.id}`,
        kind: "quiz",
        title: `${q.isExam ? "Exam" : "Quiz"} window: ${q.classwork.title}`,
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: false,
        type: "QUIZ",
        location: null,
        description: null,
        classroom: classMap.get(q.classwork.classroomId) ?? null,
        href: `/classes/${q.classwork.classroomId}/classwork/${q.classwork.id}`,
        eventId: null,
        visibility: null,
        editable: false,
        recurring: false,
        seriesStart: null,
        seriesEnd: null,
      });
    }
  }
  return items.sort((a, b) => a.start.localeCompare(b.start));
}

/** Timed items that occupy time (used for conflict detection and free-slot search). */
export function busyBlocks(items: CalendarItem[]) {
  return items
    .filter((i) => !i.allDay && i.kind !== "deadline" && i.start !== i.end)
    .map((i) => ({ id: i.id, eventId: i.eventId, title: i.title, start: new Date(i.start), end: new Date(i.end) }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

/**
 * Find the first gap of `minutes` length between `dayStart` and `dayEnd`
 * (both supplied by the browser so working hours follow the user's time
 * zone). Walks busy blocks in start order, tracking the latest end seen;
 * the first gap long enough wins. Starts no earlier than "now" (rounded up
 * to the next 15 minutes).
 */
export function firstFreeSlot(blocks: { start: Date; end: Date }[], dayStart: Date, dayEnd: Date, minutes: number) {
  const step = 15 * 60_000;
  const now = new Date(Math.ceil(Date.now() / step) * step);
  let cursor = new Date(Math.max(dayStart.getTime(), now.getTime()));
  const need = minutes * 60_000;
  for (const b of blocks) {
    if (b.end <= cursor) continue;
    if (b.start >= dayEnd) break;
    if (b.start.getTime() - cursor.getTime() >= need) break;
    if (b.end > cursor) cursor = new Date(Math.ceil(b.end.getTime() / step) * step);
  }
  const end = new Date(cursor.getTime() + need);
  return end <= dayEnd ? { start: cursor, end } : null;
}

// ── ICS feed ─────────────────────────────────────────────────────────────────

export function icsToken(userId: string) {
  return hmac(`calendar-feed:${userId}`);
}

export function verifyIcsToken(userId: string, token: string) {
  return safeEqual(icsToken(userId), token);
}

function icsDate(d: Date) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
function icsDay(d: Date) {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}
function esc(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}
function fold(line: string) {
  const out: string[] = [];
  for (let i = 0; i < line.length; i += 73) out.push((i ? " " : "") + line.slice(i, i + 73));
  return out.join("\r\n");
}

export function buildIcs(items: CalendarItem[], appUrl: string, name = "Klasio") {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Klasio//Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${esc(name)}`];
  const stamp = icsDate(new Date());
  for (const i of items) {
    const start = new Date(i.start);
    const end = new Date(i.end > i.start ? i.end : new Date(start.getTime() + 15 * 60_000).toISOString());
    lines.push("BEGIN:VEVENT", `UID:${i.id}@klasio`, `DTSTAMP:${stamp}`);
    if (i.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${icsDay(start)}`, `DTEND;VALUE=DATE:${icsDay(new Date(Math.max(end.getTime(), start.getTime() + 86400_000)))}`);
    } else {
      lines.push(`DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`);
    }
    lines.push(fold(`SUMMARY:${esc(i.classroom ? `${i.title} (${i.classroom.name})` : i.title)}`));
    if (i.location) lines.push(fold(`LOCATION:${esc(i.location)}`));
    if (i.description) lines.push(fold(`DESCRIPTION:${esc(i.description)}`));
    if (i.href) lines.push(fold(`URL:${appUrl}${i.href}`));
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
