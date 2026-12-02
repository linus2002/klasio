import "server-only";
import type { NotificationCategory } from "@prisma/client";
import { db } from "./db";
import { env } from "./env";
import { emailLayout, sendEmail } from "./email";
import { channels, publish } from "./realtime";

export type NotifyInput = {
  userIds: string[];
  institutionId?: string | null;
  category: NotificationCategory;
  title: string;
  body?: string;
  link?: string;
  /**
   * Deduplication key. If an unread notification with the same key already
   * exists for a user, it is refreshed instead of creating a duplicate.
   */
  groupKey?: string;
  /** Skip this user (usually the actor who caused the event). */
  excludeUserId?: string;
};

/**
 * Deliver a notification in-app (and by email when the user opted in for
 * that category). Respects per-category preferences, deduplicates by
 * groupKey, and pushes an unread-count update over the real-time channel.
 */
export async function notify(input: NotifyInput) {
  const userIds = Array.from(new Set(input.userIds)).filter((id) => id && id !== input.excludeUserId);
  if (userIds.length === 0) return;

  const prefs = await db.notificationPreference.findMany({
    where: { userId: { in: userIds }, category: input.category },
  });
  const prefByUser = new Map(prefs.map((p) => [p.userId, p]));

  const inAppUsers = userIds.filter((id) => prefByUser.get(id)?.inApp ?? true);
  const emailUsers = userIds.filter((id) => prefByUser.get(id)?.email ?? defaultEmail(input.category));

  for (const userId of inAppUsers) {
    if (input.groupKey) {
      const existing = await db.notification.findFirst({ where: { userId, groupKey: input.groupKey, readAt: null } });
      if (existing) {
        await db.notification.update({
          where: { id: existing.id },
          data: { title: input.title, body: input.body, link: input.link, createdAt: new Date() },
        });
        continue;
      }
    }
    await db.notification.create({
      data: {
        userId,
        institutionId: input.institutionId ?? null,
        category: input.category,
        title: input.title,
        body: input.body,
        link: input.link,
        groupKey: input.groupKey,
      },
    });
  }

  await Promise.all(
    inAppUsers.map(async (userId) => {
      const unread = await db.notification.count({ where: { userId, readAt: null } });
      await publish(channels.user(userId), { type: "notification", unread, title: input.title, link: input.link ?? null });
    }),
  );

  if (emailUsers.length) {
    const users = await db.user.findMany({ where: { id: { in: emailUsers }, deletedAt: null, emailVerifiedAt: { not: null } }, select: { email: true } });
    const link = input.link ? new URL(input.link, env.APP_URL).toString() : undefined;
    for (const u of users) {
      const mail = emailLayout(input.title, input.body ?? "", link ? { label: "Open in Klasio", url: link } : undefined);
      await sendEmail({ to: u.email, subject: input.title, ...mail });
    }
  }
}

/** Email is opt-in by default except for categories families usually expect. */
function defaultEmail(category: NotificationCategory) {
  return category === "ATTENDANCE" || category === "INTERVENTION";
}
