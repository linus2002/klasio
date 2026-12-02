"use server";

import type { InstitutionRole } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { notFound } from "@/server/errors";
import { actionInstitutionViewer, assertPermission } from "@/server/authz/viewer";
import { enforceRateLimit } from "@/server/rate-limit";
import { notify } from "@/server/notifications";
import { audit } from "@/server/audit";
import { announcementIdSchema, announcementSchema } from "./schemas";

const AUDIENCE_ROLES: Record<string, InstitutionRole[]> = {
  ALL: ["INSTITUTION_ADMIN", "REGISTRAR", "TEACHER", "TEACHING_ASSISTANT", "STUDENT", "PARENT"],
  STAFF: ["INSTITUTION_ADMIN", "REGISTRAR", "TEACHER", "TEACHING_ASSISTANT"],
  STUDENTS: ["STUDENT"],
  PARENTS: ["PARENT"],
};

export const publishAnnouncementAction = defineAction(announcementSchema, async ({ title, body, audience }) => {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "announcements.publish");
  await enforceRateLimit(`announce:${viewer.institution.id}`, 20, 3600);
  const institutionId = viewer.institution.id;
  const a = await db.institutionAnnouncement.create({ data: { institutionId, authorId: viewer.user.id, title, body, audience } });
  const members = await db.institutionMembership.findMany({
    where: { institutionId, status: "ACTIVE", role: { in: AUDIENCE_ROLES[audience] } },
    distinct: ["userId"],
    select: { userId: true },
  });
  await notify({
    userIds: members.map((m) => m.userId),
    excludeUserId: viewer.user.id,
    institutionId,
    category: "ADMIN",
    title,
    body: body.slice(0, 200),
    link: "/dashboard",
    groupKey: `inst-announcement:${a.id}`,
  });
  await audit({ actorId: viewer.user.id, institutionId, action: "announcement.publish", entityType: "InstitutionAnnouncement", entityId: a.id, metadata: { audience, recipients: members.length } });
  return ok(a.id, `Announcement sent to ${members.length} ${members.length === 1 ? "person" : "people"}.`);
});

export const deleteAnnouncementAction = defineAction(announcementIdSchema, async ({ id }) => {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "announcements.publish");
  const a = await db.institutionAnnouncement.findUnique({ where: { id } });
  if (!a || a.institutionId !== viewer.institution.id) throw notFound();
  await db.institutionAnnouncement.delete({ where: { id } });
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "announcement.delete", entityType: "InstitutionAnnouncement", entityId: id });
  return ok(null, "Announcement removed.");
});
