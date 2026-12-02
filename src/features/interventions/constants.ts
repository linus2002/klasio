export type Signal = "missing_work" | "absences" | "declining_grades" | "low_participation";

export const SIGNAL_LABELS: Record<Signal, string> = {
  missing_work: "Missing work",
  absences: "Frequent absences",
  declining_grades: "Declining grades",
  low_participation: "Reduced participation",
};
