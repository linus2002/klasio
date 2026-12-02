/**
 * Question type definitions shared by the builder, the taking UI and grading.
 * Client-safe (no server imports).
 *
 * Storage shapes (Question.options / Question.answer JSON):
 *   MULTIPLE_CHOICE  options { choices: [{id,text}] }                     answer { correct: id }
 *   MULTIPLE_SELECT  options { choices: [{id,text}], partialCredit? }     answer { correct: [id] }
 *   TRUE_FALSE       options {}                                           answer { correct: boolean }
 *   SHORT_ANSWER     options {}                                           answer { accepted?: string[] }   (empty → manual)
 *   LONG_ANSWER      options { minWords? }                                answer {}                         (manual)
 *   ESSAY            options { minWords? }                                answer {}                         (manual)
 *   FILL_BLANK       options {}  prompt contains "____" per blank         answer { blanks: string[][] }    (legacy: { accepted: string[] } = one blank)
 *   MATCHING         options { left: [{id,text}], right: [{id,text}], partialCredit? }   answer { pairs: { leftId: rightId } }
 *   ORDERING         options { items: [{id,text}], partialCredit? }       answer { order: [id] }
 *   FILE_UPLOAD      options { instructions? }                            answer {}                         (manual)
 *
 * Response shapes (QuizAnswer.response):
 *   MC { choice } · MS { choices } · TF { value } · SHORT/LONG/ESSAY { text } · FILL { values }
 *   MATCHING { matches: { leftId: rightId } } · ORDERING { order } · FILE_UPLOAD { fileId, name }
 */
import type { QuestionType } from "@prisma/client";

export type Choice = { id: string; text: string };

export const QUESTION_TYPES: { value: QuestionType; label: string; auto: "yes" | "partial" | "no" }[] = [
  { value: "MULTIPLE_CHOICE", label: "Multiple choice", auto: "yes" },
  { value: "MULTIPLE_SELECT", label: "Multiple select", auto: "yes" },
  { value: "TRUE_FALSE", label: "True or false", auto: "yes" },
  { value: "SHORT_ANSWER", label: "Short answer", auto: "partial" },
  { value: "FILL_BLANK", label: "Fill in the blanks", auto: "yes" },
  { value: "MATCHING", label: "Matching", auto: "yes" },
  { value: "ORDERING", label: "Ordering", auto: "yes" },
  { value: "LONG_ANSWER", label: "Long answer", auto: "no" },
  { value: "ESSAY", label: "Essay", auto: "no" },
  { value: "FILE_UPLOAD", label: "File upload", auto: "no" },
];

export function typeLabel(t: QuestionType) {
  return QUESTION_TYPES.find((q) => q.value === t)?.label ?? t;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");

export function readChoices(v: unknown): Choice[] {
  return arr(v)
    .map((c) => ({ id: str(obj(c).id), text: str(obj(c).text) }))
    .filter((c) => c.id);
}

export function countBlanks(prompt: string) {
  return (prompt.match(/_{3,}/g) ?? []).length;
}

/** Normalised answer key for fill-in-the-blank (supports the legacy single-blank shape). */
export function readBlanks(answer: unknown): string[][] {
  const a = obj(answer);
  if (Array.isArray(a.blanks)) return a.blanks.map((b) => arr(b).map(str).filter(Boolean));
  if (Array.isArray(a.accepted)) return [a.accepted.map(str).filter(Boolean)];
  return [];
}

export function readPairs(answer: unknown): Record<string, string> {
  const p = obj(obj(answer).pairs);
  return Object.fromEntries(Object.entries(p).filter(([, v]) => typeof v === "string")) as Record<string, string>;
}

/** Whether a question of this type (with this key) can be graded automatically. */
export function isAutoGradable(type: QuestionType, answer: unknown) {
  if (type === "SHORT_ANSWER") return arr(obj(answer).accepted).some((x) => str(x).trim());
  return !["LONG_ANSWER", "ESSAY", "FILE_UPLOAD"].includes(type);
}

/**
 * Validate and normalise editor input. Returns cleaned options/answer or an
 * error message suitable for the user.
 */
export function normalizeQuestion(input: {
  type: QuestionType;
  prompt: string;
  options: unknown;
  answer: unknown;
}): { ok: true; options: Json; answer: Json } | { ok: false; error: string } {
  const o = obj(input.options);
  const a = obj(input.answer);
  const cleanChoices = (min: number) => {
    const choices = readChoices(o.choices).map((c) => ({ id: c.id, text: c.text.trim() })).filter((c) => c.text);
    if (choices.length < min) return null;
    if (new Set(choices.map((c) => c.id)).size !== choices.length) return null;
    return choices;
  };
  switch (input.type) {
    case "MULTIPLE_CHOICE": {
      const choices = cleanChoices(2);
      if (!choices) return { ok: false, error: "Add at least two answer choices." };
      const correct = str(a.correct);
      if (!choices.some((c) => c.id === correct)) return { ok: false, error: "Mark the correct choice." };
      return { ok: true, options: { choices }, answer: { correct } };
    }
    case "MULTIPLE_SELECT": {
      const choices = cleanChoices(2);
      if (!choices) return { ok: false, error: "Add at least two answer choices." };
      const correct = arr(a.correct).map(str).filter((id) => choices.some((c) => c.id === id));
      if (!correct.length) return { ok: false, error: "Mark at least one correct choice." };
      return { ok: true, options: { choices, partialCredit: Boolean(o.partialCredit) }, answer: { correct } };
    }
    case "TRUE_FALSE":
      if (typeof a.correct !== "boolean") return { ok: false, error: "Choose whether the statement is true or false." };
      return { ok: true, options: {}, answer: { correct: a.correct } };
    case "SHORT_ANSWER": {
      const accepted = arr(a.accepted).map((x) => str(x).trim()).filter(Boolean).slice(0, 30);
      return { ok: true, options: {}, answer: accepted.length ? { accepted } : {} };
    }
    case "LONG_ANSWER":
    case "ESSAY": {
      const minWords = Number(o.minWords);
      return { ok: true, options: Number.isFinite(minWords) && minWords > 0 ? { minWords: Math.floor(minWords) } : {}, answer: {} };
    }
    case "FILL_BLANK": {
      const n = countBlanks(input.prompt);
      if (n === 0) return { ok: false, error: "Use ____ (three or more underscores) in the question to mark each blank." };
      const blanks = readBlanks(a).slice(0, n).map((b) => b.map((x) => x.trim()).filter(Boolean));
      if (blanks.length < n || blanks.some((b) => !b.length)) return { ok: false, error: `Add at least one accepted answer for each of the ${n} blank${n === 1 ? "" : "s"}.` };
      return { ok: true, options: {}, answer: { blanks } };
    }
    case "MATCHING": {
      const left = readChoices(o.left).map((c) => ({ ...c, text: c.text.trim() })).filter((c) => c.text);
      const right = readChoices(o.right).map((c) => ({ ...c, text: c.text.trim() })).filter((c) => c.text);
      if (left.length < 2) return { ok: false, error: "Add at least two pairs to match." };
      const pairs = readPairs(a);
      for (const l of left) if (!right.some((r) => r.id === pairs[l.id])) return { ok: false, error: "Every item needs a matching answer." };
      return { ok: true, options: { left, right, partialCredit: o.partialCredit !== false }, answer: { pairs: Object.fromEntries(left.map((l) => [l.id, pairs[l.id]!])) } };
    }
    case "ORDERING": {
      const items = readChoices(o.items).map((c) => ({ ...c, text: c.text.trim() })).filter((c) => c.text);
      if (items.length < 2) return { ok: false, error: "Add at least two items to order." };
      const order = arr(a.order).map(str);
      const valid = order.length === items.length && items.every((i) => order.includes(i.id));
      return { ok: true, options: { items, partialCredit: Boolean(o.partialCredit) }, answer: { order: valid ? order : items.map((i) => i.id) } };
    }
    case "FILE_UPLOAD":
      return { ok: true, options: str(o.instructions) ? { instructions: str(o.instructions).slice(0, 500) } : {}, answer: {} };
  }
}

/** Human-readable correct answer (for result review after release). */
export function describeCorrect(q: { type: QuestionType; options: unknown; answer: unknown }): string | null {
  const o = obj(q.options);
  const a = obj(q.answer);
  switch (q.type) {
    case "MULTIPLE_CHOICE":
      return readChoices(o.choices).find((c) => c.id === a.correct)?.text ?? null;
    case "MULTIPLE_SELECT": {
      const ids = arr(a.correct).map(str);
      return readChoices(o.choices).filter((c) => ids.includes(c.id)).map((c) => c.text).join(", ") || null;
    }
    case "TRUE_FALSE":
      return typeof a.correct === "boolean" ? (a.correct ? "True" : "False") : null;
    case "SHORT_ANSWER":
      return arr(a.accepted).map(str).join(" / ") || null;
    case "FILL_BLANK":
      return readBlanks(a).map((b, i) => `${i + 1}: ${b.join(" / ")}`).join("; ") || null;
    case "MATCHING": {
      const left = readChoices(o.left);
      const right = readChoices(o.right);
      const pairs = readPairs(a);
      return left.map((l) => `${l.text} → ${right.find((r) => r.id === pairs[l.id])?.text ?? "?"}`).join("; ");
    }
    case "ORDERING": {
      const items = readChoices(o.items);
      return arr(a.order).map((id) => items.find((i) => i.id === id)?.text ?? "?").join(" → ");
    }
    default:
      return null;
  }
}

/** Human-readable rendering of a student's response. */
export function describeResponse(q: { type: QuestionType; options: unknown }, response: unknown): string {
  const o = obj(q.options);
  const r = obj(response);
  switch (q.type) {
    case "MULTIPLE_CHOICE":
      return readChoices(o.choices).find((c) => c.id === r.choice)?.text ?? "No answer";
    case "MULTIPLE_SELECT": {
      const ids = arr(r.choices).map(str);
      return readChoices(o.choices).filter((c) => ids.includes(c.id)).map((c) => c.text).join(", ") || "No answer";
    }
    case "TRUE_FALSE":
      return typeof r.value === "boolean" ? (r.value ? "True" : "False") : "No answer";
    case "SHORT_ANSWER":
    case "LONG_ANSWER":
    case "ESSAY":
      return str(r.text).trim() || "No answer";
    case "FILL_BLANK":
      return arr(r.values).map((v, i) => `${i + 1}: ${str(v) || "—"}`).join("; ") || "No answer";
    case "MATCHING": {
      const left = readChoices(o.left);
      const right = readChoices(o.right);
      const m = obj(r.matches);
      if (!Object.keys(m).length) return "No answer";
      return left.map((l) => `${l.text} → ${right.find((x) => x.id === m[l.id])?.text ?? "—"}`).join("; ");
    }
    case "ORDERING": {
      const items = readChoices(o.items);
      const order = arr(r.order).map(str);
      return order.length ? order.map((id) => items.find((i) => i.id === id)?.text ?? "?").join(" → ") : "No answer";
    }
    case "FILE_UPLOAD":
      return str(r.name) || (str(r.fileId) ? "Uploaded file" : "No file");
  }
}

/** Shape-check a student response before storing it (bounded sizes, right keys). */
export function sanitizeResponse(type: QuestionType, response: unknown): Json | null {
  const r = obj(response);
  const s = (v: unknown, max: number) => str(v).slice(0, max);
  switch (type) {
    case "MULTIPLE_CHOICE":
      return r.choice ? { choice: s(r.choice, 64) } : null;
    case "MULTIPLE_SELECT":
      return { choices: arr(r.choices).map((x) => s(x, 64)).filter(Boolean).slice(0, 50) };
    case "TRUE_FALSE":
      return typeof r.value === "boolean" ? { value: r.value } : null;
    case "SHORT_ANSWER":
      return { text: s(r.text, 2000) };
    case "LONG_ANSWER":
    case "ESSAY":
      return { text: s(r.text, 50_000) };
    case "FILL_BLANK":
      return { values: arr(r.values).map((x) => s(x, 500)).slice(0, 50) };
    case "MATCHING": {
      const m = obj(r.matches);
      return { matches: Object.fromEntries(Object.entries(m).slice(0, 50).map(([k, v]) => [k.slice(0, 64), s(v, 64)])) };
    }
    case "ORDERING":
      return { order: arr(r.order).map((x) => s(x, 64)).slice(0, 50) };
    case "FILE_UPLOAD":
      return r.fileId ? { fileId: s(r.fileId, 64), name: s(r.name, 200) } : null;
  }
}

/** Quiz options stored in Quiz.integrity (integrity controls + grading policy). */
export type QuizExtras = {
  requestFullscreen: boolean;
  logVisibilityChanges: boolean;
  oneQuestionAtATime: boolean;
  preventBacktracking: boolean;
  /** Fraction of a question's points deducted for a wrong objective answer when negative marking is on */
  negativeFraction: number;
  /** Which attempt counts toward the official grade */
  scorePolicy: "best" | "latest";
};

export function readExtras(v: unknown): QuizExtras {
  const o = obj(v);
  const frac = Number(o.negativeFraction);
  return {
    requestFullscreen: Boolean(o.requestFullscreen),
    logVisibilityChanges: o.logVisibilityChanges !== false,
    oneQuestionAtATime: Boolean(o.oneQuestionAtATime),
    preventBacktracking: Boolean(o.preventBacktracking),
    negativeFraction: Number.isFinite(frac) && frac >= 0 && frac <= 1 ? frac : 0.25,
    scorePolicy: o.scorePolicy === "latest" ? "latest" : "best",
  };
}
