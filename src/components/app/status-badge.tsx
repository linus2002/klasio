import type { SubmissionStatus } from "@prisma/client";
import { STATUS_LABELS, STATUS_TONE } from "@/server/work-status";
import { cn } from "@/lib/utils";

const TONES = {
  muted: "bg-muted text-muted-foreground",
  info: "bg-info/12 text-info",
  success: "bg-success/12 text-success",
  warning: "bg-warning/15 text-warning",
  danger: "bg-destructive/10 text-destructive",
};

export function Pill({ tone = "muted", children, className }: { tone?: keyof typeof TONES; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", TONES[tone], className)}>{children}</span>;
}

export function StatusBadge({ status, className }: { status: SubmissionStatus; className?: string }) {
  return (
    <Pill tone={STATUS_TONE[status]} className={className}>
      {STATUS_LABELS[status]}
    </Pill>
  );
}
