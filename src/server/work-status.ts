import type { SubmissionStatus } from "@prisma/client";

/**
 * Effective submission status shown to users. "Missing" is derived, not stored
 * eagerly: a student has missing work when the classwork is published and
 * assigned to them, its due date has passed, and nothing has been turned in.
 *
 * Stored status meanings:
 *   ASSIGNED                — nothing started
 *   IN_PROGRESS             — draft saved, not turned in
 *   SUBMITTED / LATE        — turned in (LATE = after due date), awaiting grading
 *   GRADED                  — teacher saved a grade but has not returned it yet
 *   RETURNED                — grade/feedback released to the student (official grade = Submission.grade)
 *   RESUBMISSION_REQUESTED  — teacher asked for revisions; student can turn in again
 *   MISSING                 — set by the deadline job / seed; equivalent to the derived rule below
 */
export type EffectiveStatus = SubmissionStatus;

export function effectiveStatus(
  submission: { status: SubmissionStatus; submittedAt?: Date | null } | null | undefined,
  classwork: { dueAt: Date | null; type: string },
  now = new Date(),
): EffectiveStatus {
  const status = submission?.status ?? "ASSIGNED";
  const notTurnedIn = status === "ASSIGNED" || status === "IN_PROGRESS" || status === "MISSING";
  const gradeable = classwork.type === "ASSIGNMENT" || classwork.type === "QUIZ" || classwork.type === "QUESTION";
  if (notTurnedIn && gradeable && classwork.dueAt && classwork.dueAt < now) return "MISSING";
  if (status === "MISSING" && (!classwork.dueAt || classwork.dueAt >= now)) return "ASSIGNED";
  return status;
}

export const STATUS_LABELS: Record<SubmissionStatus, string> = {
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In progress",
  SUBMITTED: "Turned in",
  LATE: "Turned in late",
  RETURNED: "Returned",
  GRADED: "Graded (not returned)",
  MISSING: "Missing",
  RESUBMISSION_REQUESTED: "Revision requested",
};

export const STATUS_TONE: Record<SubmissionStatus, "muted" | "info" | "success" | "warning" | "danger"> = {
  ASSIGNED: "muted",
  IN_PROGRESS: "info",
  SUBMITTED: "success",
  LATE: "warning",
  RETURNED: "success",
  GRADED: "info",
  MISSING: "danger",
  RESUBMISSION_REQUESTED: "warning",
};

/** Turned-in states (counted as completed for completion rates). */
export const TURNED_IN: SubmissionStatus[] = ["SUBMITTED", "LATE", "GRADED", "RETURNED"];
