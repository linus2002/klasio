import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { Pill } from "@/components/app/status-badge";
import { UserAvatar } from "@/components/app/user-avatar";
import { relativeTime } from "@/lib/format";
import { SIGNAL_LABELS, type Signal } from "../constants";
import type { AlertRow } from "../queries";
import { AlertActions } from "./alert-actions";

function describe(a: AlertRow) {
  const d = a.details;
  switch (a.signal) {
    case "missing_work":
      return `${d.count} missing ${d.count === 1 ? "assignment" : "assignments"}`;
    case "absences":
      return `${d.count} absences in the last ${d.windowDays ?? 30} days`;
    case "declining_grades":
      return `Recent average ${d.recentAverage}% vs ${d.previousAverage}% earlier`;
    case "low_participation":
      return `No class activity in ${d.daysWithoutActivity ?? 14} days while work was assigned`;
    default:
      return "";
  }
}

const STATUS_TEXT = { OPEN: "New", ACKNOWLEDGED: "Following up", RESOLVED: "Resolved", DISMISSED: "Dismissed" } as const;

/**
 * Early-intervention alerts list. Server component; reusable on admin,
 * teacher dashboard and class insights pages.
 */
export function AlertsPanel({ alerts, showClass = true, canAct = true, emptyText }: { alerts: AlertRow[]; showClass?: boolean; canAct?: boolean; emptyText?: string }) {
  if (!alerts.length) {
    return <EmptyState icon={LifeBuoy} title="No active signals" description={emptyText ?? "When a student shows patterns that may need support, it will appear here for your review."} compact />;
  }
  return (
    <div className="grid gap-2">
      <p className="text-xs text-muted-foreground">These signals are prompts to check in with a student, not conclusions. They never change grades or records on their own.</p>
      <ul className="divide-y rounded-lg border">
        {alerts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-start gap-3 px-3 py-3">
            <UserAvatar name={a.student.name} id={a.student.id} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                <span className="font-medium">{a.student.name}</span>
                {showClass && a.classroom && (
                  <>
                    {" · "}
                    <Link href={`/classes/${a.classroom.id}`} className="text-muted-foreground hover:underline">
                      {a.classroom.name}
                    </Link>
                  </>
                )}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm">
                <Pill tone={a.severity === "high" ? "danger" : a.severity === "medium" ? "warning" : "muted"}>{SIGNAL_LABELS[a.signal as Signal] ?? a.signal}</Pill>
                <span className="text-muted-foreground">{describe(a)}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {STATUS_TEXT[a.status]} · updated {relativeTime(a.updatedAt)}
              </p>
              {a.note && <p className="mt-1 text-xs whitespace-pre-line text-muted-foreground">{a.note}</p>}
            </div>
            {canAct && (
              <div className="w-full sm:w-auto">
                <AlertActions alertId={a.id} status={a.status} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
