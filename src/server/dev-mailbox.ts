import "server-only";
import { headers } from "next/headers";
import { env, features } from "./env";

/**
 * Whether the local mailbox (/dev/mailbox) may be shown.
 *
 * - Development: always.
 * - Production build: only when LOCAL_MAILBOX=true, no SMTP server is
 *   configured, and the request is addressed to localhost — so running the
 *   fast production build on your own machine still lets you read
 *   verification and reset emails, while a real deployment never exposes them.
 */
export async function mailboxEnabled(): Promise<boolean> {
  if (env.NODE_ENV !== "production") return true;
  if (!env.LOCAL_MAILBOX || features.smtp) return false;
  try {
    const host = ((await headers()).get("host") ?? "").split(":")[0];
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}
