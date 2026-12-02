import "server-only";
import { db } from "./db";
import { notify } from "./notifications";
import { channels, publish } from "./realtime";
import { classroomStudentIds } from "@/features/classrooms/server";

/**
 * Notify students that a post went live. Respects audience targeting.
 */
export async function announcePost(post: { id: string; classroomId: string; authorId: string; body: string; audienceIds: string[]; type: string }) {
  const classroom = await db.classroom.findUniqueOrThrow({ where: { id: post.classroomId }, select: { name: true, institutionId: true } });
  const members = await db.classroomMember.findMany({ where: { classroomId: post.classroomId, status: "ACTIVE" }, select: { userId: true, role: true } });
  const recipients = members
    .filter((m) => m.role !== "STUDENT" || post.audienceIds.length === 0 || post.audienceIds.includes(m.userId))
    .map((m) => m.userId);
  await notify({
    userIds: recipients,
    excludeUserId: post.authorId,
    institutionId: classroom.institutionId,
    category: "ANNOUNCEMENT",
    title: post.type === "ANNOUNCEMENT" ? `New announcement in ${classroom.name}` : `New post in ${classroom.name}`,
    body: post.body.slice(0, 160),
    link: `/classes/${post.classroomId}#post-${post.id}`,
    groupKey: `stream:${post.classroomId}`,
  });
  await publish(channels.classroom(post.classroomId), { type: "stream", classroomId: post.classroomId, postId: post.id });
}

/**
 * Called when classwork becomes visible to students (immediately or on its
 * scheduled publish time): adds a stream entry and notifies assignees.
 */
export async function announceClasswork(classworkId: string) {
  const cw = await db.classwork.findUniqueOrThrow({
    where: { id: classworkId },
    include: { classroom: { select: { name: true, institutionId: true } }, assignees: { select: { userId: true } } },
  });
  const label = { ASSIGNMENT: "assignment", QUIZ: "quiz", QUESTION: "question", MATERIAL: "material", OFFLINE: "graded activity" }[cw.type];
  const existing = await db.post.findFirst({ where: { classworkId: cw.id, type: "SYSTEM" } });
  if (!existing) {
    await db.post.create({
      data: {
        classroomId: cw.classroomId,
        authorId: cw.authorId,
        type: "SYSTEM",
        body: `New ${label}: ${cw.title}`,
        classworkId: cw.id,
        status: "PUBLISHED",
        publishedAt: cw.publishedAt ?? new Date(),
        audienceIds: cw.assignToAll ? [] : cw.assignees.map((a) => a.userId),
      },
    });
  }
  const students = cw.assignToAll ? await classroomStudentIds(cw.classroomId) : cw.assignees.map((a) => a.userId);
  await notify({
    userIds: students,
    institutionId: cw.classroom.institutionId,
    category: cw.type === "QUIZ" ? "EXAM" : "ASSIGNMENT",
    title: `New ${label} in ${cw.classroom.name}`,
    body: cw.title,
    link: `/classes/${cw.classroomId}/classwork/${cw.id}`,
  });
  await publish(channels.classroom(cw.classroomId), { type: "stream", classroomId: cw.classroomId });
}

/**
 * Publish scheduled posts and classwork whose time has come. Runs lazily when
 * a class is viewed and periodically from /api/cron/tick, so publication does
 * not depend on any single mechanism.
 */
export async function publishDue(classroomId?: string) {
  const now = new Date();
  const scope = classroomId ? { classroomId } : {};
  const posts = await db.post.findMany({ where: { ...scope, status: "SCHEDULED", scheduledAt: { lte: now }, deletedAt: null } });
  for (const p of posts) {
    // updateMany with the status guard makes concurrent runs idempotent
    const res = await db.post.updateMany({ where: { id: p.id, status: "SCHEDULED" }, data: { status: "PUBLISHED", publishedAt: p.scheduledAt ?? now } });
    if (res.count) await announcePost(p);
  }
  const work = await db.classwork.findMany({ where: { ...scope, status: "SCHEDULED", publishAt: { lte: now }, deletedAt: null }, select: { id: true, publishAt: true } });
  for (const w of work) {
    const res = await db.classwork.updateMany({ where: { id: w.id, status: "SCHEDULED" }, data: { status: "PUBLISHED", publishedAt: w.publishAt ?? now } });
    if (res.count) await announceClasswork(w.id);
  }
  return { posts: posts.length, classwork: work.length };
}
