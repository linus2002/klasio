import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { notFound, forbidden } from "@/server/errors";
import type { Viewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";

type Ability = "view" | "teach" | "grade" | "submit" | "comment" | "manage" | "moderate";

/** Load a classwork item and the viewer's classroom access; enforces visibility rules. */
export async function loadClasswork(viewer: Viewer, classworkId: string, ability: Ability = "view") {
  const cw = await db.classwork.findUnique({
    where: { id: classworkId },
    include: { assignees: { select: { userId: true } } },
  });
  if (!cw || cw.deletedAt) throw notFound("This classwork no longer exists.");
  const access = await getClassroomAccess(viewer, cw.classroomId);
  if (!access) throw notFound("This classwork no longer exists.");
  if (!access.can.staff) {
    if (cw.status !== "PUBLISHED") throw notFound("This classwork no longer exists.");
    if (access.isStudent && !isAssigned(cw, viewer.user.id)) throw notFound("This classwork isn't assigned to you.");
  }
  if (ability !== "view" && !access.can[ability]) throw forbidden();
  return { cw, access };
}

export function isAssigned(cw: { assignToAll: boolean; assignees: { userId: string }[] }, userId: string) {
  return cw.assignToAll || cw.assignees.some((a) => a.userId === userId);
}

export async function assignedStudentIds(cw: { id: string; classroomId: string; assignToAll: boolean; assignees: { userId: string }[] }) {
  const members = await db.classroomMember.findMany({
    where: { classroomId: cw.classroomId, status: "ACTIVE", role: "STUDENT" },
    select: { userId: true },
  });
  const ids = members.map((m) => m.userId);
  return cw.assignToAll ? ids : ids.filter((id) => cw.assignees.some((a) => a.userId === id));
}

export async function ensureSubmission(classworkId: string, studentId: string, tx: Prisma.TransactionClient = db) {
  return tx.submission.upsert({
    where: { classworkId_studentId: { classworkId, studentId } },
    create: { classworkId, studentId },
    update: {},
  });
}

export async function logEvent(submissionId: string, actorId: string | null, type: string, data?: Prisma.InputJsonValue, tx: Prisma.TransactionClient = db) {
  await tx.submissionEvent.create({ data: { submissionId, actorId, type, data } });
}

/** Record a classwork view for analytics, at most once per hour per user and item. */
export async function recordView(userId: string, institutionId: string, classroomId: string, classworkId: string) {
  const since = new Date(Date.now() - 3600_000);
  const recent = await db.activityEvent.findFirst({
    where: { userId, classroomId, type: "view_classwork", createdAt: { gte: since } },
    select: { id: true },
  });
  // ActivityEvent has no entity column; one view per class per hour keeps the signal meaningful without spamming.
  if (recent) return;
  void classworkId;
  await db.activityEvent.create({ data: { userId, institutionId, classroomId, type: "view_classwork" } });
}

export type PeerReviewConfig = { enabled: boolean; reviewersPerSubmission: number; anonymous: boolean; dueAt: string | null };

export function readPeerConfig(v: unknown): PeerReviewConfig {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    enabled: Boolean(o.enabled),
    reviewersPerSubmission: Math.min(5, Math.max(1, Number(o.reviewersPerSubmission) || 2)),
    anonymous: o.anonymous === undefined ? true : Boolean(o.anonymous),
    dueAt: typeof o.dueAt === "string" ? o.dueAt : null,
  };
}

export type QuestionConfig = { kind: "short" | "choice"; choices: string[]; studentsCanReply: boolean };

export function readQuestionConfig(v: unknown): QuestionConfig {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    kind: o.kind === "choice" ? "choice" : "short",
    choices: Array.isArray(o.choices) ? o.choices.filter((c): c is string => typeof c === "string") : [],
    studentsCanReply: Boolean(o.studentsCanReply),
  };
}
