import { z } from "zod";
import { zf } from "@/server/action";

const QTYPE = z.enum([
  "MULTIPLE_CHOICE",
  "MULTIPLE_SELECT",
  "TRUE_FALSE",
  "SHORT_ANSWER",
  "LONG_ANSWER",
  "ESSAY",
  "FILL_BLANK",
  "MATCHING",
  "ORDERING",
  "FILE_UPLOAD",
]);

export const quizSettingsSchema = z
  .object({
    classworkId: zf.id(),
    isExam: zf.checkbox(),
    durationMinutes: zf.optionalNumber().pipe(z.number().int().min(1, "Duration must be at least 1 minute.").max(600).optional()),
    startsAt: zf.optionalDate(),
    endsAt: zf.optionalDate(),
    attemptsAllowed: z.coerce.number().int().min(1, "Allow at least one attempt.").max(20),
    shuffleQuestions: zf.checkbox(),
    shuffleChoices: zf.checkbox(),
    passingScore: zf.optionalNumber().pipe(z.number().min(0).max(100, "Passing score is a percentage (0–100).").optional()),
    negativeMarking: zf.checkbox(),
    negativeFraction: z.coerce.number().min(0).max(1).default(0.25),
    autoSubmit: zf.checkbox(),
    releaseResults: z.enum(["IMMEDIATELY", "AFTER_DUE", "MANUAL"]),
    showExplanations: zf.checkbox(),
    requestFullscreen: zf.checkbox(),
    logVisibilityChanges: zf.checkbox(),
    oneQuestionAtATime: zf.checkbox(),
    preventBacktracking: zf.checkbox(),
    scorePolicy: z.enum(["best", "latest"]),
  })
  .refine((v) => !v.startsAt || !v.endsAt || v.startsAt < v.endsAt, { path: ["endsAt"], message: "The window must end after it opens." });

export const questionSaveSchema = z
  .object({
    quizId: z.string().max(64).optional(),
    bankId: z.string().max(64).optional(),
    questionId: z.string().max(64).optional(),
    type: QTYPE,
    prompt: zf.text(1, 5000, "Question"),
    imageUrl: z
      .string()
      .max(500)
      .optional()
      .transform((v) => v?.trim() || undefined)
      .refine((v) => !v || /^https:\/\//.test(v) || /^\/api\/files\/[\w-]+$/.test(v), "Image must be an uploaded file or an https link."),
    points: z.coerce.number().min(0).max(1000),
    explanation: zf.optionalText(5000),
    difficulty: z.enum(["easy", "medium", "hard"]).optional().nullable(),
    versionLabel: z
      .string()
      .max(8)
      .optional()
      .nullable()
      .transform((v) => v?.trim().toUpperCase() || null),
    categoryId: z.string().max(64).optional().nullable(),
    options: z.unknown(),
    answer: z.unknown(),
  })
  .refine((v) => Boolean(v.quizId) !== Boolean(v.bankId), { message: "Choose a quiz or a bank for this question." });

export const questionIdSchema = z.object({ questionId: zf.id() });
export const reorderQuestionsSchema = z.object({ quizId: zf.id(), questionIds: z.array(zf.id()).max(500) });
export const importQuestionsSchema = z.object({ quizId: zf.id(), questionIds: z.array(zf.id()).min(1, "Select at least one question.").max(200) });
export const saveToBankSchema = z.object({ quizId: zf.id(), bankId: zf.id(), questionIds: z.array(zf.id()).min(1, "Select at least one question.").max(200) });

export const accommodationSchema = z.object({
  quizId: zf.id(),
  userId: zf.id(),
  extraMinutes: z.coerce.number().int().min(0).max(600),
  extraAttempts: z.coerce.number().int().min(0).max(20),
  note: zf.optionalText(300),
});
export const removeAccommodationSchema = z.object({ quizId: zf.id(), userId: zf.id() });

export const classworkIdSchema = z.object({ classworkId: zf.id() });
export const attemptIdSchema = z.object({ attemptId: zf.id() });

export const saveAnswerSchema = z.object({
  attemptId: zf.id(),
  questionId: zf.id(),
  response: z.unknown(),
  timeSpentMs: z.coerce.number().int().min(0).max(6 * 3600_000).default(0),
  index: z.coerce.number().int().min(0).max(1000).default(0),
});

export const integrityEventSchema = z.object({
  attemptId: zf.id(),
  type: z.enum(["visibility_hidden", "visibility_visible", "fullscreen_exit", "fullscreen_denied", "copy", "paste"]),
});

export const gradeAnswerSchema = z.object({
  answerId: zf.id(),
  points: z.coerce.number().min(0).max(1000),
  feedback: zf.optionalText(4000),
});

export const saveTemplateSchema = z.object({ classworkId: zf.id(), title: zf.text(1, 120, "Template name"), shared: zf.checkbox() });
export const applyTemplateSchema = z.object({ classworkId: zf.id(), templateId: zf.id(), includeSettings: zf.checkbox() });
export const templateIdSchema = z.object({ templateId: zf.id() });

export const bankSchema = z.object({
  bankId: zf.optionalText(64),
  name: zf.text(1, 120, "Bank name"),
  description: zf.optionalText(1000),
  subjectId: zf.optionalText(64),
  visibility: z.enum(["PRIVATE", "DEPARTMENT", "INSTITUTION"]),
});
export const bankIdSchema = z.object({ bankId: zf.id() });
export const categorySchema = z.object({ bankId: zf.id(), name: zf.text(1, 80, "Category name") });
export const categoryIdSchema = z.object({ categoryId: zf.id() });
