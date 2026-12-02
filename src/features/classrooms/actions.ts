"use server";

import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionInstitutionViewer, actionViewer, assertPermission } from "@/server/authz/viewer";
import { requireClassroomAbility } from "@/server/authz/classroom";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications";
import { emailLayout, sendEmail } from "@/server/email";
import { enforceRateLimit } from "@/server/rate-limit";
import { readClassroomSettings } from "@/config/policies";
import {
  changeRoleSchema,
  classroomIdSchema,
  createClassroomSchema,
  idSchema,
  inviteSchema,
  joinByCodeSchema,
  memberSchema,
  renameTopicSchema,
  reorderTopicsSchema,
  topicSchema,
  transferStudentSchema,
  updateClassroomSchema,
} from "./schemas";
import { ensureMembership, newInviteToken, uniqueJoinCode, upsertClassMember } from "./server";

async function validateAcademicRefs(institutionId: string, subjectId?: string, termId?: string) {
  if (subjectId && !(await db.subject.findFirst({ where: { id: subjectId, institutionId } }))) throw new AppError("That subject doesn't exist.");
  const term = termId ? await db.term.findFirst({ where: { id: termId, institutionId } }) : null;
  if (termId && !term) throw new AppError("That term doesn't exist.");
  return { academicYearId: term?.academicYearId ?? null };
}

export const createClassroomAction = defineAction(createClassroomSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "classrooms.create");
  const { academicYearId } = await validateAcademicRefs(viewer.institution.id, input.subjectId, input.termId);
  const classroom = await db.classroom.create({
    data: {
      institutionId: viewer.institution.id,
      ownerId: viewer.user.id,
      name: input.name,
      section: input.section,
      description: input.description,
      room: input.room,
      subjectId: input.subjectId,
      termId: input.termId,
      academicYearId,
      coverColor: input.coverColor,
      joinCode: await uniqueJoinCode(),
      inviteToken: newInviteToken(),
      members: { create: { userId: viewer.user.id, role: "TEACHER" } },
    },
  });
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "classroom.create", entityType: "Classroom", entityId: classroom.id });
  redirect(`/classes/${classroom.id}`);
});

export const updateClassroomAction = defineAction(updateClassroomSchema, async (input) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, input.classroomId, "manage");
  const { academicYearId } = await validateAcademicRefs(access.classroom.institutionId, input.subjectId, input.termId);
  const settings = {
    // Keep keys owned by other modules (e.g. gradebook options) when saving.
    ...((access.classroom.settings ?? {}) as Record<string, unknown>),
    ...readClassroomSettings(access.classroom.settings),
    studentPosting: input.studentPosting,
    anonymousQuestions: input.anonymousQuestions,
    aiAssistant: input.aiAssistant,
    gamification: input.gamification,
    leaderboard: input.leaderboard,
    showClassCode: input.showClassCode,
    notifyGuardians: input.notifyGuardians,
    gradingMethod: input.gradingMethod,
  };
  await db.classroom.update({
    where: { id: input.classroomId },
    data: {
      name: input.name,
      section: input.section ?? null,
      description: input.description ?? null,
      room: input.room ?? null,
      subjectId: input.subjectId ?? null,
      termId: input.termId ?? null,
      academicYearId: academicYearId ?? access.classroom.academicYearId,
      coverColor: input.coverColor,
      joinCodeEnabled: input.joinCodeEnabled,
      settings,
    },
  });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "classroom.update", entityType: "Classroom", entityId: input.classroomId });
  return ok(null, "Class settings saved.");
});

export const regenerateJoinCodeAction = defineAction(classroomIdSchema, async ({ classroomId }) => {
  const viewer = await actionViewer();
  await requireClassroomAbility(viewer, classroomId, "manage");
  const joinCode = await uniqueJoinCode();
  await db.classroom.update({ where: { id: classroomId }, data: { joinCode, inviteToken: newInviteToken() } });
  return ok(joinCode, "New class code and invite link created. The old ones no longer work.");
});

export const archiveClassroomAction = defineAction(classroomIdSchema, async ({ classroomId }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "manage");
  await db.classroom.update({ where: { id: classroomId }, data: { archivedAt: new Date() } });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "classroom.archive", entityType: "Classroom", entityId: classroomId });
  return ok(null, "Class archived. You can restore it any time.");
});

export const restoreClassroomAction = defineAction(classroomIdSchema, async ({ classroomId }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "manage");
  await db.classroom.update({ where: { id: classroomId }, data: { archivedAt: null } });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "classroom.restore", entityType: "Classroom", entityId: classroomId });
  return ok(null, "Class restored.");
});

export const deleteClassroomAction = defineAction(classroomIdSchema, async ({ classroomId }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "manage");
  if (!access.isOwner && !access.isOverseer) throw forbidden("Only the class owner can delete this class.");
  if (!access.archived) throw new AppError("Archive the class before deleting it.");
  await db.classroom.update({ where: { id: classroomId }, data: { deletedAt: new Date() } });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "classroom.delete", entityType: "Classroom", entityId: classroomId });
  redirect("/classes?view=archived");
});

/**
 * Duplicate a class: copies settings, topics, grade categories and classwork
 * (as drafts without dates) including quiz questions. People are not copied.
 */
export const duplicateClassroomAction = defineAction(classroomIdSchema, async ({ classroomId }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "manage");
  assertPermission(viewer, "classrooms.create");
  const src = await db.classroom.findUniqueOrThrow({
    where: { id: classroomId },
    include: {
      topics: true,
      gradeCategories: true,
      classwork: { where: { deletedAt: null }, include: { attachments: true, quiz: { include: { questions: true } } } },
    },
  });
  const copy = await db.$transaction(async (tx) => {
    const c = await tx.classroom.create({
      data: {
        institutionId: src.institutionId,
        ownerId: viewer.user.id,
        name: `${src.name} (copy)`,
        section: src.section,
        description: src.description,
        room: src.room,
        subjectId: src.subjectId,
        coverColor: src.coverColor,
        settings: src.settings as Prisma.InputJsonValue,
        joinCode: await uniqueJoinCode(),
        inviteToken: newInviteToken(),
        members: { create: { userId: viewer.user.id, role: "TEACHER" } },
      },
    });
    const topicMap = new Map<string, string>();
    for (const t of src.topics) topicMap.set(t.id, (await tx.topic.create({ data: { classroomId: c.id, name: t.name, position: t.position } })).id);
    const catMap = new Map<string, string>();
    for (const g of src.gradeCategories) catMap.set(g.id, (await tx.gradeCategory.create({ data: { classroomId: c.id, name: g.name, weight: g.weight, position: g.position } })).id);
    for (const w of src.classwork) {
      const cw = await tx.classwork.create({
        data: {
          classroomId: c.id,
          authorId: viewer.user.id,
          type: w.type,
          title: w.title,
          instructions: w.instructions,
          status: "DRAFT",
          maxPoints: w.maxPoints,
          topicId: w.topicId ? topicMap.get(w.topicId) : null,
          gradeCategoryId: w.gradeCategoryId ? catMap.get(w.gradeCategoryId) : null,
          rubricId: w.rubricId,
          allowLate: w.allowLate,
          allowResubmission: w.allowResubmission,
          position: w.position,
          questionConfig: w.questionConfig ?? undefined,
          attachments: { create: w.attachments.map((a) => ({ kind: a.kind, title: a.title, url: a.url, fileId: a.fileId })) },
        },
      });
      if (w.quiz) {
        const { id: _qid, classworkId: _cw, createdAt: _ca, questions, ...quizData } = w.quiz;
        void _qid;
        void _cw;
        void _ca;
        await tx.quiz.create({
          data: {
            ...quizData,
            integrity: quizData.integrity as Prisma.InputJsonValue,
            startsAt: null,
            endsAt: null,
            classworkId: cw.id,
            questions: {
              create: questions.map((q) => ({
                type: q.type,
                prompt: q.prompt,
                imageUrl: q.imageUrl,
                options: q.options as Prisma.InputJsonValue,
                answer: q.answer as Prisma.InputJsonValue,
                points: q.points,
                explanation: q.explanation,
                difficulty: q.difficulty,
                position: q.position,
                versionLabel: q.versionLabel,
                createdById: viewer.user.id,
              })),
            },
          },
        });
      }
    }
    return c;
  });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "classroom.duplicate", entityType: "Classroom", entityId: copy.id, metadata: { from: classroomId } });
  redirect(`/classes/${copy.id}/classwork`);
});

/** Shared join logic for class codes and invite links. */
async function joinClassroom(viewerId: string, classroom: { id: string; institutionId: string; archivedAt: Date | null; deletedAt: Date | null; name: string }) {
  if (classroom.archivedAt || classroom.deletedAt) throw new AppError("This class is no longer accepting students.");
  const existing = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId: classroom.id, userId: viewerId } } });
  if (existing?.status === "ACTIVE") return classroom.id;
  if (existing && existing.role !== "STUDENT") throw new AppError("You're already part of this class's teaching team.");
  if (existing?.status === "REMOVED") throw new AppError("You were removed from this class. Ask your teacher to invite you again.", "FORBIDDEN");
  // Class codes and invite links enrol students only. Staff and guardians must
  // not silently gain a student role in the school.
  const otherRoles = await db.institutionMembership.findMany({
    where: { userId: viewerId, institutionId: classroom.institutionId, status: "ACTIVE", role: { not: "STUDENT" } },
    select: { role: true },
  });
  if (otherRoles.length) {
    const isParent = otherRoles.every((r) => r.role === "PARENT");
    throw new AppError(
      isParent
        ? "Class codes are for students. Guardians see their child's classes automatically in the parent portal."
        : "Class codes are for students. Ask the class owner to invite you as a co-teacher or teaching assistant instead.",
      "FORBIDDEN",
    );
  }
  await db.$transaction(async (tx) => {
    await ensureMembership(viewerId, classroom.institutionId, "STUDENT", tx);
    await upsertClassMember(classroom.id, viewerId, "STUDENT", tx);
    // Make the joined institution active so the student lands in the right workspace.
  });
  await audit({ actorId: viewerId, institutionId: classroom.institutionId, action: "classroom.join", entityType: "Classroom", entityId: classroom.id });
  return classroom.id;
}

export const joinByCodeAction = defineAction(joinByCodeSchema, async ({ code }) => {
  const viewer = await actionViewer();
  await enforceRateLimit(`join:${viewer.user.id}`, 15, 600);
  const classroom = await db.classroom.findUnique({ where: { joinCode: code } });
  if (!classroom || !classroom.joinCodeEnabled) throw new AppError("No class matches that code. Check it with your teacher.", "NOT_FOUND", { code: ["No class matches that code."] });
  const id = await joinClassroom(viewer.user.id, classroom);
  await db.session.update({ where: { id: viewer.sessionId }, data: { activeInstitution: classroom.institutionId } });
  redirect(`/classes/${id}`);
});

export const joinByInviteLinkAction = defineAction(idSchema, async ({ id: token }) => {
  const viewer = await actionViewer();
  const classroom = await db.classroom.findUnique({ where: { inviteToken: token } });
  if (!classroom) throw notFound("This invite link is no longer valid.");
  const id = await joinClassroom(viewer.user.id, classroom);
  await db.session.update({ where: { id: viewer.sessionId }, data: { activeInstitution: classroom.institutionId } });
  redirect(`/classes/${id}`);
});

export const inviteToClassroomAction = defineAction(inviteSchema, async ({ classroomId, emails, role }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "manage");
  await enforceRateLimit(`invite:${viewer.user.id}`, 300, 3600);
  const classroom = access.classroom;
  const expiresAt = new Date(Date.now() + 14 * 86400_000);
  let created = 0;
  for (const email of Array.from(new Set(emails))) {
    const invitation = await db.classroomInvitation.upsert({
      where: { classroomId_email: { classroomId, email } },
      create: { classroomId, email, role, invitedById: viewer.user.id, expiresAt },
      update: { role, status: "PENDING", invitedById: viewer.user.id, expiresAt },
    });
    created++;
    const url = `${env.APP_URL}/classes/invitations/${invitation.id}`;
    const roleText = role === "STUDENT" ? "a student" : role === "CO_TEACHER" ? "a co-teacher" : "a teaching assistant";
    await sendEmail({
      to: email,
      subject: `Invitation to join ${classroom.name}`,
      ...emailLayout(`Join ${classroom.name}`, `${viewer.user.name} invited you to join ${classroom.name} as ${roleText}. Sign in or create an account with this email address to accept. The invitation is valid for 14 days.`, { label: "View invitation", url }),
    });
    const existingUser = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (existingUser) {
      await notify({
        userIds: [existingUser.id],
        institutionId: classroom.institutionId,
        category: "ANNOUNCEMENT",
        title: `Invitation to join ${classroom.name}`,
        body: `${viewer.user.name} invited you as ${roleText}.`,
        link: `/classes/invitations/${invitation.id}`,
        groupKey: `invite:${invitation.id}`,
      });
    }
  }
  return ok(created, created === 1 ? "Invitation sent." : `${created} invitations sent.`);
});

export const acceptInvitationAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionViewer();
  const inv = await db.classroomInvitation.findUnique({ where: { id }, include: { classroom: true } });
  if (!inv || inv.status !== "PENDING") throw notFound("This invitation is no longer available.");
  if (inv.expiresAt < new Date()) {
    await db.classroomInvitation.update({ where: { id }, data: { status: "EXPIRED" } });
    throw new AppError("This invitation has expired. Ask your teacher to send a new one.");
  }
  if (inv.email !== viewer.user.email.toLowerCase()) throw forbidden(`This invitation was sent to ${inv.email}. Sign in with that account to accept it.`);
  if (inv.classroom.deletedAt) throw notFound();
  const instRole = inv.role === "STUDENT" ? "STUDENT" : inv.role === "TEACHING_ASSISTANT" ? "TEACHING_ASSISTANT" : "TEACHER";
  await db.$transaction(async (tx) => {
    await ensureMembership(viewer.user.id, inv.classroom.institutionId, instRole, tx);
    await upsertClassMember(inv.classroomId, viewer.user.id, inv.role === "TEACHER" ? "CO_TEACHER" : inv.role, tx);
    await tx.classroomInvitation.update({ where: { id }, data: { status: "ACCEPTED" } });
    await tx.session.update({ where: { id: viewer.sessionId }, data: { activeInstitution: inv.classroom.institutionId } });
  });
  await audit({ actorId: viewer.user.id, institutionId: inv.classroom.institutionId, action: "classroom.invitation_accept", entityType: "Classroom", entityId: inv.classroomId });
  redirect(`/classes/${inv.classroomId}`);
});

export const declineInvitationAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionViewer();
  await db.classroomInvitation.updateMany({ where: { id, email: viewer.user.email.toLowerCase(), status: "PENDING" }, data: { status: "REVOKED" } });
  redirect("/classes");
});

export const revokeInvitationAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionViewer();
  const inv = await db.classroomInvitation.findUnique({ where: { id } });
  if (!inv) throw notFound();
  await requireClassroomAbility(viewer, inv.classroomId, "manage");
  await db.classroomInvitation.update({ where: { id }, data: { status: "REVOKED" } });
  return ok(null, "Invitation revoked.");
});

export const removeMemberAction = defineAction(memberSchema, async ({ classroomId, userId }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "manage");
  if (userId === access.classroom.ownerId) throw new AppError("Transfer ownership before removing the class owner.");
  const member = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId, userId } } });
  if (!member) throw notFound();
  if (member.role !== "STUDENT" && !access.isOwner && !access.isOverseer) throw forbidden("Only the class owner can remove teachers.");
  await db.classroomMember.update({ where: { id: member.id }, data: { status: "REMOVED" } });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "classroom.member_remove", entityType: "ClassroomMember", entityId: member.id, metadata: { userId } });
  return ok(null, "Removed from class.");
});

export const changeMemberRoleAction = defineAction(changeRoleSchema, async ({ classroomId, userId, role }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "manage");
  if (!access.isOwner && !access.isOverseer) throw forbidden("Only the class owner can change teaching roles.");
  const member = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId, userId } } });
  if (!member || member.role === "STUDENT" || member.role === "TEACHER") throw new AppError("Only co-teachers and teaching assistants can change roles.");
  await ensureMembership(userId, access.classroom.institutionId, role === "CO_TEACHER" ? "TEACHER" : "TEACHING_ASSISTANT");
  await db.classroomMember.update({ where: { id: member.id }, data: { role } });
  return ok(null, "Role updated.");
});

export const transferOwnershipAction = defineAction(memberSchema, async ({ classroomId, userId }) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "manage");
  if (!access.isOwner && !access.isOverseer) throw forbidden("Only the class owner can transfer ownership.");
  const member = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId, userId } } });
  if (!member || member.status !== "ACTIVE" || member.role !== "CO_TEACHER") throw new AppError("Ownership can only be transferred to a co-teacher.");
  const previousOwner = access.classroom.ownerId;
  await db.$transaction([
    db.classroom.update({ where: { id: classroomId }, data: { ownerId: userId } }),
    db.classroomMember.update({ where: { id: member.id }, data: { role: "TEACHER" } }),
    db.classroomMember.updateMany({ where: { classroomId, userId: previousOwner }, data: { role: "CO_TEACHER" } }),
  ]);
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "classroom.transfer_ownership", entityType: "Classroom", entityId: classroomId, metadata: { from: previousOwner, to: userId } });
  await notify({ userIds: [userId], institutionId: access.classroom.institutionId, category: "ADMIN", title: `You now own ${access.classroom.name}`, link: `/classes/${classroomId}` });
  return ok(null, "Ownership transferred.");
});

export const transferStudentAction = defineAction(transferStudentSchema, async ({ classroomId, userId, targetClassroomId }) => {
  const viewer = await actionViewer();
  const from = await requireClassroomAbility(viewer, classroomId, "manage");
  const to = await requireClassroomAbility(viewer, targetClassroomId, "manage");
  if (from.classroom.institutionId !== to.classroom.institutionId) throw new AppError("Students can only be transferred within the same institution.");
  const member = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId, userId } } });
  if (!member || member.role !== "STUDENT") throw notFound("Student not found in this class.");
  await db.$transaction(async (tx) => {
    await tx.classroomMember.update({ where: { id: member.id }, data: { status: "TRANSFERRED" } });
    await upsertClassMember(targetClassroomId, userId, "STUDENT", tx);
  });
  await audit({ actorId: viewer.user.id, institutionId: from.classroom.institutionId, action: "classroom.student_transfer", entityType: "ClassroomMember", entityId: member.id, metadata: { from: classroomId, to: targetClassroomId } });
  await notify({ userIds: [userId], institutionId: from.classroom.institutionId, category: "ADMIN", title: `You were moved to ${to.classroom.name}`, link: `/classes/${targetClassroomId}` });
  return ok(null, `Student moved to ${to.classroom.name}.`);
});

export const leaveClassroomAction = defineAction(classroomIdSchema, async ({ classroomId }) => {
  const viewer = await actionViewer();
  const member = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId, userId: viewer.user.id } } });
  if (!member || member.status !== "ACTIVE") throw notFound();
  if (member.role === "TEACHER") throw new AppError("Transfer ownership before leaving your own class.");
  await db.classroomMember.update({ where: { id: member.id }, data: { status: "REMOVED" } });
  redirect("/classes");
});

// ── Topics ──────────────────────────────────────────────────────────────────

export const createTopicAction = defineAction(topicSchema, async ({ classroomId, name }) => {
  const viewer = await actionViewer();
  await requireClassroomAbility(viewer, classroomId, "teach");
  const count = await db.topic.count({ where: { classroomId } });
  await db.topic.create({ data: { classroomId, name, position: count } });
  return ok(null, "Topic added.");
});

export const renameTopicAction = defineAction(renameTopicSchema, async ({ topicId, name }) => {
  const viewer = await actionViewer();
  const topic = await db.topic.findUnique({ where: { id: topicId } });
  if (!topic) throw notFound();
  await requireClassroomAbility(viewer, topic.classroomId, "teach");
  await db.topic.update({ where: { id: topicId }, data: { name } });
  return ok(null, "Topic renamed.");
});

export const deleteTopicAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionViewer();
  const topic = await db.topic.findUnique({ where: { id } });
  if (!topic) throw notFound();
  await requireClassroomAbility(viewer, topic.classroomId, "teach");
  await db.topic.delete({ where: { id } }); // classwork keeps existing with topicId set to null
  return ok(null, "Topic deleted. Its classwork moved to \"No topic\".");
});

export const reorderTopicsAction = defineAction(reorderTopicsSchema, async ({ classroomId, topicIds }) => {
  const viewer = await actionViewer();
  await requireClassroomAbility(viewer, classroomId, "teach");
  const topics = await db.topic.findMany({ where: { classroomId }, select: { id: true } });
  const valid = new Set(topics.map((t) => t.id));
  if (topicIds.some((id) => !valid.has(id))) throw new AppError("Topic list is out of date. Refresh and try again.");
  await db.$transaction(topicIds.map((id, i) => db.topic.update({ where: { id }, data: { position: i } })));
  return ok(null);
});
