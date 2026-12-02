import { z } from "zod";
import { zf } from "@/server/action";

const status = z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED"]);

export const createSessionSchema = z.object({
  classroomId: zf.id(),
  date: z.preprocess((v) => (v ? new Date(String(v)) : new Date()), z.date("Choose a date.")),
  title: zf.optionalText(120),
});

export const saveRegisterSchema = z.object({
  sessionId: zf.id(),
  records: z
    .array(z.object({ studentId: zf.id(), status, note: z.string().trim().max(300).optional() }))
    .min(1, "Mark at least one student.")
    .max(500),
  reason: z.string().trim().max(300).optional(),
});

export const openCheckInSchema = z.object({
  sessionId: zf.id(),
  lateAfterMinutes: z.number().int().min(0).max(240).nullable(),
  requireLocation: z.boolean(),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  radiusMeters: z.number().int().min(20).max(2000).nullable(),
});

export const sessionIdSchema = z.object({ sessionId: zf.id() });
export const closeSessionSchema = z.object({ sessionId: zf.id(), markAbsent: z.boolean() });

export const checkInSchema = z.object({
  code: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.string().min(4, "Enter the code shown by your teacher.").max(12)),
  sessionId: zf.optionalText(64),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  accuracy: z.number().min(0).max(100000).nullable().optional(),
});
