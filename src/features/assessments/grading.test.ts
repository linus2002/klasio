import { describe, expect, it } from "vitest";
import { gradeQuestion, normalizeText, pickCountingAttempt, seededShuffle, totalScore } from "./grading";
import { normalizeQuestion } from "./question-types";

const mc = { type: "MULTIPLE_CHOICE" as const, points: 2, options: { choices: [{ id: "a", text: "A" }, { id: "b", text: "B" }] }, answer: { correct: "a" } };

describe("gradeQuestion", () => {
  it("grades multiple choice", () => {
    expect(gradeQuestion(mc, { choice: "a" })).toEqual({ isCorrect: true, points: 2, needsManual: false });
    expect(gradeQuestion(mc, { choice: "b" })).toEqual({ isCorrect: false, points: 0, needsManual: false });
  });
  it("applies negative marking only to wrong answers, not blanks", () => {
    expect(gradeQuestion(mc, { choice: "b" }, { negativeMarking: true, negativeFraction: 0.25 }).points).toBe(-0.5);
    expect(gradeQuestion(mc, null, { negativeMarking: true }).points).toBe(0);
    expect(gradeQuestion(mc, {}, { negativeMarking: true }).points).toBe(0);
  });
  it("never totals below zero", () => {
    expect(totalScore([-0.5, -0.5, 0])).toBe(0);
    expect(totalScore([2, -0.5, null])).toBe(1.5);
  });
  it("grades true/false", () => {
    const tf = { type: "TRUE_FALSE" as const, points: 1, options: {}, answer: { correct: true } };
    expect(gradeQuestion(tf, { value: true }).isCorrect).toBe(true);
    expect(gradeQuestion(tf, { value: false }).isCorrect).toBe(false);
  });
  it("grades multiple select all-or-nothing and proportional", () => {
    const ms = { type: "MULTIPLE_SELECT" as const, points: 2, options: { choices: [{ id: "a", text: "" }, { id: "b", text: "" }, { id: "c", text: "" }, { id: "d", text: "" }] }, answer: { correct: ["a", "b", "d"] } };
    expect(gradeQuestion(ms, { choices: ["d", "b", "a"] }).points).toBe(2);
    expect(gradeQuestion(ms, { choices: ["a", "b"] }).points).toBe(0);
    const partial = { ...ms, options: { ...ms.options, partialCredit: true } };
    expect(gradeQuestion(partial, { choices: ["a", "b"] }).points).toBe(1.33);
    expect(gradeQuestion(partial, { choices: ["a", "c"] }).points).toBe(0);
  });
  it("grades short answers leniently or sends them to manual grading", () => {
    const sa = { type: "SHORT_ANSWER" as const, points: 1, options: {}, answer: { accepted: ["Mitochondria", "mitochondrion"] } };
    expect(gradeQuestion(sa, { text: "  mitochondria. " }).isCorrect).toBe(true);
    expect(gradeQuestion(sa, { text: "nucleus" }).isCorrect).toBe(false);
    const manual = { ...sa, answer: {} };
    expect(gradeQuestion(manual, { text: "anything" })).toEqual({ isCorrect: null, points: null, needsManual: true });
    expect(gradeQuestion(manual, { text: "  " }).points).toBe(0);
  });
  it("grades fill in the blank including the legacy single-blank key", () => {
    const fb = { type: "FILL_BLANK" as const, points: 1, options: {}, answer: { accepted: ["nucleic"] } };
    expect(gradeQuestion(fb, { values: ["Nucleic"] }).isCorrect).toBe(true);
    const two = { type: "FILL_BLANK" as const, points: 2, options: {}, answer: { blanks: [["x"], ["y", "why"]] } };
    expect(gradeQuestion(two, { values: ["x", "why"] }).points).toBe(2);
    expect(gradeQuestion(two, { values: ["x", "z"] }).points).toBe(1);
  });
  it("grades matching and ordering", () => {
    const m = { type: "MATCHING" as const, points: 3, options: { left: [], right: [] }, answer: { pairs: { l1: "r1", l2: "r2", l3: "r3" } } };
    expect(gradeQuestion(m, { matches: { l1: "r1", l2: "r2", l3: "r3" } }).isCorrect).toBe(true);
    expect(gradeQuestion(m, { matches: { l1: "r1", l2: "r3", l3: "r2" } }).points).toBe(1);
    const o = { type: "ORDERING" as const, points: 2, options: { items: [] }, answer: { order: ["a", "b", "c"] } };
    expect(gradeQuestion(o, { order: ["a", "b", "c"] }).points).toBe(2);
    expect(gradeQuestion(o, { order: ["a", "c", "b"] }).points).toBe(0);
    expect(gradeQuestion({ ...o, options: { items: [], partialCredit: true } }, { order: ["a", "c", "b"] }).points).toBe(0.67);
  });
  it("routes essays and uploads to manual grading", () => {
    expect(gradeQuestion({ type: "ESSAY", points: 5, options: {}, answer: {} }, { text: "An essay" }).needsManual).toBe(true);
    expect(gradeQuestion({ type: "FILE_UPLOAD", points: 5, options: {}, answer: {} }, { fileId: "f1" }).needsManual).toBe(true);
    expect(gradeQuestion({ type: "FILE_UPLOAD", points: 5, options: {}, answer: {} }, null).points).toBe(0);
  });
});

describe("helpers", () => {
  it("normalises text", () => expect(normalizeText("  Hello   World! ")).toBe("hello world"));
  it("shuffles deterministically", () => {
    const a = seededShuffle([1, 2, 3, 4, 5], "seed");
    expect(seededShuffle([1, 2, 3, 4, 5], "seed")).toEqual(a);
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5]);
  });
  it("picks best or latest attempt", () => {
    const attempts = [
      { attemptNumber: 1, score: 8, submittedAt: new Date() },
      { attemptNumber: 2, score: 5, submittedAt: new Date() },
      { attemptNumber: 3, score: null, submittedAt: null },
    ];
    expect(pickCountingAttempt(attempts, "best")?.attemptNumber).toBe(1);
    expect(pickCountingAttempt(attempts, "latest")?.attemptNumber).toBe(2);
  });
  it("validates editor input", () => {
    expect(normalizeQuestion({ type: "MULTIPLE_CHOICE", prompt: "q", options: { choices: [{ id: "a", text: "x" }] }, answer: { correct: "a" } }).ok).toBe(false);
    expect(normalizeQuestion({ type: "FILL_BLANK", prompt: "no blanks", options: {}, answer: {} }).ok).toBe(false);
    const ok = normalizeQuestion({ type: "FILL_BLANK", prompt: "A ____ and ____", options: {}, answer: { blanks: [["x"], ["y"]] } });
    expect(ok.ok).toBe(true);
  });
});
