import { z } from "zod";
import { zf } from "@/server/action";

// ── Output schemas (what the model must return) ───────────────────────────────

export const flashcardsOut = z.object({
  title: z.string(),
  cards: z.array(z.object({ front: z.string(), back: z.string() })),
});

export const practiceOut = z.object({
  title: z.string(),
  questions: z.array(
    z.object({
      question: z.string(),
      choices: z.array(z.string()).describe("2-5 choices for multiple choice; empty array for open questions"),
      answer: z.string().describe("The correct choice text or a model answer"),
      explanation: z.string(),
    }),
  ),
});

export const studyGuideOut = z.object({
  title: z.string(),
  overview: z.string(),
  sections: z.array(z.object({ heading: z.string(), points: z.array(z.string()) })),
  keyTerms: z.array(z.object({ term: z.string(), definition: z.string() })),
  selfCheck: z.array(z.string()).describe("Short self-check questions without answers"),
});

export const summaryOut = z.object({
  summary: z.string(),
  keyPoints: z.array(z.string()),
});

export const mistakesOut = z.object({
  whatWentWell: z.array(z.string()),
  misconceptions: z.array(z.object({ issue: z.string(), whyItMatters: z.string(), howToFix: z.string() })),
  practiceSuggestion: z.string(),
});

export const assignmentOut = z.object({
  title: z.string(),
  instructions: z.string(),
  suggestedPoints: z.number(),
  successCriteria: z.array(z.string()),
});

export const quizOut = z.object({
  title: z.string(),
  questions: z.array(
    z.object({
      type: z.enum(["MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER"]),
      prompt: z.string(),
      choices: z.array(z.string()).describe("Answer choices for MULTIPLE_CHOICE; empty otherwise"),
      correctChoiceIndex: z.number().int().describe("Index into choices for MULTIPLE_CHOICE; -1 otherwise"),
      trueFalseAnswer: z.boolean().describe("Correct answer for TRUE_FALSE; false otherwise"),
      acceptedAnswers: z.array(z.string()).describe("Accepted answers for SHORT_ANSWER; empty otherwise"),
      explanation: z.string(),
      difficulty: z.enum(["easy", "medium", "hard"]),
    }),
  ),
});

export const rubricOut = z.object({
  title: z.string(),
  criteria: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      levels: z.array(z.object({ label: z.string(), description: z.string(), points: z.number() })),
    }),
  ),
});

export const lessonOut = z.object({
  title: z.string(),
  objectives: z.array(z.string()),
  sections: z.array(z.object({ title: z.string(), minutes: z.number(), activities: z.array(z.string()) })),
  materials: z.array(z.string()),
  assessment: z.string(),
  differentiation: z.array(z.string()),
});

export const feedbackOut = z.object({
  feedback: z.string().describe("Feedback addressed to the student, 80-180 words"),
  strengths: z.array(z.string()),
  nextSteps: z.array(z.string()),
});

export const classSummaryOut = z.object({
  overview: z.string(),
  patterns: z.array(z.string()),
  studentsToCheckIn: z.array(z.object({ ref: z.string().describe("The pseudonym exactly as given, e.g. Student 3"), reason: z.string(), supportiveAction: z.string() })),
  remediationActivities: z.array(z.object({ title: z.string(), description: z.string() })),
});

// ── Input schemas (action parameters) ────────────────────────────────────────

const classroomId = zf.optionalText(64);
const topic = zf.text(2, 4000, "Topic or text");

export const studentToolSchema = z.object({
  task: z.enum(["flashcards", "practice", "study_guide", "summarize", "mistakes"]),
  topic,
  classroomId,
  count: z.coerce.number().int().min(3).max(20).default(8),
});

export const teacherToolSchema = z.object({
  task: z.enum(["assignment", "quiz", "rubric", "lesson"]),
  topic,
  gradeLevel: zf.optionalText(80),
  classroomId,
  count: z.coerce.number().int().min(3).max(20).default(6),
});

export const feedbackSchema = z.object({ submissionId: zf.id() });
export const classSummarySchema = z.object({ classroomId: zf.id() });

export const saveDraftSchema = z.object({
  classroomId: zf.id(),
  kind: z.enum(["assignment", "quiz", "rubric"]),
  /** JSON of the (teacher-edited) generated object */
  payload: z.string().min(2).max(200_000),
});

export const summarizeResourceSchema = z.object({ resourceId: zf.id() });
