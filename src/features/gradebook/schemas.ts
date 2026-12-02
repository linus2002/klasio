import { z } from "zod";
import { zf } from "@/server/action";

export const draftGradeSchema = z.object({
  classworkId: zf.id(),
  studentId: zf.id(),
  grade: z.number().min(0).max(10000).nullable(),
});

export const returnGradesSchema = z.object({
  classworkId: zf.id(),
  studentIds: z.array(zf.id()).max(1000).optional(),
});

export const categorySchema = z.object({
  classroomId: zf.id(),
  name: zf.text(1, 60, "Category name"),
  weight: z.preprocess((v) => (v === "" || v === undefined ? 0 : Number(v)), z.number().min(0, "Weight can't be negative.").max(100, "Weight can be at most 100.")),
});

export const updateCategorySchema = categorySchema.omit({ classroomId: true }).extend({ categoryId: zf.id() });
export const categoryIdSchema = z.object({ categoryId: zf.id() });

export const gradingOptionsSchema = z.object({
  classroomId: zf.id(),
  gradingMethod: z.enum(["total_points", "weighted", "ungraded"]),
  gradingScaleId: zf.optionalText(64),
  missingAsZero: zf.checkbox(),
  attendanceWeight: z.preprocess((v) => (v === "" || v === undefined ? 0 : Number(v)), z.number().int().min(0).max(50, "Attendance can count for at most 50%.")),
});
