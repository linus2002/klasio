"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { getViewer } from "@/server/authz/viewer";
import { A11Y_COOKIE, THEME_COOKIE, THEMES } from "@/config/appearance";

const YEAR = 365 * 86400;

export const setThemeAction = defineAction(z.object({ theme: z.enum(THEMES) }), async ({ theme }) => {
  (await cookies()).set(THEME_COOKIE, theme, { path: "/", maxAge: YEAR, sameSite: "lax" });
  const viewer = await getViewer();
  if (viewer) await db.userPreference.upsert({ where: { userId: viewer.user.id }, create: { userId: viewer.user.id, theme }, update: { theme } });
  return ok(null);
});

export const setAccessibilityAction = defineAction(
  z.object({
    fontScale: z.coerce.number().int().min(85).max(150),
    highContrast: z.boolean(),
    reducedMotion: z.boolean(),
  }),
  async (prefs) => {
    (await cookies()).set(A11Y_COOKIE, JSON.stringify(prefs), { path: "/", maxAge: YEAR, sameSite: "lax" });
    const viewer = await getViewer();
    if (viewer) {
      await db.userPreference.upsert({ where: { userId: viewer.user.id }, create: { userId: viewer.user.id, ...prefs }, update: prefs });
    }
    return ok(null, "Accessibility preferences saved.");
  },
);
