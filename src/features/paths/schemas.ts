import { z } from "zod";
import { zf } from "@/server/action";

export const STEP_KINDS = ["core", "remedial", "advanced", "milestone"] as const;

export const createPathSchema = z.object({
  classroomId: zf.id(),
  title: zf.text(1, 150, "Title"),
  description: zf.optionalText(2000),
});

export const updatePathSchema = z.object({
  id: zf.id(),
  title: zf.text(1, 150, "Title"),
  description: zf.optionalText(2000),
});

export const publishPathSchema = z.object({ id: zf.id(), published: z.boolean() });
export const idSchema = z.object({ id: zf.id() });

const threshold = z.preprocess((v) => (v === "" || v === undefined ? 75 : Number(v)), z.number().min(0, "Use 0–100.").max(100, "Use 0–100."));

export const stepSchema = z.object({
  pathId: zf.id(),
  stepId: zf.optionalText(64),
  title: zf.text(1, 150, "Step title"),
  objective: zf.optionalText(1000),
  kind: z.enum(STEP_KINDS),
  link: zf.optionalText(80), // "cw:<id>" | "res:<id>" | ""
  masteryThreshold: threshold,
  prerequisiteIds: zf.ids(),
});

export const reorderStepsSchema = z.object({ pathId: zf.id(), stepIds: z.array(zf.id()).max(300) });
export const markStepSchema = z.object({ stepId: zf.id(), done: z.boolean() });
