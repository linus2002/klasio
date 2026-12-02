"use server";

import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, notFound } from "@/server/errors";
import { actionInstitutionViewer, assertPermission } from "@/server/authz/viewer";
import { enforceRateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import { runRule } from "./engine";
import { ruleIdSchema, ruleSchema, toggleRuleSchema, triggerConfig } from "./schemas";

async function adminViewer() {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "automations.manage");
  return viewer;
}

async function ownRule(ruleId: string, institutionId: string) {
  const rule = await db.automationRule.findUnique({ where: { id: ruleId } });
  if (!rule || rule.institutionId !== institutionId) throw notFound("Rule not found.");
  return rule;
}

export const saveRuleAction = defineAction(ruleSchema, async (input) => {
  const viewer = await adminViewer();
  const parsed = triggerConfig[input.trigger].safeParse({
    hoursBefore: input.hoursBefore,
    absences: input.absences,
    days: input.days,
    intervalHours: input.intervalHours,
  });
  if (!parsed.success) throw new AppError("Check the rule settings — a value is out of range.");
  if (input.classroomId && !(await db.classroom.findFirst({ where: { id: input.classroomId, institutionId: viewer.institution.id, deletedAt: null } }))) {
    throw new AppError("That class doesn't exist.");
  }
  const data = {
    name: input.name,
    trigger: input.trigger,
    config: parsed.data as Prisma.InputJsonValue,
    classroomId: input.classroomId ?? null,
    enabled: input.enabled,
  };
  if (input.ruleId) {
    await ownRule(input.ruleId, viewer.institution.id);
    await db.automationRule.update({ where: { id: input.ruleId }, data });
    await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "automation.update", entityType: "AutomationRule", entityId: input.ruleId });
    return ok(input.ruleId, "Rule saved.");
  }
  const rule = await db.automationRule.create({ data: { ...data, institutionId: viewer.institution.id, createdById: viewer.user.id } });
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "automation.create", entityType: "AutomationRule", entityId: rule.id });
  return ok(rule.id, "Rule created.");
});

export const toggleRuleAction = defineAction(toggleRuleSchema, async ({ ruleId, enabled }) => {
  const viewer = await adminViewer();
  await ownRule(ruleId, viewer.institution.id);
  await db.automationRule.update({ where: { id: ruleId }, data: { enabled } });
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: enabled ? "automation.enable" : "automation.disable", entityType: "AutomationRule", entityId: ruleId });
  return ok(null, enabled ? "Rule turned on." : "Rule turned off.");
});

export const deleteRuleAction = defineAction(ruleIdSchema, async ({ ruleId }) => {
  const viewer = await adminViewer();
  await ownRule(ruleId, viewer.institution.id);
  await db.automationRule.delete({ where: { id: ruleId } });
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "automation.delete", entityType: "AutomationRule", entityId: ruleId });
  return ok(null, "Rule deleted.");
});

export const runRuleNowAction = defineAction(ruleIdSchema, async ({ ruleId }) => {
  const viewer = await adminViewer();
  await enforceRateLimit(`runrule:${ruleId}`, 5, 300);
  const rule = await ownRule(ruleId, viewer.institution.id);
  const res = await runRule(rule);
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "automation.run_manual", entityType: "AutomationRule", entityId: ruleId, metadata: { status: res.status } });
  if (res.status === "failed") throw new AppError(`The rule failed: ${res.summary}`);
  return ok(null, res.summary);
});
