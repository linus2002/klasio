"use server";

import { z } from "zod";
import { NotificationCategory } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok, zf } from "@/server/action";
import { actionViewer } from "@/server/authz/viewer";
import { channels, publish } from "@/server/realtime";

async function pushUnread(userId: string) {
  const unread = await db.notification.count({ where: { userId, readAt: null } });
  await publish(channels.user(userId), { type: "notification", unread });
  return unread;
}

export const markNotificationReadAction = defineAction(z.object({ id: zf.id() }), async ({ id }) => {
  const viewer = await actionViewer();
  await db.notification.updateMany({ where: { id, userId: viewer.user.id, readAt: null }, data: { readAt: new Date() } });
  return ok(await pushUnread(viewer.user.id));
});

export const markAllNotificationsReadAction = defineAction(z.object({ category: z.enum(NotificationCategory).optional() }), async ({ category }) => {
  const viewer = await actionViewer();
  await db.notification.updateMany({ where: { userId: viewer.user.id, readAt: null, ...(category ? { category } : {}) }, data: { readAt: new Date() } });
  await pushUnread(viewer.user.id);
  return ok(null, "All caught up.");
});

export const deleteNotificationAction = defineAction(z.object({ id: zf.id() }), async ({ id }) => {
  const viewer = await actionViewer();
  await db.notification.deleteMany({ where: { id, userId: viewer.user.id } });
  await pushUnread(viewer.user.id);
  return ok(null);
});

export const recentNotificationsAction = defineAction(z.object({}), async () => {
  const viewer = await actionViewer();
  const items = await db.notification.findMany({
    where: { userId: viewer.user.id },
    orderBy: { createdAt: "desc" },
    take: 12,
    select: { id: true, title: true, body: true, link: true, category: true, readAt: true, createdAt: true },
  });
  return ok(items.map((n) => ({ ...n, createdAt: n.createdAt.toISOString(), readAt: n.readAt?.toISOString() ?? null })));
});

export const updateNotificationPreferencesAction = defineAction(
  z.object({
    prefs: z.array(z.object({ category: z.enum(NotificationCategory), inApp: z.boolean(), email: z.boolean(), push: z.boolean() })),
  }),
  async ({ prefs }) => {
    const viewer = await actionViewer();
    await db.$transaction(
      prefs.map((p) =>
        db.notificationPreference.upsert({
          where: { userId_category: { userId: viewer.user.id, category: p.category } },
          create: { userId: viewer.user.id, ...p },
          update: { inApp: p.inApp, email: p.email, push: p.push },
        }),
      ),
    );
    return ok(null, "Notification preferences saved.");
  },
);
