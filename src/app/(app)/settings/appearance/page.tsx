import type { Metadata } from "next";
import { cookies } from "next/headers";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { Panel } from "@/components/app/stat";
import { A11Y_COOKIE, THEME_COOKIE, parseA11y, parseTheme } from "@/config/appearance";
import { AccessibilityForm, ThemePicker } from "@/features/settings/components/appearance-forms";
import { LanguageForm } from "@/features/settings/components/profile-forms";

export const metadata: Metadata = { title: "Appearance" };

export default async function AppearancePage() {
  const viewer = await requireViewer();
  const jar = await cookies();
  const prefs = await db.userPreference.findUnique({ where: { userId: viewer.user.id } });
  const cookieA11y = parseA11y(jar.get(A11Y_COOKIE)?.value);
  const a11y = prefs ? { fontScale: prefs.fontScale, highContrast: prefs.highContrast, reducedMotion: prefs.reducedMotion } : cookieA11y;
  return (
    <div className="grid gap-6">
      <Panel title="Theme">
        <ThemePicker current={parseTheme(jar.get(THEME_COOKIE)?.value ?? prefs?.theme)} />
      </Panel>
      <Panel title="Accessibility">
        <AccessibilityForm initial={a11y} />
      </Panel>
      <Panel title="Language">
        <LanguageForm locale={prefs?.locale ?? "en"} />
      </Panel>
    </div>
  );
}
