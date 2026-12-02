import { BookOpen, ClipboardCheck, ClipboardList, HelpCircle, ListChecks } from "lucide-react";
import type { ClassworkType } from "@prisma/client";
import { cn } from "@/lib/utils";

export const TYPE_LABELS: Record<ClassworkType, string> = {
  ASSIGNMENT: "Assignment",
  QUIZ: "Quiz",
  QUESTION: "Question",
  MATERIAL: "Material",
  OFFLINE: "Graded activity",
};

const ICONS = { ASSIGNMENT: ClipboardList, QUIZ: ListChecks, QUESTION: HelpCircle, MATERIAL: BookOpen, OFFLINE: ClipboardCheck };

export function TypeIcon({ type, className }: { type: ClassworkType; className?: string }) {
  const Icon = ICONS[type];
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground", className)} aria-hidden>
      <Icon className="size-5" />
    </span>
  );
}
