import { z } from "zod";
import { zf } from "@/server/action";

export const saveEventSchema = z
  .object({
    eventId: zf.optionalText(64),
    title: zf.text(1, 200, "Title"),
    description: zf.optionalText(4000),
    location: zf.optionalText(200),
    type: z.enum(["CLASS", "EXAM", "EVENT", "ACTIVITY", "HOLIDAY", "REMINDER"]).default("EVENT"),
    visibility: z.enum(["PERSONAL", "CLASSROOM", "INSTITUTION"]).default("PERSONAL"),
    classroomId: zf.optionalText(64),
    allDay: zf.checkbox(),
    startsAt: z.preprocess((v) => (v ? new Date(String(v)) : undefined), z.date({ error: "Choose a start time." })),
    endsAt: z.preprocess((v) => (v ? new Date(String(v)) : undefined), z.date({ error: "Choose an end time." })),
    weekly: zf.checkbox(),
    until: zf.optionalDate(),
    remindMinutes: zf.optionalNumber(),
  })
  .refine((v) => v.endsAt >= v.startsAt, { path: ["endsAt"], message: "The end must be after the start." })
  .refine((v) => v.visibility !== "CLASSROOM" || Boolean(v.classroomId), { path: ["classroomId"], message: "Choose a class." })
  .refine((v) => v.endsAt.getTime() - v.startsAt.getTime() <= 31 * 86400_000, { path: ["endsAt"], message: "Events can last at most 31 days." });

export const eventIdSchema = z.object({ eventId: zf.id() });

export const conflictSchema = z.object({
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  excludeEventId: z.string().max(64).optional(),
});

export const freeSlotSchema = z.object({
  dayStart: z.coerce.date(),
  dayEnd: z.coerce.date(),
  minutes: z.coerce.number().int().min(5).max(600),
});
