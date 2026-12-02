import { NextResponse } from "next/server";
import { z } from "zod";
import { getViewer } from "@/server/authz/viewer";
import { AppError } from "@/server/errors";
import {
  aiErrorMessage,
  assertAiAllowed,
  classroomContext,
  logInteraction,
  streamChat,
  teacherSystemPrompt,
  tutorSystemPrompt,
} from "@/features/ai/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  mode: z.enum(["student_tutor", "teacher_assistant"]),
  classroomId: z.string().max(64).nullish(),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(12000) }))
    .min(1)
    .max(40),
});

/**
 * Streams the assistant's reply as plain UTF-8 text chunks. Errors before the
 * stream starts return JSON { error } with a 4xx/5xx status.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(req.url).host) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { mode, classroomId, messages } = parsed.data;
  if (messages[messages.length - 1]!.role !== "user") return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  try {
    await assertAiAllowed(viewer, mode, classroomId);
  } catch (e) {
    const status = e instanceof AppError && e.code === "RATE_LIMITED" ? 429 : 403;
    return NextResponse.json({ error: aiErrorMessage(e) }, { status });
  }

  const context = classroomId ? await classroomContext(classroomId) : undefined;
  const system =
    mode === "student_tutor"
      ? tutorSystemPrompt({ mode: viewer.policy.aiStudentMode, studentName: viewer.user.name, context })
      : teacherSystemPrompt({ teacherName: viewer.user.name, context });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let text = "";
      try {
        const s = streamChat(system, messages, mode === "teacher_assistant" ? "medium" : "low");
        req.signal.addEventListener("abort", () => s.abort());
        for await (const event of s) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            text += event.delta.text;
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        const final = await s.finalMessage();
        if (final.stop_reason === "refusal") {
          const note = "\n\nI can't help with that one. Try asking in a different way, or ask your teacher.";
          text += note;
          controller.enqueue(encoder.encode(note));
        }
        await logInteraction({
          viewer,
          mode,
          task: "chat",
          classroomId,
          prompt: messages[messages.length - 1]!.content,
          response: text,
          inputTokens: final.usage.input_tokens,
          outputTokens: final.usage.output_tokens,
          model: final.model,
          blocked: final.stop_reason === "refusal",
        });
      } catch (e) {
        if (!req.signal.aborted) controller.enqueue(encoder.encode(`${text ? "\n\n" : ""}⚠ ${aiErrorMessage(e)}`));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
