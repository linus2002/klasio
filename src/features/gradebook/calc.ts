/**
 * Pure grade and attendance calculations. No database access — everything is
 * passed in so the rules are easy to test (see calc.test.ts).
 *
 * Rules
 * ─────
 * • Only gradeable items with maxPoints > 0 count.
 * • An item counts for a student when it has an official grade (returned), or
 *   — when `missingAsZero` is on — when it is missing (past due, assigned,
 *   nothing turned in). Everything else (not yet due, turned in but not
 *   returned, excused, not assigned to the student) is excluded.
 * • total_points: Σ earned / Σ possible.
 * • weighted: each category's percentage (Σ earned / Σ possible inside the
 *   category) is weighted by the category weight. Weights are normalised over
 *   the categories that currently have counted work, so a term with no
 *   quarterly exam yet is not penalised.
 *   Uncategorised work forms an "Other" bucket weighted at the remainder
 *   (100 − Σ category weights) when that remainder is positive; when the
 *   category weights already total 100 or more, uncategorised work is not
 *   part of the weighted grade (the gradebook warns about this).
 * • Optional attendance component (only when the institution allows it):
 *   final = academic × (1 − w) + attendanceRate × w.
 */

export type GradingMethod = "total_points" | "weighted" | "ungraded";

export type GradeItem = {
  id: string;
  maxPoints: number;
  categoryId: string | null;
  dueAt: Date | null;
};

export type GradeEntry = {
  itemId: string;
  /** Official (returned) grade, or null */
  score: number | null;
  /** The student has missing work for this item (see effectiveStatus) */
  missing: boolean;
  /** Not assigned / excused — never counts */
  excluded?: boolean;
};

export type Category = { id: string; name: string; weight: number };

export type GradePolicy = {
  method: GradingMethod;
  missingAsZero: boolean;
  /** Attendance component, weight in percent (0–100) and the student's attendance rate (0–100) */
  attendance?: { weight: number; rate: number | null } | null;
};

export type Band = { label: string; min: number };

export const OTHER_BUCKET = "__other__";

/** Points that count for one item, or null when the item is excluded. */
export function countedScore(item: GradeItem, entry: GradeEntry | undefined, missingAsZero: boolean): { earned: number; possible: number } | null {
  if (!(item.maxPoints > 0)) return null;
  if (!entry || entry.excluded) return null;
  if (entry.score !== null && entry.score !== undefined) return { earned: entry.score, possible: item.maxPoints };
  if (entry.missing && missingAsZero) return { earned: 0, possible: item.maxPoints };
  return null;
}

export type CategoryResult = { id: string; name: string; weight: number; percent: number | null; earned: number; possible: number };

export type StudentResult = {
  percent: number | null;
  academicPercent: number | null;
  earned: number;
  possible: number;
  categories: CategoryResult[];
};

export function studentOverall(items: GradeItem[], entries: GradeEntry[], categories: Category[], policy: GradePolicy): StudentResult {
  const byItem = new Map(entries.map((e) => [e.itemId, e]));
  const totalWeight = categories.reduce((s, c) => s + Math.max(0, c.weight), 0);
  const otherWeight = Math.max(0, 100 - totalWeight);
  const catIds = new Set(categories.map((c) => c.id));
  const buckets = new Map<string, { earned: number; possible: number }>();
  let earned = 0;
  let possible = 0;

  for (const item of items) {
    const counted = countedScore(item, byItem.get(item.id), policy.missingAsZero);
    if (!counted) continue;
    earned += counted.earned;
    possible += counted.possible;
    const key = item.categoryId && catIds.has(item.categoryId) ? item.categoryId : OTHER_BUCKET;
    const b = buckets.get(key) ?? { earned: 0, possible: 0 };
    b.earned += counted.earned;
    b.possible += counted.possible;
    buckets.set(key, b);
  }

  const catResults: CategoryResult[] = categories.map((c) => {
    const b = buckets.get(c.id);
    return { id: c.id, name: c.name, weight: c.weight, earned: b?.earned ?? 0, possible: b?.possible ?? 0, percent: b && b.possible > 0 ? (b.earned / b.possible) * 100 : null };
  });
  const other = buckets.get(OTHER_BUCKET);
  if (other) {
    catResults.push({ id: OTHER_BUCKET, name: "Other", weight: otherWeight, earned: other.earned, possible: other.possible, percent: other.possible > 0 ? (other.earned / other.possible) * 100 : null });
  }

  let academic: number | null = null;
  if (policy.method === "total_points") {
    academic = possible > 0 ? (earned / possible) * 100 : null;
  } else if (policy.method === "weighted") {
    let wSum = 0;
    let acc = 0;
    for (const c of catResults) {
      if (c.percent === null || c.weight <= 0) continue;
      wSum += c.weight;
      acc += c.percent * c.weight;
    }
    academic = wSum > 0 ? acc / wSum : null;
  }

  let percent = academic;
  const att = policy.attendance;
  if (policy.method !== "ungraded" && att && att.weight > 0 && att.rate !== null) {
    const w = Math.min(100, att.weight) / 100;
    percent = academic === null ? null : academic * (1 - w) + att.rate * w;
  }
  return { percent: round(percent), academicPercent: round(academic), earned, possible, categories: catResults };
}

/** Descriptor/letter for a percentage from a grading scale (bands sorted by min, any order). */
export function descriptor(percent: number | null, bands: Band[] | null | undefined): string | null {
  if (percent === null || !bands?.length) return null;
  const sorted = [...bands].sort((a, b) => b.min - a.min);
  return sorted.find((b) => percent >= b.min)?.label ?? sorted[sorted.length - 1]!.label;
}

export function parseBands(json: unknown): Band[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((b): b is { label: string; min: number } => typeof b === "object" && b !== null && typeof (b as Band).label === "string" && typeof (b as Band).min === "number")
    .map((b) => ({ label: b.label, min: b.min }));
}

export type Stats = { count: number; average: number | null; highest: number | null; lowest: number | null; median: number | null };

export function stats(values: (number | null | undefined)[]): Stats {
  const v = values.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return { count: 0, average: null, highest: null, lowest: null, median: null };
  const mid = Math.floor(v.length / 2);
  return {
    count: v.length,
    average: round(v.reduce((s, x) => s + x, 0) / v.length),
    highest: v[v.length - 1]!,
    lowest: v[0]!,
    median: round(v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2),
  };
}

export const DISTRIBUTION_BUCKETS = [
  { label: "Below 60", min: 0, max: 60 },
  { label: "60–69", min: 60, max: 70 },
  { label: "70–79", min: 70, max: 80 },
  { label: "80–89", min: 80, max: 90 },
  { label: "90–100", min: 90, max: Infinity },
];

export function distribution(percents: (number | null)[]) {
  return DISTRIBUTION_BUCKETS.map((b) => ({ label: b.label, value: percents.filter((p) => p !== null && p >= b.min && p < b.max).length }));
}

/** Running overall percentage after each counted item (items sorted by due date). */
export function trend(items: GradeItem[], entries: GradeEntry[], categories: Category[], policy: GradePolicy): { label: string; itemId: string; value: number | null }[] {
  const sorted = [...items].sort((a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity));
  const byItem = new Map(entries.map((e) => [e.itemId, e]));
  const out: { label: string; itemId: string; value: number | null }[] = [];
  const seen: GradeItem[] = [];
  for (const item of sorted) {
    seen.push(item);
    if (!countedScore(item, byItem.get(item.id), policy.missingAsZero)) continue;
    const r = studentOverall(seen, entries, categories, { ...policy, attendance: null });
    out.push({ label: item.dueAt ? item.dueAt.toISOString().slice(5, 10) : "—", itemId: item.id, value: r.percent });
  }
  return out;
}

// ── Attendance ──────────────────────────────────────────────────────────────

export type AttendanceCounts = { present: number; absent: number; late: number; excused: number };

/** Attendance rate: (present + late) / (sessions − excused). Null when nothing counts. */
export function attendanceRate(c: AttendanceCounts): number | null {
  const counted = c.present + c.absent + c.late;
  return counted > 0 ? round(((c.present + c.late) / counted) * 100) : null;
}

export function emptyCounts(): AttendanceCounts {
  return { present: 0, absent: 0, late: 0, excused: 0 };
}

export function addStatus(c: AttendanceCounts, status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED") {
  if (status === "PRESENT") c.present++;
  else if (status === "ABSENT") c.absent++;
  else if (status === "LATE") c.late++;
  else c.excused++;
  return c;
}

/** Great-circle distance in metres (haversine). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function round(n: number | null, digits = 1): number | null {
  if (n === null || !Number.isFinite(n)) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
