import { z } from "zod";
import { zf } from "@/server/action";
import { attachmentsField } from "@/lib/attachments";

export const CLASSWORK_TYPES = ["ASSIGNMENT", "QUIZ", "QUESTION", "MATERIAL", "OFFLINE"] as const;

const choicesField = z.preprocess(
  (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]),
  z.array(z.string().trim().max(300)),
);

export const classworkFormSchema = z
  .object({
    classroomId: zf.id(),
    classworkId: zf.optionalText(64),
    type: z.enum(CLASSWORK_TYPES),
    title: zf.text(1, 200, "Title"),
    instructions: zf.optionalText(20000),
    attachments: attachmentsField,
    topicId: zf.optionalText(64),
    newTopic: zf.optionalText(80),
    graded: zf.checkbox(),
    maxPoints: zf.optionalNumber(),
    gradeCategoryId: zf.optionalText(64),
    rubricId: zf.optionalText(64),
    dueAt: zf.optionalDate(),
    allowLate: zf.checkbox(),
    allowResubmission: zf.checkbox(),
    assignToAll: z.preprocess((v) => v !== "selected", z.boolean()),
    assigneeIds: zf.ids(),
    publishMode: z.enum(["now", "schedule", "draft"]).default("now"),
    publishAt: zf.optionalDate(),
    questionKind: z.enum(["short", "choice"]).default("short"),
    choices: choicesField,
    studentsCanReply: zf.checkbox(),
    peerEnabled: zf.checkbox(),
    peerReviewers: zf.optionalNumber(),
    peerAnonymous: zf.checkbox(),
    peerDueAt: zf.optionalDate(),
  })
  .superRefine((v, ctx) => {
    const gradedType = v.type === "ASSIGNMENT" || v.type === "QUESTION" || v.type === "OFFLINE" || v.type === "QUIZ";
    if (gradedType && v.graded && (v.maxPoints === undefined || v.maxPoints <= 0 || v.maxPoints > 10000)) {
      ctx.addIssue({ code: "custom", path: ["maxPoints"], message: "Enter points between 1 and 10000, or mark as ungraded." });
    }
    if (v.publishMode === "schedule" && (!v.publishAt || v.publishAt.getTime() < Date.now())) {
      ctx.addIssue({ code: "custom", path: ["publishAt"], message: "Choose a future publish time." });
    }
    if (v.dueAt && v.publishMode === "schedule" && v.publishAt && v.dueAt < v.publishAt) {
      ctx.addIssue({ code: "custom", path: ["dueAt"], message: "The due date must be after the publish time." });
    }
    if (!v.assignToAll && v.assigneeIds.length === 0) {
      ctx.addIssue({ code: "custom", path: ["assigneeIds"], message: "Select at least one student." });
    }
    if (v.type === "QUESTION" && v.questionKind === "choice" && v.choices.filter(Boolean).length < 2) {
      ctx.addIssue({ code: "custom", path: ["choices"], message: "Add at least two choices." });
    }
  });

export const classworkIdSchema = z.object({ classworkId: zf.id() });
export const moveClassworkSchema = z.object({ classworkId: zf.id(), topicId: z.string().max(64).nullable() });
export const reorderClassworkSchema = z.object({
  classroomId: zf.id(),
  topicId: z.string().max(64).nullable(),
  classworkIds: z.array(zf.id()).max(500),
});
export const templateSchema = z.object({ classworkId: zf.id(), shared: z.boolean().default(false) });
export const fromTemplateSchema = z.object({ classroomId: zf.id(), templateId: zf.id() });
export const deleteTemplateSchema = z.object({ templateId: zf.id() });

export const draftSchema = z.object({
  classworkId: zf.id(),
  text: z.string().max(100_000),
  baseRevision: z.number().int().min(0),
  force: z.boolean().default(false),
});

export const turnInSchema = z.object({
  classworkId: zf.id(),
  text: z.string().max(100_000).optional(),
  attachments: attachmentsField,
  answer: z.string().max(5000).optional(),
});

export const classCommentSchema = z.object({ classworkId: zf.id(), body: zf.text(1, 4000, "Comment") });
export const privateCommentSchema = z.object({ submissionId: zf.id(), body: zf.text(1, 4000, "Comment") });
export const startPrivateSchema = z.object({ classworkId: zf.id(), body: zf.text(1, 4000, "Comment") });
