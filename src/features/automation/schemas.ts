import { z } from "zod";
import { zf } from "@/server/action";

export const TRIGGERS = ["deadline_reminder", "attendance_threshold", "ungraded_reminder", "weekly_summary", "intervention_scan", "publish_scheduled"] as const;
export type Trigger = (typeof TRIGGERS)[number];

/** Per-trigger configuration, validated on save and again before each run. */
export const triggerConfig = {
  deadline_reminder: z.object({ hoursBefore: z.coerce.number().int().min(1).max(168).default(24) }),
  attendance_threshold: z.object({ absences: z.coerce.number().int().min(1).max(60).default(3) }),
  ungraded_reminder: z.object({ days: z.coerce.number().int().min(1).max(60).default(3) }),
  weekly_summary: z.object({}),
  intervention_scan: z.object({ intervalHours: z.coerce.number().int().min(1).max(168).default(24) }),
  publish_scheduled: z.object({}),
} satisfies Record<Trigger, z.ZodType>;

export const ruleSchema = z.object({
  ruleId: zf.optionalText(64),
  name: zf.text(2, 120, "Rule name"),
  trigger: z.enum(TRIGGERS),
  hoursBefore: zf.optionalNumber(),
  absences: zf.optionalNumber(),
  days: zf.optionalNumber(),
  intervalHours: zf.optionalNumber(),
  classroomId: zf.optionalText(64),
  enabled: zf.checkbox(),
});

export const ruleIdSchema = z.object({ ruleId: zf.id() });
export const toggleRuleSchema = z.object({ ruleId: zf.id(), enabled: z.boolean() });
