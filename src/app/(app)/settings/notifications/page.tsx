import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { Panel } from "@/components/app/stat";
import { NotificationPreferencesForm } from "@/features/notifications/components/preferences-form";

export const metadata: Metadata = { title: "Notification settings" };

export default async function NotificationSettingsPage() {
  const viewer = await requireViewer();
  const prefs = await db.notificationPreference.findMany({
    where: { userId: viewer.user.id },
    select: { category: true, inApp: true, email: true, push: true },
  });
  return (
    <Panel title="How you hear from Klasio">
      <NotificationPreferencesForm initial={prefs} />
      <p className="mt-3 text-xs text-muted-foreground">Emails are only sent to verified email addresses.</p>
    </Panel>
  );
}
