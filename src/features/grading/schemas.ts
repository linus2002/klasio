import { z } from "zod";
import { zf } from "@/server/action";
import { attachmentsField } from "@/lib/attachments";

export const draftGradeSchema = z.object({
  classworkId: zf.id(),
  studentId: zf.id(),
  grade: z.number().min(0).max(10000).nullable(),
});

export const gradeFormSchema = z.object({
  classworkId: zf.id(),
  studentId: zf.id(),
  grade: zf.optionalNumber(),
  feedback: zf.optionalText(20000),
  feedbackAttachments: attachmentsField,
  rubric: z.preprocess((v) => {
    if (typeof v !== "string" || !v) return [];
    try {
      return JSON.parse(v);
    } catch {
      return [];
    }
  }, z.array(z.object({ criterionId: zf.id(), levelId: z.string().max(64).nullable(), points: z.number().min(0).max(10000), comment: z.string().max(2000).optional() }))),
  intent: z.enum(["save", "return"]).default("save"),
});

export const returnManySchema = z.object({ classworkId: zf.id(), studentIds: z.array(zf.id()).min(1).max(500) });
export const revisionSchema = z.object({ classworkId: zf.id(), studentId: zf.id(), note: zf.optionalText(2000) });
export const similaritySchema = z.object({ classworkId: zf.id() });

export const rubricSchema = z.object({
  rubricId: zf.optionalText(64),
  title: zf.text(1, 160, "Rubric title"),
  criteria: z
    .array(
      z.object({
        title: z.string().trim().min(1, "Each criterion needs a title.").max(160),
        description: z.string().max(1000).optional(),
        levels: z
          .array(z.object({ label: z.string().trim().min(1, "Each level needs a label.").max(80), description: z.string().max(500).optional(), points: z.number().min(0).max(1000) }))
          .min(1, "Each criterion needs at least one level.")
          .max(10),
      }),
    )
    .min(1, "Add at least one criterion.")
    .max(30),
});
export const rubricIdSchema = z.object({ rubricId: zf.id() });

export const assignPeerSchema = z.object({ classworkId: zf.id() });
export const peerReviewSubmitSchema = z.object({
  reviewId: zf.id(),
  feedback: zf.text(1, 5000, "Feedback"),
  score: zf.optionalNumber(),
  rubric: z.preprocess((v) => {
    if (typeof v !== "string" || !v) return [];
    try {
      return JSON.parse(v);
    } catch {
      return [];
    }
  }, z.array(z.object({ criterionId: zf.id(), points: z.number().min(0).max(1000), comment: z.string().max(1000).optional() }))),
});
export const hidePeerSchema = z.object({ reviewId: zf.id(), hidden: z.boolean() });
