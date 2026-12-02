"use server";

import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { actionViewer } from "@/server/authz/viewer";
import { requireClassroomAbility } from "@/server/authz/classroom";
import { audit } from "@/server/audit";
import { joinToggleSchema } from "./people-schemas";

export const setJoinCodeEnabledAction = defineAction(joinToggleSchema, async ({ classroomId, enabled }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "manage");
  await db.classroom.update({ where: { id: classroomId }, data: { joinCodeEnabled: enabled } });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: enabled ? "classroom.join_code_enabled" : "classroom.join_code_disabled", entityType: "Classroom", entityId: classroomId });
  return ok(null, enabled ? "Class code and invite link turned on." : "Class code and invite link turned off.");
});
