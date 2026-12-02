import "server-only";
import { db } from "@/server/db";
import { audit } from "@/server/audit";

export const DELETION_GRACE_DAYS = 14;

/**
 * Complete an account deletion: the account is anonymised rather than
 * hard-deleted so institutions keep academic records they are obliged to
 * retain, while personal identifiers are removed.
 */
export async function anonymiseUser(userId: string) {
  await db.$transaction([
    db.session.deleteMany({ where: { userId } }),
    db.verificationToken.deleteMany({ where: { userId } }),
    db.pushSubscription.deleteMany({ where: { userId } }),
    db.guardianLink.deleteMany({ where: { OR: [{ guardianId: userId }, { studentId: userId }] } }),
    db.searchHistory.deleteMany({ where: { userId } }),
    db.institutionMembership.updateMany({ where: { userId }, data: { status: "SUSPENDED", externalId: null } }),
    db.userProfile.updateMany({ where: { userId }, data: { bio: null, phone: null, dateOfBirth: null, pronouns: null } }),
    db.portfolioItem.deleteMany({ where: { studentId: userId } }),
    db.user.update({
      where: { id: userId },
      data: {
        name: "Deleted user",
        email: `deleted-${userId}@invalid`,
        passwordHash: null,
        avatarKey: null,
        twoFactorEnabled: false,
        twoFactorSecret: null,
        deletedAt: new Date(),
      },
    }),
  ]);
}

/** Process deletion requests whose grace period has ended. Called from the cron tick. */
export async function processDueDeletions(now = new Date()) {
  const due = await db.privacyRequest.findMany({ where: { type: "deletion", status: "pending", scheduledFor: { lte: now } } });
  for (const r of due) {
    await anonymiseUser(r.userId);
    await db.privacyRequest.update({ where: { id: r.id }, data: { status: "completed", completedAt: new Date() } });
    await audit({ actorId: null, action: "privacy.account_deleted", entityType: "User", entityId: r.userId });
  }
  return due.length;
}

/** Everything we hold that the user can take with them (data portability). */
export async function buildDataExport(userId: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerifiedAt: true,
      createdAt: true,
      lastLoginAt: true,
      twoFactorEnabled: true,
      profile: { select: { bio: true, phone: true, pronouns: true, dateOfBirth: true } },
      preferences: { select: { theme: true, fontScale: true, highContrast: true, reducedMotion: true, locale: true } },
    },
  });
  const [memberships, classes, submissions, attempts, attendance, messages, posts, comments, portfolio, achievements, guardianships, notificationPrefs] =
    await Promise.all([
      db.institutionMembership.findMany({ where: { userId }, select: { role: true, status: true, title: true, externalId: true, createdAt: true, institution: { select: { name: true } } } }),
      db.classroomMember.findMany({ where: { userId }, select: { role: true, status: true, joinedAt: true, classroom: { select: { name: true, section: true } } } }),
      db.submission.findMany({
        where: { studentId: userId },
        select: {
          status: true,
          submittedAt: true,
          isLate: true,
          grade: true,
          returnedAt: true,
          feedback: true,
          classwork: { select: { title: true, maxPoints: true, classroom: { select: { name: true } } } },
          versions: { select: { version: true, textResponse: true, submittedAt: true } },
        },
      }),
      db.quizAttempt.findMany({ where: { studentId: userId }, select: { attemptNumber: true, startedAt: true, submittedAt: true, score: true, maxScore: true, quiz: { select: { classwork: { select: { title: true } } } } } }),
      db.attendanceRecord.findMany({ where: { studentId: userId }, select: { status: true, note: true, session: { select: { date: true, classroom: { select: { name: true } } } } } }),
      db.message.findMany({ where: { senderId: userId, deletedAt: null }, select: { body: true, createdAt: true, conversationId: true } }),
      db.post.findMany({ where: { authorId: userId, deletedAt: null }, select: { body: true, type: true, createdAt: true, classroom: { select: { name: true } } } }),
      db.comment.findMany({ where: { authorId: userId, deletedAt: null }, select: { body: true, createdAt: true } }),
      db.portfolioItem.findMany({ where: { studentId: userId }, select: { kind: true, title: true, description: true, reflection: true, skills: true, url: true, occurredAt: true } }),
      db.userAchievement.findMany({ where: { userId }, select: { awardedAt: true, achievement: { select: { name: true, description: true } } } }),
      db.guardianLink.findMany({ where: { OR: [{ guardianId: userId }, { studentId: userId }] }, select: { relationship: true, status: true, guardian: { select: { name: true } }, student: { select: { name: true } } } }),
      db.notificationPreference.findMany({ where: { userId }, select: { category: true, inApp: true, email: true, push: true } }),
    ]);
  return {
    exportedAt: new Date().toISOString(),
    notice: "This file contains the personal data Klasio holds about you. Files you uploaded can be downloaded from the pages where you attached them.",
    user,
    memberships,
    classes,
    submissions,
    quizAttempts: attempts,
    attendance,
    messagesSent: messages,
    posts,
    comments,
    portfolio,
    achievements,
    guardianships,
    notificationPreferences: notificationPrefs,
  };
}
