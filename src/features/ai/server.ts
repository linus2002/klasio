import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { db } from "@/server/db";
import { env, features } from "@/server/env";
import { AppError } from "@/server/errors";
import { enforceRateLimit } from "@/server/rate-limit";
import type { Viewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";

/**
 * AI service. All model calls go through this module so policy checks,
 * rate limits, safety framing and logging (AiInteraction) are applied
 * consistently.
 *
 * Model: AI_MODEL (default claude-opus-5-5). Server-side refusal fallbacks are
 * enabled ("default" routing) so a safety decline is retried on a suitable
 * fallback model inside the same call; a final `refusal` is surfaced to the
 * user as a polite message.
 */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;
function anthropic() {
  if (!features.ai) throw new AppError("The AI assistant isn't configured on this server. An administrator needs to set ANTHROPIC_API_KEY.", "UNAVAILABLE");
  return (client ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }));
}

export type AiMode = "student_tutor" | "teacher_assistant";

/**
 * Check that the viewer may use the assistant in this mode (and classroom).
 * Students are blocked while they have a quiz attempt in progress.
 */
export async function assertAiAllowed(viewer: Viewer, mode: AiMode, classroomId?: string | null) {
  if (!features.ai) throw new AppError("The AI assistant isn't configured on this server yet.", "UNAVAILABLE");
  if (!viewer.institution) throw new AppError("Join an institution to use the assistant.", "FORBIDDEN");
  if (mode === "student_tutor") {
    if (!viewer.policy.aiStudentAssistant || !viewer.can("ai.student")) throw new AppError("Your institution has turned off the learning assistant.", "FORBIDDEN");
    const active = await db.quizAttempt.findFirst({ where: { studentId: viewer.user.id, status: "IN_PROGRESS", OR: [{ deadlineAt: null }, { deadlineAt: { gt: new Date() } }] } });
    if (active) throw new AppError("The assistant is paused while you have a quiz in progress.", "FORBIDDEN");
  } else {
    if (!viewer.policy.aiTeacherAssistant || !viewer.can("ai.teacher")) throw new AppError("Your institution has turned off the teacher assistant.", "FORBIDDEN");
  }
  if (classroomId) {
    const access = await getClassroomAccess(viewer, classroomId);
    if (!access) throw new AppError("Class not found.", "NOT_FOUND");
    if (mode === "student_tutor" && !access.settings.aiAssistant) throw new AppError("Your teacher has turned off the assistant for this class.", "FORBIDDEN");
    if (mode === "teacher_assistant" && !access.can.staff) throw new AppError("Only class staff can use the teacher assistant here.", "FORBIDDEN");
  }
  await enforceRateLimit(`ai:${viewer.user.id}`, mode === "teacher_assistant" ? 60 : 40, 3600);
}

const SAFETY = `Safety and tone:
- You are part of Klasio, a school learning platform. Users may be minors. Keep content age-appropriate, kind and encouraging.
- Do not ask for or repeat personal information (addresses, phone numbers, passwords). If a student shares something suggesting they are unsafe or in distress, respond with care and encourage them to talk to a trusted adult, teacher or school counsellor.
- If you are unsure about a fact, say so. Never invent sources, quotations or citations.
- Use plain language, short paragraphs and Markdown-free plain text with simple numbered or dashed lists.`;

export function tutorSystemPrompt(opts: { mode: "guided" | "open"; studentName: string; context?: string }) {
  const integrity =
    opts.mode === "guided"
      ? `Academic integrity (guided mode — set by the institution):
- Your job is to help the student learn, not to do graded work for them.
- If a request looks like a graded assignment, quiz or exam question (or asks you to write an essay, solve a problem set, or produce work to submit), do not give the final answer or finished text. Instead: identify the concept, ask a guiding question, give a hint or a worked example on a *different but similar* problem, and invite the student to try the next step.
- For concepts, explanations, study strategies, practice questions you generate yourself, and feedback on the student's own attempt, help fully.`
      : `Academic integrity:
- Prefer step-by-step explanations that build understanding. If a request is clearly for work to be submitted for a grade, coach instead of producing the final submission.`;
  return `You are a patient learning coach for ${opts.studentName.split(" ")[0]}, a student.
${integrity}
${SAFETY}
${opts.context ? `\nClass context (titles of current work and materials; may help you tailor examples):\n${opts.context}` : ""}`;
}

export function teacherSystemPrompt(opts: { teacherName: string; context?: string }) {
  return `You are a teaching assistant helping ${opts.teacherName}, a teacher, prepare and review classroom work.
- Produce practical, curriculum-aligned drafts that the teacher will review and edit before using. Make reasonable assumptions and state them briefly.
- Write student-facing text in clear, encouraging, age-appropriate language.
- Feedback drafts must be specific, constructive and reference the student's actual work; never disparage the student.
- When summarising class data, describe patterns and suggest supportive actions. Never label a student or recommend a consequential decision (grades, discipline, placement) based only on data.
${SAFETY}
${opts.context ? `\nContext:\n${opts.context}` : ""}`;
}

export async function logInteraction(entry: {
  viewer: Viewer;
  mode: AiMode;
  task: string;
  classroomId?: string | null;
  prompt: string;
  response?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  model?: string;
  blocked?: boolean;
}) {
  await db.aiInteraction.create({
    data: {
      userId: entry.viewer.user.id,
      institutionId: entry.viewer.institution?.id ?? null,
      classroomId: entry.classroomId ?? null,
      mode: entry.mode,
      task: entry.task,
      prompt: entry.prompt.slice(0, 8000),
      response: entry.response?.slice(0, 20000) ?? null,
      model: entry.model ?? env.AI_MODEL,
      inputTokens: entry.inputTokens,
      outputTokens: entry.outputTokens,
      blocked: entry.blocked ?? false,
    },
  });
  if (entry.mode === "student_tutor") {
    await db.activityEvent.create({ data: { userId: entry.viewer.user.id, institutionId: entry.viewer.institution?.id ?? null, classroomId: entry.classroomId ?? null, type: "ai_session" } });
  }
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

/** Start a streamed chat completion (with refusal fallbacks). */
export function streamChat(system: string, turns: ChatTurn[], effort: "low" | "medium" | "high" = "medium") {
  return anthropic().beta.messages.stream({
    model: env.AI_MODEL,
    max_tokens: 64000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort },
    system,
    messages: turns,
  });
}

/** Structured generation validated against a zod schema (with refusal fallbacks). */
export async function generateStructured<S extends z.ZodType>(system: string, prompt: string, schema: S, effort: "low" | "medium" | "high" = "high") {
  const response = await anthropic().beta.messages.parse({
    model: env.AI_MODEL,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort, format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: "user", content: prompt }],
  });
  if (response.stop_reason === "refusal") {
    throw new AppError("The assistant couldn't help with that request. Try rephrasing it.");
  }
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new AppError("The assistant's response was incomplete. Try a smaller request.");
  }
  return {
    data: response.parsed_output as z.infer<S>,
    usage: { input: response.usage.input_tokens, output: response.usage.output_tokens },
    model: response.model,
  };
}

/** Map SDK errors to user-safe messages. */
export function aiErrorMessage(e: unknown): string {
  if (e instanceof AppError) return e.message;
  if (e instanceof Anthropic.RateLimitError) return "The assistant is busy right now. Please try again in a minute.";
  if (e instanceof Anthropic.AuthenticationError) return "The assistant isn't configured correctly. Please contact an administrator.";
  if (e instanceof Anthropic.APIError) return "The assistant is temporarily unavailable. Please try again.";
  console.error("[ai]", e);
  return "Something went wrong with the assistant. Please try again.";
}

/** Short text context about a class for prompt grounding (titles only — no student data). */
export async function classroomContext(classroomId: string) {
  const c = await db.classroom.findUnique({
    where: { id: classroomId },
    select: {
      name: true,
      subject: { select: { name: true } },
      topics: { select: { name: true }, orderBy: { position: "asc" }, take: 20 },
      classwork: { where: { deletedAt: null, status: "PUBLISHED" }, select: { title: true, type: true }, orderBy: { createdAt: "desc" }, take: 25 },
    },
  });
  if (!c) return "";
  return [
    `Class: ${c.name}${c.subject ? ` (${c.subject.name})` : ""}`,
    c.topics.length ? `Topics: ${c.topics.map((t) => t.name).join("; ")}` : "",
    c.classwork.length ? `Recent work: ${c.classwork.map((w) => `${w.title} [${w.type.toLowerCase()}]`).join("; ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
