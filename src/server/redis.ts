import "server-only";
import type Redis from "ioredis";

let client: Redis | null | undefined;

/** Lazily connect to Redis if REDIS_URL is set; returns null otherwise. */
export async function getRedis(): Promise<Redis | null> {
  if (client !== undefined) return client;
  const url = process.env.REDIS_URL;
  if (!url) return (client = null);
  const { default: IORedis } = await import("ioredis");
  client = new IORedis(url, { maxRetriesPerRequest: 2 });
  client.on("error", (e) => console.error("[redis]", e.message));
  return client;
}
