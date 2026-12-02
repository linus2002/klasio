import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { safeEqual } from "@/server/crypto";
import { publishDue } from "@/server/scheduling";
import { runAutomations } from "@/features/automation/engine";
import { processDueDeletions } from "@/features/settings/server";
import { evaluateAchievements } from "@/features/gamification/server";
import { finalizeExpired, releaseDueResults } from "@/features/assessments/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Periodic background work. Vercel Cron calls this every 15 minutes (see
 * vercel.json) with `Authorization: Bearer $CRON_SECRET`. Any scheduler can be
 * used elsewhere (systemd timer, GitHub Actions, a container cron).
 */
async function tick(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  if (!env.CRON_SECRET || !safeEqual(header, `Bearer ${env.CRON_SECRET}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  const report: Record<string, unknown> = {};
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      report[name] = await fn();
    } catch (e) {
      console.error(`[cron] ${name} failed`, e);
      report[name] = { error: e instanceof Error ? e.message : String(e) };
    }
  };

  await step("publishDue", () => publishDue());
  await step("quizzes", async () => {
    // Finalise attempts whose time ran out while the student was away, and
    // release "after due date" results whose due date has passed.
    const now = new Date();
    const expired = await db.quizAttempt.findMany({ where: { status: "IN_PROGRESS", deadlineAt: { lt: now } }, distinct: ["quizId"], select: { quizId: true }, take: 200 });
    for (const a of expired) await finalizeExpired(a.quizId);
    const due = await db.quiz.findMany({
      where: { releaseResults: "AFTER_DUE", classwork: { dueAt: { lt: now }, deletedAt: null, submissions: { some: { returnedAt: null, status: { in: ["SUBMITTED", "LATE", "GRADED"] } } } } },
      include: { classwork: true },
      take: 200,
    });
    for (const q of due) await releaseDueResults(q);
    return { finalisedQuizzes: expired.length, released: due.length };
  });
  await step("automations", () => runAutomations());
  await step("deletions", () => processDueDeletions());
  await step("achievements", async () => {
    const since = new Date(Date.now() - 30 * 60_000);
    const active = await db.activityEvent.findMany({
      where: { createdAt: { gte: since }, institutionId: { not: null } },
      distinct: ["userId", "institutionId"],
      select: { userId: true, institutionId: true },
      take: 500,
    });
    let awarded = 0;
    for (const a of active) awarded += (await evaluateAchievements(a.userId, a.institutionId!)).length;
    return { usersChecked: active.length, awarded };
  });

  return NextResponse.json({ ok: true, ms: Date.now() - started, report });
}

export const GET = tick;
export const POST = tick;
