import { describe, expect, it } from "vitest";
import { attendanceRate, descriptor, distanceMeters, distribution, stats, studentOverall, trend, type Category, type GradeEntry, type GradeItem } from "./calc";

const cats: Category[] = [
  { id: "ww", name: "Written work", weight: 40 },
  { id: "pt", name: "Performance tasks", weight: 40 },
  { id: "qa", name: "Quarterly assessment", weight: 20 },
];
const d = (n: number) => new Date(2026, 0, n);
const items: GradeItem[] = [
  { id: "a", maxPoints: 20, categoryId: "ww", dueAt: d(1) },
  { id: "b", maxPoints: 50, categoryId: "pt", dueAt: d(2) },
  { id: "c", maxPoints: 30, categoryId: "ww", dueAt: d(3) },
  { id: "q", maxPoints: 10, categoryId: "qa", dueAt: d(4) },
];

describe("studentOverall", () => {
  it("total points sums earned over possible", () => {
    const e: GradeEntry[] = [
      { itemId: "a", score: 10, missing: false },
      { itemId: "b", score: 50, missing: false },
    ];
    const r = studentOverall(items, e, cats, { method: "total_points", missingAsZero: true });
    expect(r.earned).toBe(60);
    expect(r.possible).toBe(70);
    expect(r.percent).toBeCloseTo(85.7, 1);
  });

  it("weighted normalises over categories with graded work", () => {
    const e: GradeEntry[] = [
      { itemId: "a", score: 10, missing: false }, // ww 50%
      { itemId: "b", score: 50, missing: false }, // pt 100%
    ];
    const r = studentOverall(items, e, cats, { method: "weighted", missingAsZero: true });
    // qa has no work → weights 40/40 → 75%
    expect(r.percent).toBe(75);
  });

  it("missing counts as zero only when the policy says so", () => {
    const e: GradeEntry[] = [
      { itemId: "a", score: 20, missing: false },
      { itemId: "c", score: null, missing: true },
    ];
    expect(studentOverall(items, e, cats, { method: "total_points", missingAsZero: true }).percent).toBe(40);
    expect(studentOverall(items, e, cats, { method: "total_points", missingAsZero: false }).percent).toBe(100);
  });

  it("excluded and ungraded items never count", () => {
    const e: GradeEntry[] = [
      { itemId: "a", score: 20, missing: false },
      { itemId: "b", score: 0, missing: false, excluded: true },
      { itemId: "c", score: null, missing: false },
    ];
    expect(studentOverall(items, e, cats, { method: "total_points", missingAsZero: true }).percent).toBe(100);
  });

  it("uncategorised work uses the remaining weight", () => {
    const two: Category[] = [{ id: "ww", name: "Written work", weight: 60 }];
    const its: GradeItem[] = [
      { id: "a", maxPoints: 10, categoryId: "ww", dueAt: d(1) },
      { id: "x", maxPoints: 10, categoryId: null, dueAt: d(2) },
    ];
    const e: GradeEntry[] = [
      { itemId: "a", score: 10, missing: false },
      { itemId: "x", score: 5, missing: false },
    ];
    // 100% × 60 + 50% × 40 = 80
    expect(studentOverall(its, e, two, { method: "weighted", missingAsZero: true }).percent).toBe(80);
  });

  it("uncategorised work is ignored when weights already total 100", () => {
    const its: GradeItem[] = [...items, { id: "x", maxPoints: 10, categoryId: null, dueAt: d(5) }];
    const e: GradeEntry[] = [
      { itemId: "a", score: 20, missing: false },
      { itemId: "x", score: 0, missing: false },
    ];
    expect(studentOverall(its, e, cats, { method: "weighted", missingAsZero: true }).percent).toBe(100);
  });

  it("applies the attendance component", () => {
    const e: GradeEntry[] = [{ itemId: "a", score: 20, missing: false }];
    const r = studentOverall(items, e, cats, { method: "total_points", missingAsZero: true, attendance: { weight: 10, rate: 50 } });
    expect(r.academicPercent).toBe(100);
    expect(r.percent).toBe(95);
  });

  it("ungraded classrooms produce no percentage", () => {
    const e: GradeEntry[] = [{ itemId: "a", score: 20, missing: false }];
    expect(studentOverall(items, e, cats, { method: "ungraded", missingAsZero: true }).percent).toBeNull();
  });

  it("returns null when nothing is graded", () => {
    expect(studentOverall(items, [], cats, { method: "weighted", missingAsZero: true }).percent).toBeNull();
  });
});

describe("helpers", () => {
  const bands = [
    { label: "Did not meet expectations", min: 0 },
    { label: "Outstanding", min: 90 },
    { label: "Very satisfactory", min: 85 },
  ];
  it("descriptor picks the highest band reached", () => {
    expect(descriptor(92, bands)).toBe("Outstanding");
    expect(descriptor(86, bands)).toBe("Very satisfactory");
    expect(descriptor(40, bands)).toBe("Did not meet expectations");
    expect(descriptor(null, bands)).toBeNull();
  });
  it("stats", () => {
    expect(stats([80, 90, null, 70])).toEqual({ count: 3, average: 80, highest: 90, lowest: 70, median: 80 });
    expect(stats([]).average).toBeNull();
  });
  it("distribution buckets", () => {
    const dist = distribution([95, 85, 55, null, 100]);
    expect(dist.find((b) => b.label === "90–100")!.value).toBe(2);
    expect(dist.find((b) => b.label === "Below 60")!.value).toBe(1);
  });
  it("trend is cumulative", () => {
    const e: GradeEntry[] = [
      { itemId: "a", score: 20, missing: false },
      { itemId: "b", score: 25, missing: false },
    ];
    const t = trend(items, e, cats, { method: "total_points", missingAsZero: false });
    expect(t.map((p) => p.value)).toEqual([100, 64.3]);
  });
  it("attendance rate excludes excused", () => {
    expect(attendanceRate({ present: 8, late: 1, absent: 1, excused: 5 })).toBe(90);
    expect(attendanceRate({ present: 0, late: 0, absent: 0, excused: 2 })).toBeNull();
  });
  it("haversine distance", () => {
    const m = distanceMeters({ lat: 14.6, lng: 121.0 }, { lat: 14.601, lng: 121.0 });
    expect(m).toBeGreaterThan(100);
    expect(m).toBeLessThan(120);
  });
});
