import "server-only";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";
import { computePathStates, pathProgress } from "./server";

export async function listPaths(viewer: Viewer) {
  if (!viewer.institution) return { teaching: [], learning: [], teachClasses: [] };
  const memberships = await db.classroomMember.findMany({
    where: { userId: viewer.user.id, status: "ACTIVE", classroom: { institutionId: viewer.institution.id, deletedAt: null } },
    select: { role: true, classroom: { select: { id: true, name: true, archivedAt: true } } },
  });
  const teachIds = memberships.filter((m) => m.role === "TEACHER" || m.role === "CO_TEACHER").map((m) => m.classroom.id);
  const learnIds = memberships.filter((m) => m.role === "STUDENT").map((m) => m.classroom.id);
  const include = { classroom: { select: { id: true, name: true } }, steps: { select: { id: true, kind: true, prerequisiteIds: true, classworkId: true, resourceId: true, masteryThreshold: true } } };
  const [teaching, learningRaw] = await Promise.all([
    teachIds.length ? db.learningPath.findMany({ where: { classroomId: { in: teachIds } }, include, orderBy: { createdAt: "desc" } }) : [],
    learnIds.length ? db.learningPath.findMany({ where: { classroomId: { in: learnIds }, published: true }, include, orderBy: { createdAt: "desc" } }) : [],
  ]);
  const learning = await Promise.all(
    learningRaw.map(async (p) => {
      const states = await computePathStates(p.steps, viewer.user.id);
      const next = p.steps.filter((s) => ["available", "in_progress"].includes(states.get(s.id)?.state ?? "")).length;
      return { ...p, progress: pathProgress(states, p.steps), recommended: Array.from(states.values()).filter((s) => s.recommended).length, next };
    }),
  );
  return {
    teaching,
    learning,
    teachClasses: memberships.filter((m) => teachIds.includes(m.classroom.id) && !m.classroom.archivedAt).map((m) => m.classroom),
  };
}

export async function getPath(id: string) {
  return db.learningPath.findUnique({
    where: { id },
    include: {
      classroom: { select: { id: true, name: true, institutionId: true } },
      steps: {
        orderBy: { position: "asc" },
        include: {
          classwork: { select: { id: true, title: true, type: true, dueAt: true, maxPoints: true, status: true, deletedAt: true } },
          resource: { select: { id: true, title: true, type: true, deletedAt: true } },
        },
      },
    },
  });
}

export type PathDetail = NonNullable<Awaited<ReturnType<typeof getPath>>>;

/** Classwork and resources a teacher can link from a path step. */
export async function linkOptions(classroomId: string, institutionId: string) {
  const [classwork, resources] = await Promise.all([
    db.classwork.findMany({ where: { classroomId, deletedAt: null }, select: { id: true, title: true, type: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    db.resource.findMany({
      where: { institutionId, deletedAt: null, approvalStatus: "APPROVED", OR: [{ scope: "CLASSROOM", classroomId }, { scope: "INSTITUTION" }] },
      select: { id: true, title: true, scope: true },
      orderBy: { title: "asc" },
      take: 200,
    }),
  ]);
  return { classwork, resources };
}

/** Teacher view: every student's state on every step. */
export async function progressMatrix(path: PathDetail) {
  const students = await db.classroomMember.findMany({
    where: { classroomId: path.classroom!.id, status: "ACTIVE", role: "STUDENT" },
    select: { user: { select: { id: true, name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return Promise.all(
    students.map(async ({ user }) => {
      const states = await computePathStates(path.steps, user.id);
      return { student: user, states: Object.fromEntries(states), progress: pathProgress(states, path.steps) };
    }),
  );
}
