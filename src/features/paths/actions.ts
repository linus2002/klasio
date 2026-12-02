"use server";

import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionViewer, type Viewer } from "@/server/authz/viewer";
import { requireClassroomAbility } from "@/server/authz/classroom";
import { notify } from "@/server/notifications";
import { classroomStudentIds } from "@/features/classrooms/server";
import { createPathSchema, idSchema, markStepSchema, publishPathSchema, reorderStepsSchema, stepSchema, updatePathSchema } from "./schemas";

async function managePath(viewer: Viewer, pathId: string) {
  const path = await db.learningPath.findUnique({ where: { id: pathId } });
  if (!path || !path.classroomId) throw notFound("Learning path not found.");
  const access = await requireClassroomAbility(viewer, path.classroomId, "teach");
  return { path, access };
}

/** Resolve a step's link ("cw:<id>" or "res:<id>") within the path's class. */
async function resolveLink(classroomId: string, institutionId: string, link?: string) {
  if (!link) return { classworkId: null, resourceId: null };
  const [kind, id] = link.split(":");
  if (kind === "cw" && id) {
    const cw = await db.classwork.findFirst({ where: { id, classroomId, deletedAt: null } });
    if (!cw) throw new AppError("That classwork isn't in this class.");
    return { classworkId: id, resourceId: null };
  }
  if (kind === "res" && id) {
    // Students must be able to open it: class resources or the approved institution library.
    const r = await db.resource.findFirst({
      where: { id, institutionId, deletedAt: null, approvalStatus: "APPROVED", OR: [{ scope: "CLASSROOM", classroomId }, { scope: "INSTITUTION" }] },
    });
    if (!r) throw new AppError("Link a resource shared with this class or the institution library.");
    return { classworkId: null, resourceId: id };
  }
  throw new AppError("Unknown link.");
}

export const createPathAction = defineAction(createPathSchema, async (input) => {
  const viewer = await actionViewer();
  const access = await requireClassroomAbility(viewer, input.classroomId, "teach");
  const path = await db.learningPath.create({
    data: { institutionId: access.classroom.institutionId, classroomId: input.classroomId, createdById: viewer.user.id, title: input.title, description: input.description },
  });
  redirect(`/paths/${path.id}`);
});

export const updatePathAction = defineAction(updatePathSchema, async ({ id, title, description }) => {
  const viewer = await actionViewer();
  await managePath(viewer, id);
  await db.learningPath.update({ where: { id }, data: { title, description: description ?? null } });
  return ok(null, "Path updated.");
});

export const publishPathAction = defineAction(publishPathSchema, async ({ id, published }) => {
  const viewer = await actionViewer();
  const { path, access } = await managePath(viewer, id);
  if (published && (await db.learningPathStep.count({ where: { pathId: id } })) === 0) throw new AppError("Add at least one step before publishing.");
  await db.learningPath.update({ where: { id }, data: { published } });
  if (published && !path.published) {
    await notify({
      userIds: await classroomStudentIds(access.classroom.id),
      institutionId: access.classroom.institutionId,
      category: "ASSIGNMENT",
      title: `New learning path in ${access.classroom.name}`,
      body: path.title,
      link: `/paths/${id}`,
    });
  }
  return ok(null, published ? "Published to students." : "Unpublished. Students can no longer see this path.");
});

export const deletePathAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionViewer();
  await managePath(viewer, id);
  await db.learningPath.delete({ where: { id } });
  redirect("/paths");
});

export const saveStepAction = defineAction(stepSchema, async (input) => {
  const viewer = await actionViewer();
  const { path, access } = await managePath(viewer, input.pathId);
  const steps = await db.learningPathStep.findMany({ where: { pathId: path.id }, select: { id: true, prerequisiteIds: true } });
  const ids = new Set(steps.map((s) => s.id));
  const prereqs = Array.from(new Set(input.prerequisiteIds)).filter((p) => p !== input.stepId);
  if (prereqs.some((p) => !ids.has(p))) throw new AppError("A prerequisite no longer exists. Refresh and try again.");
  if (input.stepId) {
    // Reject cycles: none of the chosen prerequisites may (transitively) depend on this step.
    const graph = new Map(steps.map((s) => [s.id, s.prerequisiteIds]));
    const stack = [...prereqs];
    const seen = new Set<string>();
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === input.stepId) throw new AppError("That would create a loop of prerequisites.");
      if (seen.has(cur)) continue;
      seen.add(cur);
      stack.push(...(graph.get(cur) ?? []));
    }
  }
  const link = await resolveLink(access.classroom.id, access.classroom.institutionId, input.link);
  const data = {
    title: input.title,
    objective: input.objective ?? null,
    kind: input.kind,
    masteryThreshold: input.masteryThreshold,
    prerequisiteIds: prereqs,
    ...(input.kind === "milestone" ? { classworkId: null, resourceId: null } : link),
  };
  if (input.stepId) {
    if (!ids.has(input.stepId)) throw notFound();
    await db.learningPathStep.update({ where: { id: input.stepId }, data });
    return ok(null, "Step updated.");
  }
  await db.learningPathStep.create({ data: { pathId: path.id, position: steps.length, ...data } });
  return ok(null, "Step added.");
});

export const deleteStepAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionViewer();
  const step = await db.learningPathStep.findUnique({ where: { id } });
  if (!step) throw notFound();
  await managePath(viewer, step.pathId);
  const dependents = await db.learningPathStep.findMany({ where: { pathId: step.pathId, prerequisiteIds: { has: id } } });
  await db.$transaction([
    ...dependents.map((d) => db.learningPathStep.update({ where: { id: d.id }, data: { prerequisiteIds: d.prerequisiteIds.filter((p) => p !== id) } })),
    db.learningPathStep.delete({ where: { id } }),
  ]);
  return ok(null, "Step removed.");
});

export const reorderStepsAction = defineAction(reorderStepsSchema, async ({ pathId, stepIds }) => {
  const viewer = await actionViewer();
  await managePath(viewer, pathId);
  const steps = await db.learningPathStep.findMany({ where: { pathId }, select: { id: true } });
  if (steps.length !== stepIds.length || steps.some((s) => !stepIds.includes(s.id))) throw new AppError("The step list is out of date. Refresh and try again.");
  await db.$transaction(stepIds.map((id, i) => db.learningPathStep.update({ where: { id }, data: { position: i } })));
  return ok(null);
});

/** Students mark resource or reading steps as done (classwork steps complete through submissions). */
export const markStepAction = defineAction(markStepSchema, async ({ stepId, done }) => {
  const viewer = await actionViewer();
  const step = await db.learningPathStep.findUnique({ where: { id: stepId }, include: { path: true } });
  if (!step || !step.path.classroomId || !step.path.published) throw notFound();
  const access = await requireClassroomAbility(viewer, step.path.classroomId, "view");
  if (!access.isStudent) throw forbidden("Only students track their own progress.");
  if (step.classworkId) throw new AppError("This step completes when you turn in the linked classwork.");
  if (step.kind === "milestone") throw new AppError("Milestones complete automatically.");
  if (done) {
    await db.learningProgress.upsert({
      where: { stepId_userId: { stepId, userId: viewer.user.id } },
      create: { stepId, userId: viewer.user.id, status: "completed" },
      update: { status: "completed" },
    });
    await db.activityEvent.create({ data: { userId: viewer.user.id, institutionId: access.classroom.institutionId, classroomId: access.classroom.id, type: "path_step" } });
  } else {
    await db.learningProgress.deleteMany({ where: { stepId, userId: viewer.user.id } });
  }
  return ok(null, done ? "Marked as done." : "Marked as not done.");
});
