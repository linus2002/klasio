import "server-only";
import { headers } from "next/headers";
import { AppError } from "./errors";
import { getRedis } from "./redis";

type Bucket = { count: number; resetAt: number };
const memory = new Map<string, Bucket>();

/**
 * Fixed-window rate limiter. Uses Redis when REDIS_URL is configured so limits
 * are shared across instances; otherwise falls back to process memory.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<{ ok: boolean; remaining: number }> {
  const redis = await getRedis();
  if (redis) {
    const k = `rl:${key}`;
    const count = await redis.incr(k);
    if (count === 1) await redis.expire(k, windowSeconds);
    return { ok: count <= limit, remaining: Math.max(0, limit - count) };
  }
  const now = Date.now();
  const bucket = memory.get(key);
  if (!bucket || bucket.resetAt < now) {
    memory.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    if (memory.size > 10_000) for (const [k, b] of memory) if (b.resetAt < now) memory.delete(k);
    return { ok: true, remaining: limit - 1 };
  }
  bucket.count++;
  return { ok: bucket.count <= limit, remaining: Math.max(0, limit - bucket.count) };
}

export async function enforceRateLimit(key: string, limit: number, windowSeconds: number) {
  const { ok } = await rateLimit(key, limit, windowSeconds);
  if (!ok) throw new AppError("Too many attempts. Please wait a moment and try again.", "RATE_LIMITED");
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}
