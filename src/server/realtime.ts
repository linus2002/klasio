import "server-only";
import { EventEmitter } from "node:events";
import { getRedis } from "./redis";

/**
 * Real-time fan-out. Events are published to per-user and per-classroom
 * channels and delivered to browsers over Server-Sent Events (/api/realtime).
 *
 * Single instance: an in-process EventEmitter.
 * Multiple instances: set REDIS_URL — events are relayed through Redis pub/sub
 * so every instance delivers to its own connected clients.
 */
export type RealtimeEvent =
  | { type: "notification"; unread: number; title?: string; link?: string | null }
  | { type: "message"; conversationId: string; messageId: string }
  | { type: "message_read"; conversationId: string }
  | { type: "stream"; classroomId: string; postId?: string }
  | { type: "attendance"; classroomId: string; sessionId: string }
  | { type: "submission"; classroomId: string; classworkId: string };

type Envelope = { channel: string; event: RealtimeEvent; origin: string };

const ORIGIN = Math.random().toString(36).slice(2);
const g = globalThis as unknown as { __klasioBus?: EventEmitter; __klasioRedisSub?: boolean };
const bus = g.__klasioBus ?? (g.__klasioBus = new EventEmitter());
bus.setMaxListeners(0);

async function ensureRedisRelay() {
  if (g.__klasioRedisSub) return;
  const redis = await getRedis();
  if (!redis) return;
  g.__klasioRedisSub = true;
  const sub = redis.duplicate();
  await sub.subscribe("klasio:realtime");
  sub.on("message", (_ch, raw) => {
    try {
      const env = JSON.parse(raw) as Envelope;
      if (env.origin !== ORIGIN) bus.emit(env.channel, env.event);
    } catch {
      /* ignore malformed */
    }
  });
}

export const channels = {
  user: (id: string) => `user:${id}`,
  classroom: (id: string) => `classroom:${id}`,
};

export async function publish(channel: string, event: RealtimeEvent) {
  bus.emit(channel, event);
  const redis = await getRedis();
  if (redis) {
    await ensureRedisRelay();
    await redis.publish("klasio:realtime", JSON.stringify({ channel, event, origin: ORIGIN } satisfies Envelope)).catch(() => {});
  }
}

export async function subscribe(channelNames: string[], listener: (event: RealtimeEvent) => void) {
  await ensureRedisRelay();
  for (const c of channelNames) bus.on(c, listener);
  return () => {
    for (const c of channelNames) bus.off(c, listener);
  };
}
