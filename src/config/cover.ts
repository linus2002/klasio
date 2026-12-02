/** Classroom cover colours, shared by server and client components. */
export const COVER_COLORS = ["blue", "teal", "green", "amber", "rose", "violet", "slate"] as const;

const CLASSES: Record<string, string> = {
  blue: "bg-blue-600",
  teal: "bg-teal-600",
  green: "bg-emerald-600",
  amber: "bg-amber-600",
  rose: "bg-rose-600",
  violet: "bg-violet-600",
  slate: "bg-slate-600",
};

export function coverClass(color: string) {
  return CLASSES[color] ?? "bg-blue-600";
}
