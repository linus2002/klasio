import "server-only";
import type { LearningPathStep } from "@prisma/client";
import { db } from "@/server/db";
import { TURNED_IN } from "@/server/work-status";

export type StepState = "locked" | "available" | "in_progress" | "completed" | "mastered";

export type ComputedStep = {
  id: string;
  state: StepState;
  /** Percentage score on the linked classwork, when returned with a grade */
  score: number | null;
  /** Remedial/advanced steps the student should take next */
  recommended: boolean;
  /** Remedial step whose prerequisites were already mastered — optional */
  optional: boolean;
};

type StepInput = Pick<LearningPathStep, "id" | "kind" | "prerequisiteIds" | "classworkId" | "resourceId" | "masteryThreshold">;

/**
 * Compute every step's state for one student. Rules:
 *   - Classwork steps: mastered when the returned grade ≥ threshold, completed
 *     when turned in (or graded below threshold), in progress when a draft exists.
 *   - Resource and plain steps: completed when the student marks them done.
 *   - Milestones: completed once all prerequisites are completed or mastered.
 *   - A step is locked until all of its prerequisites are completed or mastered.
 *   - Remedial steps are recommended when a prerequisite scored below its
 *     threshold; advanced steps are recommended once all prerequisites are mastered.
 * These are learning suggestions, never grades or labels.
 */
export async function computePathStates(steps: StepInput[], studentId: string): Promise<Map<string, ComputedStep>> {
  const classworkIds = steps.flatMap((s) => (s.classworkId ? [s.classworkId] : []));
  const [subs, progress] = await Promise.all([
    classworkIds.length
      ? db.submission.findMany({
          where: { studentId, classworkId: { in: classworkIds } },
          select: { classworkId: true, status: true, grade: true, returnedAt: true, classwork: { select: { maxPoints: true } } },
        })
      : [],
    db.learningProgress.findMany({ where: { userId: studentId, stepId: { in: steps.map((s) => s.id) } } }),
  ]);
  const subBy = new Map(subs.map((s) => [s.classworkId, s]));
  const progBy = new Map(progress.map((p) => [p.stepId, p]));
  const byId = new Map(steps.map((s) => [s.id, s]));

  // Base (unlocked) state for each step, ignoring prerequisites.
  const base = new Map<string, { state: StepState; score: number | null }>();
  for (const s of steps) {
    if (s.classworkId) {
      const sub = subBy.get(s.classworkId);
      const max = sub?.classwork.maxPoints;
      const score = sub && sub.returnedAt && sub.grade !== null && max ? Math.round((sub.grade / max) * 1000) / 10 : null;
      if (score !== null && score >= s.masteryThreshold) base.set(s.id, { state: "mastered", score });
      else if (score !== null || (sub && TURNED_IN.includes(sub.status))) base.set(s.id, { state: "completed", score });
      else if (sub && (sub.status === "IN_PROGRESS" || sub.status === "RESUBMISSION_REQUESTED")) base.set(s.id, { state: "in_progress", score: null });
      else base.set(s.id, { state: "available", score: null });
    } else if (s.kind !== "milestone") {
      const p = progBy.get(s.id);
      base.set(s.id, { state: p?.status === "completed" || p?.status === "mastered" ? "completed" : "available", score: p?.score ?? null });
    } else {
      base.set(s.id, { state: "available", score: null });
    }
  }

  const result = new Map<string, ComputedStep>();
  // Resolve in dependency order (prerequisites first); cycles fall back to locked.
  const visiting = new Set<string>();
  const resolve = (id: string): ComputedStep => {
    const cached = result.get(id);
    if (cached) return cached;
    const s = byId.get(id)!;
    if (visiting.has(id)) return { id, state: "locked", score: null, recommended: false, optional: false };
    visiting.add(id);
    const prereqs = s.prerequisiteIds.filter((p) => byId.has(p)).map(resolve);
    visiting.delete(id);
    const unlocked = prereqs.every((p) => p.state === "completed" || p.state === "mastered");
    const b = base.get(id)!;
    let state: StepState = b.state;
    if (s.kind === "milestone") state = unlocked ? "completed" : "locked";
    else if (!unlocked && state !== "completed" && state !== "mastered") state = "locked";
    const belowThreshold = prereqs.some((p) => {
      const ps = byId.get(p.id)!;
      return p.score !== null && p.score < ps.masteryThreshold;
    });
    const allMastered = prereqs.length > 0 && prereqs.every((p) => p.state === "mastered");
    const recommended = state !== "completed" && state !== "mastered" && ((s.kind === "remedial" && belowThreshold) || (s.kind === "advanced" && allMastered));
    const optional = s.kind === "remedial" && !belowThreshold && prereqs.length > 0 && prereqs.every((p) => p.state === "mastered");
    const computed = { id, state, score: b.score, recommended, optional };
    result.set(id, computed);
    return computed;
  };
  steps.forEach((s) => resolve(s.id));
  return result;
}

export function pathProgress(states: Map<string, ComputedStep>, steps: { id: string; kind: string }[]) {
  // Core and milestone steps define completion; remedial/advanced are extra.
  const required = steps.filter((s) => s.kind === "core" || s.kind === "milestone");
  const list = required.length ? required : steps;
  if (!list.length) return 0;
  const finished = list.filter((s) => {
    const st = states.get(s.id)?.state;
    return st === "completed" || st === "mastered";
  }).length;
  return Math.round((finished / list.length) * 100);
}
