"use server";

import { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionInstitutionViewer, type Viewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";
import { notify } from "@/server/notifications";
import { classroomStudentIds } from "@/features/classrooms/server";
import { busyBlocks, firstFreeSlot, getCalendarItems, type CalendarSubject } from "./server";
import { conflictSchema, eventIdSchema, freeSlotSchema, saveEventSchema } from "./schemas";

function subjectOf(viewer: Viewer): CalendarSubject {
  return {
    userId: viewer.user.id,
    institutionIds: viewer.institution ? [viewer.institution.id] : [],
    canInstitutionEvents: viewer.can("calendar.institution") || viewer.isSystemAdmin,
  };
}

async function assertCanEdit(viewer: Viewer, ev: { ownerId: string; visibility: string; classroomId: string | null; institutionId: string }) {
  if (viewer.institution?.id !== ev.institutionId) throw notFound();
  if (ev.ownerId === viewer.user.id) return;
  if (ev.visibility === "CLASSROOM" && ev.classroomId) {
    const access = await getClassroomAccess(viewer, ev.classroomId);
    if (access?.can.teach) return;
  }
  if (ev.visibility === "INSTITUTION" && (viewer.can("calendar.institution") || viewer.isSystemAdmin)) return;
  throw forbidden("You can't change this event.");
}

export const saveEventAction = defineAction(saveEventSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  let classroomId: string | null = null;
  if (input.visibility === "CLASSROOM") {
    const access = await getClassroomAccess(viewer, input.classroomId!);
    if (!access?.can.teach) throw forbidden("Only the class's teachers can add class events.");
    classroomId = access.classroom.id;
  }
  if (input.visibility === "INSTITUTION" && !viewer.can("calendar.institution") && !viewer.isSystemAdmin) {
    throw forbidden("You don't have permission to add institution-wide events.");
  }
  const startsAt = input.startsAt;
  let endsAt = input.endsAt;
  if (input.allDay) {
    // All-day: the client sends local midnight for the first and last day; store the full span.
    endsAt = new Date(Math.max(endsAt.getTime(), startsAt.getTime()) + 86400_000 - 60_000);
  }
  if (input.until && input.until < startsAt) throw new AppError("The repeat end date must be after the event starts.", "BAD_REQUEST", { until: ["Must be after the start."] });
  const data = {
    title: input.title,
    description: input.description ?? null,
    location: input.location ?? null,
    type: input.type,
    visibility: input.visibility,
    classroomId,
    allDay: input.allDay,
    startsAt,
    endsAt,
    recurrence: input.weekly ? ({ weekly: true, until: input.until?.toISOString() } as Prisma.InputJsonValue) : undefined,
    remindMinutes: input.remindMinutes ?? null,
  };
  let id: string;
  if (input.eventId) {
    const ev = await db.calendarEvent.findUnique({ where: { id: input.eventId } });
    if (!ev) throw notFound("Event not found.");
    await assertCanEdit(viewer, ev);
    await db.calendarEvent.update({ where: { id: ev.id }, data: { ...data, recurrence: input.weekly ? data.recurrence : Prisma.DbNull } });
    id = ev.id;
  } else {
    const ev = await db.calendarEvent.create({ data: { ...data, institutionId: viewer.institution.id, ownerId: viewer.user.id } });
    id = ev.id;
  }
  // Let affected people know about class and institution events (not personal ones).
  if (classroomId) {
    await notify({
      userIds: await classroomStudentIds(classroomId),
      institutionId: viewer.institution.id,
      category: "CALENDAR",
      title: `${input.eventId ? "Updated" : "New"} class event: ${input.title}`,
      body: input.location ? `Location: ${input.location}` : undefined,
      link: `/calendar?view=day&date=${startsAt.toISOString().slice(0, 10)}`,
      groupKey: `event:${id}`,
      excludeUserId: viewer.user.id,
    });
  }
  return ok(id, input.eventId ? "Event updated." : "Event added.");
});

export const deleteEventAction = defineAction(eventIdSchema, async ({ eventId }) => {
  const viewer = await actionInstitutionViewer();
  const ev = await db.calendarEvent.findUnique({ where: { id: eventId } });
  if (!ev) throw notFound("Event not found.");
  await assertCanEdit(viewer, ev);
  await db.calendarEvent.delete({ where: { id: eventId } });
  return ok(null, "Event deleted.");
});

/** Non-blocking: returns timed items that overlap the proposed time. */
export const checkConflictsAction = defineAction(conflictSchema, async ({ startsAt, endsAt, excludeEventId }) => {
  const viewer = await actionInstitutionViewer();
  if (endsAt <= startsAt) return ok([]);
  const items = await getCalendarItems(subjectOf(viewer), new Date(startsAt.getTime() - 86400_000), new Date(endsAt.getTime() + 86400_000));
  const conflicts = busyBlocks(items)
    .filter((b) => b.eventId !== excludeEventId && b.start < endsAt && b.end > startsAt)
    .map((b) => ({ title: b.title, start: b.start.toISOString(), end: b.end.toISOString() }));
  return ok(conflicts);
});

export const findFreeSlotAction = defineAction(freeSlotSchema, async ({ dayStart, dayEnd, minutes }) => {
  const viewer = await actionInstitutionViewer();
  if (dayEnd <= dayStart) throw new AppError("Invalid day range.");
  const items = await getCalendarItems(subjectOf(viewer), dayStart, dayEnd);
  const slot = firstFreeSlot(busyBlocks(items), dayStart, dayEnd, minutes);
  if (!slot) return ok(null, "No free slot of that length on this day.");
  return ok({ start: slot.start.toISOString(), end: slot.end.toISOString() });
});
