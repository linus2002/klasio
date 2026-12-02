import "server-only";
import type { ClassworkType, Prisma, SubmissionStatus } from "@prisma/client";
import { db } from "@/server/db";
import { attachmentSelect } from "@/server/attachments";
import type { ClassroomAccess } from "@/server/authz/classroom";
import { effectiveStatus, TURNED_IN } from "@/server/work-status";
import { assignedStudentIds, isAssigned, readPeerConfig, readQuestionConfig } from "./server";

type Access = NonNullable<ClassroomAccess>;

/** Classwork page: topics with their items, filtered by role. */
export async function getClassworkList(access: Access, viewerId: string) {
  const classroomId = access.classroom.id;
  const staff = access.can.staff;
  const [topics, items] = await Promise.all([
    db.topic.findMany({ where: { classroomId }, orderBy: { position: "asc" }, select: { id: true, name: true } }),
    db.classwork.findMany({
      where: { classroomId, deletedAt: null, ...(staff ? {} : { status: "PUBLISHED" }) },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      include: {
        assignees: { select: { userId: true } },
        submissions: staff
          ? { where: { status: { in: ["SUBMITTED", "LATE"] } }, select: { id: true } }
          : { where: { studentId: { in: access.isGuardian ? access.guardianOf : [viewerId] } }, select: { status: true, studentId: true, submittedAt: true } },
      },
    }),
  ]);
  const studentFilter = access.isStudent ? [viewerId] : access.isGuardian ? access.guardianOf : null;
  const visible = items.filter((cw) => !studentFilter || studentFilter.some((sid) => isAssigned(cw, sid)));
  const now = new Date();
  return {
    topics,
    items: visible.map((cw) => {
      const own = !staff ? cw.submissions[0] : undefined;
      return {
        id: cw.id,
        type: cw.type,
        title: cw.title,
        topicId: cw.topicId,
        status: cw.status,
        dueAt: cw.dueAt,
        publishAt: cw.publishAt,
        publishedAt: cw.publishedAt,
        maxPoints: cw.maxPoints,
        assignToAll: cw.assignToAll,
        assigneeCount: cw.assignees.length,
        toReview: staff ? cw.submissions.length : 0,
        myStatus: !staff && cw.type !== "MATERIAL" ? effectiveStatus(own as { status: SubmissionStatus } | undefined, cw, now) : null,
      };
    }),
  };
}
export type ClassworkListItem = Awaited<ReturnType<typeof getClassworkList>>["items"][number];

export async function getTemplates(institutionId: string, viewerId: string) {
  return db.classworkTemplate.findMany({
    where: { institutionId, OR: [{ ownerId: viewerId }, { shared: true }] },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, type: true, shared: true, ownerId: true, createdAt: true },
    take: 100,
  });
}

/** Data for the create/edit form. */
export async function getFormOptions(access: Access, viewerId: string) {
  const classroomId = access.classroom.id;
  const [topics, categories, rubrics, students] = await Promise.all([
    db.topic.findMany({ where: { classroomId }, orderBy: { position: "asc" }, select: { id: true, name: true } }),
    db.gradeCategory.findMany({ where: { classroomId }, orderBy: { position: "asc" }, select: { id: true, name: true, weight: true } }),
    db.rubric.findMany({
      where: { institutionId: access.classroom.institutionId, ownerId: viewerId },
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true, criteria: { select: { levels: { select: { points: true } } } } },
    }),
    db.classroomMember.findMany({
      where: { classroomId, status: "ACTIVE", role: "STUDENT" },
      select: { user: { select: { id: true, name: true } } },
      orderBy: { user: { name: "asc" } },
    }),
  ]);
  return {
    topics,
    categories,
    rubrics: rubrics.map((r) => ({ id: r.id, title: r.title, maxPoints: r.criteria.reduce((s, c) => s + Math.max(0, ...c.levels.map((l) => l.points)), 0) })),
    students: students.map((s) => s.user),
  };
}
export type FormOptions = Awaited<ReturnType<typeof getFormOptions>>;

export async function getClassworkForEdit(classworkId: string) {
  return db.classwork.findUnique({
    where: { id: classworkId },
    include: { attachments: { select: attachmentSelect }, assignees: { select: { userId: true } } },
  });
}

/** Detail header data visible to everyone with access. */
export async function getClassworkDetail(classworkId: string) {
  const cw = await db.classwork.findUniqueOrThrow({
    where: { id: classworkId },
    include: {
      author: { select: { id: true, name: true } },
      topic: { select: { name: true } },
      gradeCategory: { select: { name: true } },
      attachments: { select: attachmentSelect },
      assignees: { select: { userId: true } },
      rubric: { include: { criteria: { orderBy: { position: "asc" }, include: { levels: { orderBy: { position: "asc" } } } } } },
      quiz: { select: { id: true, durationMinutes: true, attemptsAllowed: true, startsAt: true, endsAt: true, _count: { select: { questions: true } } } },
      comments: {
        where: { deletedAt: null, hiddenAt: null },
        orderBy: { createdAt: "asc" },
        include: { author: { select: { id: true, name: true } } },
      },
    },
  });
  return { ...cw, questionCfg: readQuestionConfig(cw.questionConfig), peerCfg: readPeerConfig(cw.peerReview) };
}
export type ClassworkDetail = Awaited<ReturnType<typeof getClassworkDetail>>;

const submissionInclude = {
  versions: { orderBy: { version: "desc" }, include: { attachments: { select: attachmentSelect } } },
  feedbackAttachments: { select: attachmentSelect },
  rubricScores: true,
  comments: { where: { deletedAt: null, isPrivate: true }, orderBy: { createdAt: "asc" }, include: { author: { select: { id: true, name: true } } } },
  events: { orderBy: { createdAt: "desc" }, take: 50, include: { actor: { select: { name: true } } } },
  similarity: { orderBy: { createdAt: "desc" }, take: 1 },
} satisfies Prisma.SubmissionInclude;

export async function getSubmission(classworkId: string, studentId: string) {
  return db.submission.findUnique({ where: { classworkId_studentId: { classworkId, studentId } }, include: submissionInclude });
}
export type SubmissionFull = NonNullable<Awaited<ReturnType<typeof getSubmission>>>;

/** Shape returned to students: hides unreleased grades and teacher-only data. */
export function studentView(sub: SubmissionFull | null) {
  if (!sub) return null;
  const released = Boolean(sub.returnedAt);
  return {
    id: sub.id,
    status: sub.status,
    submittedAt: sub.submittedAt,
    isLate: sub.isLate,
    answer: sub.answer,
    draftText: sub.draftText,
    draftRevision: sub.draftRevision,
    draftUpdatedAt: sub.draftUpdatedAt,
    returnedAt: sub.returnedAt,
    grade: released ? sub.grade : null,
    feedback: released ? sub.feedback : null,
    feedbackAttachments: released ? sub.feedbackAttachments : [],
    rubricScores: released ? sub.rubricScores : [],
    versions: sub.versions,
    comments: sub.comments,
  };
}
export type StudentSubmissionView = NonNullable<ReturnType<typeof studentView>>;

/** Staff list of students with their status for one classwork. */
export async function getStudentWorkList(cw: { id: string; classroomId: string; assignToAll: boolean; assignees: { userId: string }[]; dueAt: Date | null; type: ClassworkType }) {
  const ids = await assignedStudentIds(cw);
  const [users, subs] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.submission.findMany({
      where: { classworkId: cw.id, studentId: { in: ids } },
      select: { id: true, studentId: true, status: true, submittedAt: true, isLate: true, draftGrade: true, grade: true, returnedAt: true, similarity: { orderBy: { createdAt: "desc" }, take: 1, select: { score: true } } },
    }),
  ]);
  const now = new Date();
  const rows = users.map((u) => {
    const s = subs.find((x) => x.studentId === u.id) ?? null;
    return {
      student: u,
      status: effectiveStatus(s, cw, now),
      submittedAt: s?.submittedAt ?? null,
      isLate: s?.isLate ?? false,
      draftGrade: s?.draftGrade ?? null,
      grade: s?.grade ?? null,
      returned: Boolean(s?.returnedAt),
      similarity: s?.similarity[0]?.score ?? null,
    };
  });
  const counts = {
    assigned: rows.length,
    turnedIn: rows.filter((r) => TURNED_IN.includes(r.status)).length,
    missing: rows.filter((r) => r.status === "MISSING").length,
    returned: rows.filter((r) => r.returned).length,
  };
  return { rows, counts };
}
export type StudentWorkRow = Awaited<ReturnType<typeof getStudentWorkList>>["rows"][number];

/** Peer review data for the current student and for staff tracking. */
export async function getPeerReviews(classworkId: string, viewerId: string, staff: boolean) {
  const [toDo, received, all] = await Promise.all([
    db.peerReview.findMany({
      where: { classworkId, reviewerId: viewerId },
      include: { submission: { include: { versions: { orderBy: { version: "desc" }, take: 1, include: { attachments: { select: attachmentSelect } } }, student: { select: { name: true } } } } },
      orderBy: { createdAt: "asc" },
    }),
    db.peerReview.findMany({
      where: { classworkId, submission: { studentId: viewerId }, status: "completed", hiddenByTeacher: false },
      include: { reviewer: { select: { name: true } } },
      orderBy: { completedAt: "asc" },
    }),
    staff
      ? db.peerReview.findMany({
          where: { classworkId },
          include: { reviewer: { select: { name: true } }, submission: { select: { student: { select: { name: true } } } } },
          orderBy: { createdAt: "asc" },
        })
      : [],
  ]);
  return { toDo, received, all };
}

/** Student to-do across classes. */
export async function getTodo(viewerId: string, institutionId: string, classroomId?: string) {
  const items = await db.classwork.findMany({
    where: {
      deletedAt: null,
      status: "PUBLISHED",
      type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION"] },
      classroom: { institutionId, deletedAt: null, archivedAt: null, members: { some: { userId: viewerId, role: "STUDENT", status: "ACTIVE" } } },
      ...(classroomId ? { classroomId } : {}),
      OR: [{ assignToAll: true }, { assignees: { some: { userId: viewerId } } }],
    },
    include: {
      classroom: { select: { id: true, name: true } },
      submissions: { where: { studentId: viewerId }, select: { status: true, submittedAt: true, grade: true, returnedAt: true } },
    },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }],
    take: 500,
  });
  const now = new Date();
  return items.map((cw) => {
    const s = cw.submissions[0];
    return {
      id: cw.id,
      title: cw.title,
      type: cw.type,
      dueAt: cw.dueAt,
      maxPoints: cw.maxPoints,
      classroom: cw.classroom,
      status: effectiveStatus(s, cw, now),
      submittedAt: s?.submittedAt ?? null,
      grade: s?.returnedAt ? s.grade : null,
    };
  });
}

/** Teacher/TA review queue across classes. */
export async function getReviewQueue(viewerId: string, institutionId: string, classroomId?: string) {
  const subs = await db.submission.findMany({
    where: {
      status: { in: ["SUBMITTED", "LATE", "GRADED"] },
      classwork: {
        deletedAt: null,
        type: { in: ["ASSIGNMENT", "QUESTION"] },
        ...(classroomId ? { classroomId } : {}),
        classroom: { institutionId, deletedAt: null, members: { some: { userId: viewerId, status: "ACTIVE", role: { not: "STUDENT" } } } },
      },
    },
    include: {
      student: { select: { id: true, name: true } },
      classwork: { select: { id: true, title: true, maxPoints: true, dueAt: true, classroom: { select: { id: true, name: true } } } },
    },
    orderBy: { submittedAt: "asc" },
    take: 500,
  });
  return subs;
}
