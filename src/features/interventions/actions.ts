"use server";

import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { forbidden, notFound } from "@/server/errors";
import { actionInstitutionViewer, assertPermission } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";
import { enforceRateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import { scanInterventions } from "./engine";
import { scanSchema, updateAlertSchema } from "./schemas";

/** Teachers of the class, or staff with interventions.view, can record follow-up on an alert. */
export const updateAlertAction = defineAction(updateAlertSchema, async ({ alertId, status, note }) => {
  const viewer = await actionInstitutionViewer();
  const alert = await db.interventionAlert.findUnique({ where: { id: alertId } });
  if (!alert || alert.institutionId !== viewer.institution.id) throw notFound();
  let allowed = viewer.can("interventions.view");
  if (!allowed && alert.classroomId) {
    const access = await getClassroomAccess(viewer, alert.classroomId);
    allowed = Boolean(access && (access.isTeacher || access.isOverseer));
  }
  if (!allowed) throw forbidden();
  const stamp = `${new Date().toISOString().slice(0, 10)} · ${viewer.user.name}: ${note ?? statusText(status)}`;
  await db.interventionAlert.update({
    where: { id: alertId },
    data: {
      status,
      note: [alert.note, stamp].filter(Boolean).join("\n"),
      handledById: viewer.user.id,
      handledAt: new Date(),
    },
  });
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: `intervention.${status.toLowerCase()}`, entityType: "InterventionAlert", entityId: alertId });
  return ok(null, `Marked as ${statusText(status).toLowerCase()}.`);
});

function statusText(s: string) {
  return { OPEN: "Reopened", ACKNOWLEDGED: "Following up", RESOLVED: "Resolved", DISMISSED: "Dismissed" }[s] ?? s;
}

export const runInterventionScanAction = defineAction(scanSchema, async () => {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "interventions.view");
  await enforceRateLimit(`scan:${viewer.institution.id}`, 6, 600);
  const res = await scanInterventions(viewer.institution.id);
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "intervention.scan", entityType: "Institution", entityId: viewer.institution.id, metadata: res });
  return ok(res, `Scan complete: ${res.created} new, ${res.updated} still active, ${res.resolved} cleared.`);
});
