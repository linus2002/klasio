"use server";

import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionViewer } from "@/server/authz/viewer";
import { getClassroomAccess, requireClassroomAbility } from "@/server/authz/classroom";
import { buildAttachments } from "@/server/attachments";
import { announcePost } from "@/server/scheduling";
import { notify } from "@/server/notifications";
import { channels, publish } from "@/server/realtime";
import { enforceRateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import {
  commentIdSchema,
  commentSchema,
  createPostSchema,
  editCommentSchema,
  editPostSchema,
  hideCommentSchema,
  lockSchema,
  pinSchema,
  postIdSchema,
  reactSchema,
} from "./schemas";

async function loadPost(postId: string) {
  const post = await db.post.findUnique({ where: { id: postId } });
  if (!post || post.deletedAt) throw notFound("Post not found.");
  return post;
}

/** Notify classmates mentioned as @Firstname in a post or comment. */
async function notifyMentions(classroomId: string, body: string, actorId: string, link: string, classroomName: string, institutionId: string) {
  if (!body.includes("@")) return;
  const lower = body.toLowerCase();
  const members = await db.classroomMember.findMany({ where: { classroomId, status: "ACTIVE" }, select: { user: { select: { id: true, name: true } } } });
  const mentioned = members
    .map((m) => m.user)
    .filter((u) => {
      const first = u.name.split(" ")[0]!.toLowerCase();
      return lower.includes(`@${u.name.toLowerCase()}`) || new RegExp(`@${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower);
    })
    .map((u) => u.id);
  await notify({ userIds: mentioned, excludeUserId: actorId, institutionId, category: "ANNOUNCEMENT", title: `You were mentioned in ${classroomName}`, body: body.slice(0, 160), link });
}

export const createPostAction = defineAction(createPostSchema, async (input) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, input.classroomId, "post");
  await enforceRateLimit(`post:${viewer.user.id}`, 30, 600);
  const staff = access.can.staff;
  const type = staff ? input.type : input.type === "ANNOUNCEMENT" ? "DISCUSSION" : input.type;
  if (input.isAnonymous && (staff || type !== "QUESTION" || !access.settings.anonymousQuestions)) {
    throw new AppError("Anonymous posting is only available for student questions when your teacher enables it.");
  }
  if (!staff && (input.scheduledAt || input.audienceIds.length)) throw forbidden("Only teachers can schedule or target posts.");
  if (input.audienceIds.length) {
    const valid = await db.classroomMember.count({ where: { classroomId: input.classroomId, userId: { in: input.audienceIds }, role: "STUDENT", status: "ACTIVE" } });
    if (valid !== input.audienceIds.length) throw new AppError("Some selected students are no longer in this class.");
  }
  const scheduled = input.scheduledAt && input.scheduledAt.getTime() > Date.now() + 30_000;
  const post = await db.post.create({
    data: {
      classroomId: input.classroomId,
      authorId: viewer.user.id,
      body: input.body,
      type,
      isAnonymous: input.isAnonymous,
      audienceIds: input.audienceIds,
      status: scheduled ? "SCHEDULED" : "PUBLISHED",
      scheduledAt: scheduled ? input.scheduledAt : null,
      publishedAt: scheduled ? null : new Date(),
      attachments: { create: await buildAttachments(viewer.user.id, input.attachments) },
    },
  });
  await db.activityEvent.create({ data: { userId: viewer.user.id, institutionId: access.classroom.institutionId, classroomId: input.classroomId, type: "post" } });
  if (!scheduled) {
    await announcePost(post);
    await notifyMentions(input.classroomId, input.body, viewer.user.id, `/classes/${input.classroomId}#post-${post.id}`, access.classroom.name, access.classroom.institutionId);
  }
  return ok(post.id, scheduled ? "Post scheduled." : "Posted.");
});

export const editPostAction = defineAction(editPostSchema, async ({ postId, body }) => {
  const viewer = await actionViewer();
  const post = await loadPost(postId);
  if (post.authorId !== viewer.user.id) throw forbidden("You can only edit your own posts.");
  await requireClassroomAbility(viewer, post.classroomId, "view");
  await db.post.update({ where: { id: postId }, data: { body, editedAt: new Date() } });
  return ok(null, "Post updated.");
});

export const deletePostAction = defineAction(postIdSchema, async ({ postId }) => {
  const viewer = await actionViewer();
  const post = await loadPost(postId);
  const access = await getClassroomAccess(viewer, post.classroomId);
  if (!access) throw notFound();
  if (post.authorId !== viewer.user.id && !access.can.moderate) throw forbidden();
  await db.post.update({ where: { id: postId }, data: { deletedAt: new Date() } });
  if (post.authorId !== viewer.user.id) {
    await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "stream.post_moderated", entityType: "Post", entityId: postId });
  }
  return ok(null, "Post deleted.");
});

export const pinPostAction = defineAction(pinSchema, async ({ postId, pinned }) => {
  const viewer = await actionViewer();
  const post = await loadPost(postId);
  await requireClassroomAbility(viewer, post.classroomId, "moderate");
  await db.post.update({ where: { id: postId }, data: { pinned } });
  return ok(null, pinned ? "Pinned to the top of the stream." : "Unpinned.");
});

export const lockCommentsAction = defineAction(lockSchema, async ({ postId, locked }) => {
  const viewer = await actionViewer();
  const post = await loadPost(postId);
  await requireClassroomAbility(viewer, post.classroomId, "moderate");
  await db.post.update({ where: { id: postId }, data: { commentsLocked: locked } });
  return ok(null, locked ? "Comments turned off." : "Comments turned on.");
});

export const publishNowAction = defineAction(postIdSchema, async ({ postId }) => {
  const viewer = await actionViewer();
  const post = await loadPost(postId);
  await requireClassroomAbility(viewer, post.classroomId, "teach");
  if (post.status !== "SCHEDULED") throw new AppError("This post is already published.");
  const updated = await db.post.update({ where: { id: postId }, data: { status: "PUBLISHED", publishedAt: new Date(), scheduledAt: null } });
  await announcePost(updated);
  return ok(null, "Published.");
});

export const addCommentAction = defineAction(commentSchema, async ({ postId, body, parentId }) => {
  const viewer = await actionViewer();
  const post = await loadPost(postId);
  const access = await requireClassroomAbility(viewer, post.classroomId, "comment");
  await enforceRateLimit(`comment:${viewer.user.id}`, 60, 600);
  if (post.commentsLocked && !access.can.moderate) throw forbidden("Comments are turned off for this post.");
  if (post.status !== "PUBLISHED") throw new AppError("You can comment once the post is published.");
  if (access.isStudent && post.audienceIds.length && !post.audienceIds.includes(viewer.user.id)) throw notFound();
  if (parentId) {
    const parent = await db.comment.findUnique({ where: { id: parentId } });
    if (!parent || parent.postId !== postId) throw new AppError("The comment you're replying to no longer exists.");
  }
  const comment = await db.comment.create({ data: { postId, body, parentId: parentId ?? null, authorId: viewer.user.id } });
  await db.activityEvent.create({ data: { userId: viewer.user.id, institutionId: access.classroom.institutionId, classroomId: post.classroomId, type: "comment" } });
  const link = `/classes/${post.classroomId}#post-${postId}`;
  // Notify the post author and anyone being replied to.
  const replyTarget = parentId ? (await db.comment.findUnique({ where: { id: parentId }, select: { authorId: true } }))?.authorId : null;
  await notify({
    userIds: [post.authorId, ...(replyTarget ? [replyTarget] : [])],
    excludeUserId: viewer.user.id,
    institutionId: access.classroom.institutionId,
    category: "ANNOUNCEMENT",
    title: `${viewer.user.name} commented in ${access.classroom.name}`,
    body: body.slice(0, 160),
    link,
    groupKey: `comments:${postId}`,
  });
  await notifyMentions(post.classroomId, body, viewer.user.id, link, access.classroom.name, access.classroom.institutionId);
  await publish(channels.classroom(post.classroomId), { type: "stream", classroomId: post.classroomId, postId });
  return ok(comment.id);
});

export const editCommentAction = defineAction(editCommentSchema, async ({ commentId, body }) => {
  const viewer = await actionViewer();
  const comment = await db.comment.findUnique({ where: { id: commentId } });
  if (!comment || comment.deletedAt) throw notFound();
  if (comment.authorId !== viewer.user.id) throw forbidden("You can only edit your own comments.");
  await db.comment.update({ where: { id: commentId }, data: { body, editedAt: new Date() } });
  return ok(null, "Comment updated.");
});

async function commentClassroom(commentId: string) {
  const comment = await db.comment.findUnique({
    where: { id: commentId },
    include: { post: { select: { classroomId: true } }, classwork: { select: { classroomId: true } }, submission: { select: { classwork: { select: { classroomId: true } } } } },
  });
  if (!comment || comment.deletedAt) throw notFound();
  const classroomId = comment.post?.classroomId ?? comment.classwork?.classroomId ?? comment.submission?.classwork.classroomId;
  if (!classroomId) throw notFound();
  return { comment, classroomId };
}

export const deleteCommentAction = defineAction(commentIdSchema, async ({ commentId }) => {
  const viewer = await actionViewer();
  const { comment, classroomId } = await commentClassroom(commentId);
  const access = await getClassroomAccess(viewer, classroomId);
  if (!access) throw notFound();
  if (comment.authorId !== viewer.user.id && !access.can.moderate) throw forbidden();
  await db.comment.update({ where: { id: commentId }, data: { deletedAt: new Date() } });
  return ok(null, "Comment deleted.");
});

export const hideCommentAction = defineAction(hideCommentSchema, async ({ commentId, hidden }) => {
  const viewer = await actionViewer();
  const { classroomId } = await commentClassroom(commentId);
  const access = await requireClassroomAbility(viewer, classroomId, "moderate");
  await db.comment.update({ where: { id: commentId }, data: hidden ? { hiddenAt: new Date(), hiddenById: viewer.user.id } : { hiddenAt: null, hiddenById: null } });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: hidden ? "stream.comment_hidden" : "stream.comment_unhidden", entityType: "Comment", entityId: commentId });
  return ok(null, hidden ? "Comment hidden from students." : "Comment visible again.");
});

export const toggleReactionAction = defineAction(reactSchema, async ({ postId, commentId, emoji }) => {
  const viewer = await actionViewer();
  if (!postId === !commentId) throw new AppError("React to either a post or a comment.");
  const classroomId = postId ? (await loadPost(postId)).classroomId : (await commentClassroom(commentId!)).classroomId;
  await requireClassroomAbility(viewer, classroomId, "comment");
  const existing = await db.reaction.findFirst({ where: { userId: viewer.user.id, emoji, postId: postId ?? null, commentId: commentId ?? null } });
  if (existing) await db.reaction.delete({ where: { id: existing.id } });
  else await db.reaction.create({ data: { userId: viewer.user.id, emoji, postId: postId ?? null, commentId: commentId ?? null } });
  return ok(!existing);
});
