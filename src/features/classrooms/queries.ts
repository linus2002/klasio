import "server-only";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";

/** Classes the viewer belongs to (or oversees), with per-role counters. */
export async function listClassrooms(viewer: Viewer, opts: { archived: boolean; all?: boolean }) {
  if (!viewer.institution) return [];
  const oversee = opts.all && (viewer.can("classrooms.oversee") || viewer.isSystemAdmin);
  const classrooms = await db.classroom.findMany({
    where: {
      institutionId: viewer.institution.id,
      deletedAt: null,
      archivedAt: opts.archived ? { not: null } : null,
      ...(oversee ? {} : { members: { some: { userId: viewer.user.id, status: "ACTIVE" } } }),
    },
    include: {
      owner: { select: { id: true, name: true } },
      subject: { select: { name: true } },
      members: { where: { userId: viewer.user.id, status: "ACTIVE" }, select: { role: true } },
      _count: { select: { members: { where: { status: "ACTIVE", role: "STUDENT" } } } },
    },
    orderBy: [{ name: "asc" }],
  });
  if (!classrooms.length) return [];
  const ids = classrooms.map((c) => c.id);
  const now = new Date();

  // Students: assigned work not yet turned in. Staff: submissions waiting for a grade.
  const [todo, toReview] = await Promise.all([
    db.classwork.groupBy({
      by: ["classroomId"],
      where: {
        classroomId: { in: ids },
        deletedAt: null,
        status: "PUBLISHED",
        type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION"] },
        OR: [{ assignToAll: true }, { assignees: { some: { userId: viewer.user.id } } }],
        submissions: { none: { studentId: viewer.user.id, status: { in: ["SUBMITTED", "LATE", "RETURNED", "GRADED"] } } },
        classroom: { members: { some: { userId: viewer.user.id, role: "STUDENT", status: "ACTIVE" } } },
      },
      _count: true,
    }),
    db.submission.groupBy({
      by: ["classworkId"],
      where: {
        status: { in: ["SUBMITTED", "LATE"] },
        classwork: { classroomId: { in: ids }, deletedAt: null, classroom: { members: { some: { userId: viewer.user.id, status: "ACTIVE", role: { not: "STUDENT" } } } } },
      },
      _count: true,
    }),
  ]);
  const reviewWork = toReview.length
    ? await db.classwork.findMany({ where: { id: { in: toReview.map((r) => r.classworkId) } }, select: { id: true, classroomId: true } })
    : [];
  const reviewByClass = new Map<string, number>();
  for (const r of toReview) {
    const cid = reviewWork.find((w) => w.id === r.classworkId)?.classroomId;
    if (cid) reviewByClass.set(cid, (reviewByClass.get(cid) ?? 0) + r._count);
  }
  const upcoming = await db.classwork.findMany({
    where: { classroomId: { in: ids }, deletedAt: null, status: "PUBLISHED", dueAt: { gte: now, lte: new Date(now.getTime() + 7 * 86400_000) } },
    select: { id: true, title: true, dueAt: true, classroomId: true },
    orderBy: { dueAt: "asc" },
  });

  return classrooms.map((c) => ({
    id: c.id,
    name: c.name,
    section: c.section,
    subject: c.subject?.name ?? null,
    coverColor: c.coverColor,
    owner: c.owner,
    role: c.members[0]?.role ?? null,
    studentCount: c._count.members,
    archived: Boolean(c.archivedAt),
    todo: todo.find((t) => t.classroomId === c.id)?._count ?? 0,
    toReview: reviewByClass.get(c.id) ?? 0,
    upcoming: upcoming.filter((u) => u.classroomId === c.id).slice(0, 2),
  }));
}

export type ClassroomCardData = Awaited<ReturnType<typeof listClassrooms>>[number];

export async function academicOptions(institutionId: string) {
  const [subjects, terms] = await Promise.all([
    db.subject.findMany({ where: { institutionId }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    db.term.findMany({
      where: { institutionId },
      select: { id: true, name: true, academicYear: { select: { name: true, isCurrent: true } } },
      orderBy: [{ startDate: "desc" }],
    }),
  ]);
  return {
    subjects,
    terms: terms.map((t) => ({ id: t.id, label: `${t.academicYear.name} · ${t.name}`, current: t.academicYear.isCurrent })),
  };
}
