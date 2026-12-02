/**
 * Pure grading functions for quiz questions. No database access — the server
 * layer loads data, calls these, and persists the results.
 */
import type { QuestionType } from "@prisma/client";
import { readBlanks, readPairs, isAutoGradable } from "./question-types";

export type GradableQuestion = { type: QuestionType; points: number; options: unknown; answer: unknown };
export type GradeResult = {
  /** true / false for auto-graded answers; null when a person must grade it */
  isCorrect: boolean | null;
  /** Points awarded (may be negative with negative marking); null when manual grading is needed */
  points: number | null;
  needsManual: boolean;
};

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Case-, whitespace- and trailing-punctuation-insensitive comparison for typed answers. */
export function normalizeText(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?;:,]+$/g, "")
    .trim();
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

function isBlankResponse(type: QuestionType, r: Json): boolean {
  switch (type) {
    case "MULTIPLE_CHOICE":
      return !r.choice;
    case "MULTIPLE_SELECT":
      return arr(r.choices).length === 0;
    case "TRUE_FALSE":
      return typeof r.value !== "boolean";
    case "FILL_BLANK":
      return arr(r.values).every((v) => !String(v ?? "").trim());
    case "MATCHING":
      return Object.keys(obj(r.matches)).length === 0;
    case "ORDERING":
      return arr(r.order).length === 0;
    case "FILE_UPLOAD":
      return !r.fileId;
    default:
      return !String(r.text ?? "").trim();
  }
}

/**
 * Grade one response.
 * - Unanswered questions score 0 (never negative).
 * - Negative marking applies only to wrong answers on single-answer objective
 *   types (multiple choice, true/false, multiple select scored all-or-nothing).
 */
export function gradeQuestion(q: GradableQuestion, response: unknown, opts: { negativeMarking?: boolean; negativeFraction?: number } = {}): GradeResult {
  const r = obj(response);
  const a = obj(q.answer);
  const o = obj(q.options);
  const pts = Math.max(0, q.points);
  const penalty = opts.negativeMarking ? round(pts * (opts.negativeFraction ?? 0.25)) : 0;

  if (!isAutoGradable(q.type, q.answer)) {
    if (response === null || response === undefined || isBlankResponse(q.type, r)) return { isCorrect: false, points: 0, needsManual: false };
    return { isCorrect: null, points: null, needsManual: true };
  }
  if (response === null || response === undefined || isBlankResponse(q.type, r)) return { isCorrect: false, points: 0, needsManual: false };

  const wrong = (negative: boolean): GradeResult => ({ isCorrect: false, points: negative && penalty ? -penalty : 0, needsManual: false });
  const right: GradeResult = { isCorrect: true, points: pts, needsManual: false };

  switch (q.type) {
    case "MULTIPLE_CHOICE":
      return r.choice === a.correct ? right : wrong(true);
    case "TRUE_FALSE":
      return r.value === a.correct ? right : wrong(true);
    case "MULTIPLE_SELECT": {
      const correct = new Set(arr(a.correct).map(String));
      const chosen = new Set(arr(r.choices).map(String));
      const exact = correct.size === chosen.size && [...correct].every((c) => chosen.has(c));
      if (exact) return right;
      if (!o.partialCredit) return wrong(true);
      // Proportional: +1 per correct choice selected, −1 per incorrect choice selected, floored at 0.
      let hits = 0;
      let misses = 0;
      for (const c of chosen) {
        if (correct.has(c)) hits++;
        else misses++;
      }
      const fraction = Math.max(0, (hits - misses) / correct.size);
      return { isCorrect: false, points: round(pts * fraction), needsManual: false };
    }
    case "SHORT_ANSWER": {
      const accepted = arr(a.accepted).map((x) => normalizeText(String(x)));
      return accepted.includes(normalizeText(String(r.text ?? ""))) ? right : wrong(false);
    }
    case "FILL_BLANK": {
      const blanks = readBlanks(q.answer);
      if (!blanks.length) return { isCorrect: null, points: null, needsManual: true };
      const values = arr(r.values).map((v) => normalizeText(String(v ?? "")));
      const hits = blanks.filter((acc, i) => acc.map(normalizeText).includes(values[i] ?? "")).length;
      if (hits === blanks.length) return right;
      return { isCorrect: false, points: round((pts * hits) / blanks.length), needsManual: false };
    }
    case "MATCHING": {
      const pairs = readPairs(q.answer);
      const keys = Object.keys(pairs);
      const m = obj(r.matches);
      const hits = keys.filter((k) => m[k] === pairs[k]).length;
      if (hits === keys.length) return right;
      if (o.partialCredit === false) return wrong(false);
      return { isCorrect: false, points: round((pts * hits) / keys.length), needsManual: false };
    }
    case "ORDERING": {
      const order = arr(a.order).map(String);
      const given = arr(r.order).map(String);
      const hits = order.filter((id, i) => given[i] === id).length;
      if (hits === order.length) return right;
      if (!o.partialCredit) return wrong(false);
      return { isCorrect: false, points: round((pts * hits) / order.length), needsManual: false };
    }
    default:
      return { isCorrect: null, points: null, needsManual: true };
  }
}

/** Sum answer points; the total is never negative. */
export function totalScore(points: (number | null | undefined)[]) {
  return Math.max(0, round(points.reduce<number>((s, p) => s + (p ?? 0), 0)));
}

export function percentScore(score: number | null | undefined, max: number | null | undefined) {
  if (score === null || score === undefined || !max) return null;
  return round((score / max) * 100);
}

/** Deterministic Fisher–Yates shuffle (seeded), used to build per-attempt layouts. */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rand = () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Pick the attempt that counts toward the grade. */
export function pickCountingAttempt<T extends { score: number | null; submittedAt: Date | null; attemptNumber: number }>(attempts: T[], policy: "best" | "latest"): T | null {
  const done = attempts.filter((a) => a.submittedAt);
  if (!done.length) return null;
  if (policy === "latest") return done.reduce((a, b) => (b.attemptNumber > a.attemptNumber ? b : a));
  return done.reduce((a, b) => ((b.score ?? -1) > (a.score ?? -1) ? b : a));
}
