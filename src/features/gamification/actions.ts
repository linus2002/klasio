"use server";

import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionViewer } from "@/server/authz/viewer";
import { requireClassroomAbility } from "@/server/authz/classroom";
import { notify } from "@/server/notifications";
import { audit } from "@/server/audit";
import { awardBadgeSchema, revokeBadgeSchema } from "./schemas";
import { evaluateAchievements, gamificationFlags } from "./server";

/** Teachers recognise a student with a manual badge (e.g. "Helpful classmate"). */
export const awardBadgeAction = defineAction(awardBadgeSchema, async ({ classroomId, studentId, achievementId, note }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "teach");
  const institution = await db.institution.findUniqueOrThrow({ where: { id: access.classroom.institutionId }, select: { settings: true } });
  if (!gamificationFlags(institution.settings, access.classroom.settings).badges) throw new AppError("Badges are turned off for this class.");
  const member = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId, userId: studentId } } });
  if (!member || member.role !== "STUDENT" || member.status !== "ACTIVE") throw notFound("Student not found in this class.");
  const achievement = await db.achievement.findFirst({ where: { id: achievementId, OR: [{ institutionId: access.classroom.institutionId }, { institutionId: null }] } });
  if (!achievement) throw notFound("Badge not found.");
  const exists = await db.userAchievement.findFirst({ where: { userId: studentId, achievementId, classroomId } });
  if (exists) throw new AppError("This student already has that badge in this class.");
  await db.userAchievement.create({ data: { userId: studentId, achievementId, classroomId, awardedById: viewer.user.id, note: note ?? null } });
  await notify({
    userIds: [studentId],
    institutionId: access.classroom.institutionId,
    category: "SYSTEM",
    title: `${viewer.user.name} gave you a badge: ${achievement.name}`,
    body: note ?? achievement.description,
    link: "/portfolio",
  });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "badge.award", entityType: "UserAchievement", metadata: { studentId, achievementId, classroomId } });
  return ok(null, `Badge awarded to the student.`);
});

export const revokeBadgeAction = defineAction(revokeBadgeSchema, async ({ id }) => {
  const viewer = await actionViewer();
  const award = await db.userAchievement.findUnique({ where: { id } });
  if (!award) throw notFound();
  if (!award.classroomId || !award.awardedById) throw forbidden("Automatically earned badges can't be removed.");
  await requireClassroomAbility(viewer, award.classroomId, "teach");
  await db.userAchievement.delete({ where: { id } });
  return ok(null, "Badge removed.");
});

/** Students can ask the engine to re-check their progress (also runs on the cron tick). */
export const checkMyBadgesAction = defineAction(revokeBadgeSchema.partial(), async () => {
  const viewer = await actionViewer();
  if (!viewer.institution) return ok([] as string[]);
  const awarded = await evaluateAchievements(viewer.user.id, viewer.institution.id);
  return ok(awarded, awarded.length ? `New badge${awarded.length > 1 ? "s" : ""}: ${awarded.join(", ")}` : "No new badges yet — keep going.");
});
