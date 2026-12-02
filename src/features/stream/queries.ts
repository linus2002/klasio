import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { attachmentSelect } from "@/server/attachments";
import type { ClassroomAccess } from "@/server/authz/classroom";

export async function getStream(access: NonNullable<ClassroomAccess>, viewerId: string, opts: { take?: number } = {}) {
  const classroomId = access.classroom.id;
  const audienceFilter: Prisma.PostWhereInput = access.can.staff
    ? {}
    : access.isGuardian
      ? { type: { in: ["ANNOUNCEMENT", "SYSTEM"] }, OR: [{ audienceIds: { isEmpty: true } }, { audienceIds: { hasSome: access.guardianOf } }] }
      : { OR: [{ audienceIds: { isEmpty: true } }, { audienceIds: { has: viewerId } }] };

  const posts = await db.post.findMany({
    where: { classroomId, deletedAt: null, status: "PUBLISHED", ...audienceFilter },
    orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
    take: opts.take ?? 40,
    include: {
      author: { select: { id: true, name: true } },
      attachments: { select: attachmentSelect },
      reactions: { select: { emoji: true, userId: true } },
      comments: {
        where: { deletedAt: null },
        orderBy: { createdAt: "asc" },
        include: { author: { select: { id: true, name: true } }, reactions: { select: { emoji: true, userId: true } } },
      },
    },
  });

  const scheduled = access.can.staff
    ? await db.post.findMany({
        where: { classroomId, deletedAt: null, status: "SCHEDULED" },
        orderBy: { scheduledAt: "asc" },
        include: { author: { select: { id: true, name: true } } },
      })
    : [];

  const classworkIds = posts.flatMap((p) => (p.classworkId ? [p.classworkId] : []));
  const classwork = classworkIds.length
    ? await db.classwork.findMany({ where: { id: { in: classworkIds }, deletedAt: null, status: "PUBLISHED" }, select: { id: true, type: true, title: true, dueAt: true } })
    : [];

  return {
    posts: posts
      .filter((p) => !p.classworkId || classwork.some((c) => c.id === p.classworkId))
      .map((p) => {
        const anonymous = p.isAnonymous;
        return {
          id: p.id,
          type: p.type,
          body: p.body,
          pinned: p.pinned,
          commentsLocked: p.commentsLocked,
          publishedAt: p.publishedAt ?? p.createdAt,
          editedAt: p.editedAt,
          isAnonymous: anonymous,
          // Anonymous questions hide the author from classmates; staff can still see who asked for moderation.
          author: anonymous && !access.can.staff && p.authorId !== viewerId ? null : p.author,
          isMine: p.authorId === viewerId,
          audienceCount: p.audienceIds.length,
          attachments: p.attachments,
          reactions: summarise(p.reactions, viewerId),
          classwork: classwork.find((c) => c.id === p.classworkId) ?? null,
          comments: access.isGuardian
            ? []
            : p.comments
                .filter((c) => !c.hiddenAt || access.can.moderate || c.authorId === viewerId)
                .map((c) => ({
                  id: c.id,
                  parentId: c.parentId,
                  body: c.body,
                  createdAt: c.createdAt,
                  editedAt: c.editedAt,
                  hidden: Boolean(c.hiddenAt),
                  author: c.author,
                  isMine: c.authorId === viewerId,
                  reactions: summarise(c.reactions, viewerId),
                })),
        };
      }),
    scheduled: scheduled.map((p) => ({ id: p.id, body: p.body, scheduledAt: p.scheduledAt, author: p.author })),
  };
}

function summarise(reactions: { emoji: string; userId: string }[], viewerId: string) {
  const map = new Map<string, { emoji: string; count: number; mine: boolean }>();
  for (const r of reactions) {
    const e = map.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false };
    e.count++;
    if (r.userId === viewerId) e.mine = true;
    map.set(r.emoji, e);
  }
  return Array.from(map.values());
}

export type StreamData = Awaited<ReturnType<typeof getStream>>;
export type StreamPost = StreamData["posts"][number];
