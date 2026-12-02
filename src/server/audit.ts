import "server-only";
import { headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

/** Append an audit log entry. Never throws — audit failures are logged only. */
export async function audit(entry: {
  actorId?: string | null;
  institutionId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
}) {
  let ip: string | null = null;
  try {
    ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  } catch {
    // Outside a request (cron jobs, seed script)
  }
  await db.auditLog.create({ data: { ...entry, ipAddress: ip } }).catch((e) => console.error("[audit]", e));
}
