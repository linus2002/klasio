import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { resolvePermissions } from "@/server/authz/permissions";
import { rateLimit } from "@/server/rate-limit";
import { buildIcs, getCalendarItems, verifyIcsToken } from "@/features/calendar/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Private, read-only iCalendar feed for subscription from Google Calendar,
 * Outlook, Apple Calendar etc. Authenticated by an HMAC token derived from the
 * user id and AUTH_SECRET (calendar clients can't send cookies). Rotating
 * AUTH_SECRET invalidates every feed URL.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = url.searchParams.get("u") ?? "";
  const token = url.searchParams.get("token") ?? "";
  if (!userId || !token || !verifyIcsToken(userId, token)) return new NextResponse("Not found", { status: 404 });
  const { ok } = await rateLimit(`ics:${userId}`, 60, 3600);
  if (!ok) return new NextResponse("Too many requests", { status: 429 });

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { deletedAt: true, memberships: { where: { status: "ACTIVE", institution: { deletedAt: null } }, select: { institutionId: true, role: true } } },
  });
  if (!user || user.deletedAt) return new NextResponse("Not found", { status: 404 });

  const institutionIds = Array.from(new Set(user.memberships.map((m) => m.institutionId)));
  const overrides = await db.rolePermissionOverride.findMany({ where: { institutionId: { in: institutionIds } }, select: { role: true, permission: true, allowed: true } });
  const canInstitutionEvents = resolvePermissions(user.memberships.map((m) => m.role), overrides).has("calendar.institution");
  const now = Date.now();
  const items = await getCalendarItems({ userId, institutionIds, canInstitutionEvents }, new Date(now - 60 * 86400_000), new Date(now + 180 * 86400_000));
  const body = buildIcs(items, env.APP_URL);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `${url.searchParams.get("download") ? "attachment" : "inline"}; filename="klasio.ics"`,
      "Cache-Control": "private, max-age=900",
    },
  });
}
