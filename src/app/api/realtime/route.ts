import { db } from "@/server/db";
import { getViewer } from "@/server/authz/viewer";
import { channels, subscribe, type RealtimeEvent } from "@/server/realtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Server-Sent Events stream for the signed-in user. Subscribes to the user's
 * own channel plus every classroom they actively belong to. Clients reconnect
 * automatically (EventSource) if the connection drops.
 */
export async function GET(req: Request) {
  const viewer = await getViewer();
  if (!viewer) return new Response("Unauthorized", { status: 401 });

  const memberships = await db.classroomMember.findMany({
    where: { userId: viewer.user.id, status: "ACTIVE" },
    select: { classroomId: true },
  });
  const names = [channels.user(viewer.user.id), ...memberships.map((m) => channels.classroom(m.classroomId))];

  const encoder = new TextEncoder();
  let cleanup: (() => void) | undefined;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: RealtimeEvent | { type: "ready" | "ping" }) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          cleanup?.();
        }
      };
      const unsubscribe = await subscribe(names, send);
      const ping = setInterval(() => send({ type: "ping" }), 25_000);
      cleanup = () => {
        clearInterval(ping);
        unsubscribe();
      };
      send({ type: "ready" });
      req.signal.addEventListener("abort", () => {
        cleanup?.();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
