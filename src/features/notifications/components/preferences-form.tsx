"use client";

import { useState } from "react";
import type { NotificationCategory } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/components/app/use-action";
import { CATEGORY_DESCRIPTIONS, CATEGORY_LABELS } from "../categories";
import { updateNotificationPreferencesAction } from "../actions";

export type NotificationPref = { category: NotificationCategory; inApp: boolean; email: boolean; push: boolean };

/**
 * Per-category delivery preferences. Pass the user's saved rows; missing
 * categories fall back to the platform defaults (in-app on; email on for
 * attendance and student-support alerts). Browser push is stored as a
 * preference — delivery requires web-push to be configured by the operator.
 */
export function NotificationPreferencesForm({ initial, pushAvailable = false }: { initial: NotificationPref[]; pushAvailable?: boolean }) {
  const categories = Object.keys(CATEGORY_LABELS) as NotificationCategory[];
  const [prefs, setPrefs] = useState<NotificationPref[]>(() =>
    categories.map(
      (category) =>
        initial.find((p) => p.category === category) ?? {
          category,
          inApp: true,
          email: category === "ATTENDANCE" || category === "INTERVENTION",
          push: false,
        },
    ),
  );
  const { run, pending } = useServerAction(updateNotificationPreferencesAction, { refresh: false });
  const set = (category: NotificationCategory, key: "inApp" | "email" | "push", value: boolean) =>
    setPrefs((ps) => ps.map((p) => (p.category === category ? { ...p, [key]: value } : p)));

  return (
    <div className="grid gap-4">
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-surface text-left">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Category
              </th>
              <th scope="col" className="px-3 py-2.5 text-center font-medium">
                In app
              </th>
              <th scope="col" className="px-3 py-2.5 text-center font-medium">
                Email
              </th>
              <th scope="col" className="px-3 py-2.5 text-center font-medium">
                Push
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {prefs.map((p) => (
              <tr key={p.category}>
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  <span className="block font-medium">{CATEGORY_LABELS[p.category]}</span>
                  <span className="block text-xs text-muted-foreground">{CATEGORY_DESCRIPTIONS[p.category]}</span>
                </th>
                {(["inApp", "email", "push"] as const).map((k) => (
                  <td key={k} className="px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--primary)]"
                      checked={p[k]}
                      disabled={k === "push" && !pushAvailable}
                      onChange={(e) => set(p.category, k, e.target.checked)}
                      aria-label={`${CATEGORY_LABELS[p.category]} — ${k === "inApp" ? "in app" : k}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!pushAvailable && <p className="text-xs text-muted-foreground">Browser push notifications aren&apos;t configured on this server yet.</p>}
      <div className="flex justify-end">
        <Button disabled={pending} onClick={() => run({ prefs })}>
          {pending ? "Saving…" : "Save preferences"}
        </Button>
      </div>
    </div>
  );
}
