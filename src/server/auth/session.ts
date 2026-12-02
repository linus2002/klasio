import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { db } from "../db";
import { isProd } from "../env";
import { randomToken, sha256 } from "../crypto";

export const SESSION_COOKIE = "klasio_session";
const SESSION_DAYS = 7;
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * Mark the cookie Secure whenever the request came over https (always the
 * case on Vercel and behind TLS proxies). Plain-http access — e.g. a phone on
 * the local network hitting http://192.168.x.x — must not set Secure, or the
 * browser silently drops the cookie and sign-in loops.
 */
async function cookieOptions(expires: Date) {
  let https = isProd;
  try {
    const h = await headers();
    const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (proto) https = proto === "https";
  } catch {
    /* outside a request */
  }
  return { httpOnly: true, secure: https, sameSite: "lax" as const, path: "/", expires };
}

export async function createSession(userId: string, opts: { twoFactorPending?: boolean } = {}) {
  const token = randomToken(32);
  const h = await headers();
  const expiresAt = new Date(Date.now() + (opts.twoFactorPending ? 10 * 60 * 1000 : SESSION_DAYS * 86400_000));
  await db.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      expiresAt,
      twoFactorPending: opts.twoFactorPending ?? false,
      ipAddress: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
    },
  });
  (await cookies()).set(SESSION_COOKIE, token, await cookieOptions(expiresAt));
}

/**
 * Resolve the current session from the cookie. Cached per request.
 * Sessions slide: when the last refresh is older than a day, expiry is extended.
 */
export const getSession = cache(async () => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          platformRole: true,
          avatarKey: true,
          emailVerifiedAt: true,
          twoFactorEnabled: true,
          deletedAt: true,
          isDemo: true,
          preferences: true,
        },
      },
    },
  });
  if (!session || session.expiresAt < new Date() || session.user.deletedAt) return null;
  if (!session.twoFactorPending && Date.now() - session.lastSeenAt.getTime() > REFRESH_AFTER_MS) {
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(), expiresAt } });
    try {
      jar.set(SESSION_COOKIE, token, await cookieOptions(expiresAt));
    } catch {
      // Cookies are read-only while rendering Server Components; the DB expiry still slides.
    }
  }
  return session;
});

export async function upgradeSession(sessionId: string) {
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.session.update({ where: { id: sessionId }, data: { twoFactorPending: false, expiresAt, lastSeenAt: new Date() } });
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) jar.set(SESSION_COOKIE, token, await cookieOptions(expiresAt));
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}

export async function destroyAllSessions(userId: string, exceptSessionId?: string) {
  await db.session.deleteMany({ where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) } });
}
