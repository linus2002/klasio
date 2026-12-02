"use server";

import { redirect } from "next/navigation";
import type { ResourceScope } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionInstitutionViewer, assertPermission, type Viewer } from "@/server/authz/viewer";
import { notify } from "@/server/notifications";
import { audit } from "@/server/audit";
import { enforceRateLimit } from "@/server/rate-limit";
import {
  createFolderSchema,
  createResourceSchema,
  idSchema,
  moveFolderSchema,
  moveResourceSchema,
  newVersionSchema,
  publishResourceSchema,
  renameFolderSchema,
  reviewSchema,
  updateResourceSchema,
  versionIdSchema,
} from "./schemas";
import { buildSearchText, canManageResource, canViewResource, detectType, linkType, refreshSearchText, validateScopeTarget } from "./server";

async function ownedFile(viewerId: string, fileId: string) {
  const file = await db.storedFile.findFirst({ where: { id: fileId, ownerId: viewerId, deletedAt: null } });
  if (!file) throw new AppError("The uploaded file could not be found. Please upload it again.");
  return file;
}

async function loadResource(id: string) {
  const r = await db.resource.findUnique({ where: { id } });
  if (!r || r.deletedAt) throw notFound("Resource not found.");
  return r;
}

async function approvalFor(viewer: Viewer, scope: ResourceScope) {
  if (scope !== "DEPARTMENT" && scope !== "INSTITUTION") return "APPROVED" as const;
  if (!viewer.policy.resourceApprovalRequired || viewer.can("resources.approve")) return "APPROVED" as const;
  return "PENDING" as const;
}

async function notifyApprovers(viewer: Viewer, resourceId: string, title: string) {
  const admins = await db.institutionMembership.findMany({
    where: { institutionId: viewer.institution!.id, role: "INSTITUTION_ADMIN", status: "ACTIVE" },
    select: { userId: true },
  });
  await notify({
    userIds: admins.map((a) => a.userId),
    excludeUserId: viewer.user.id,
    institutionId: viewer.institution!.id,
    category: "ADMIN",
    title: "A resource is waiting for approval",
    body: `${viewer.user.name} submitted "${title}" to a shared library.`,
    link: `/resources/${resourceId}`,
    groupKey: "resources:pending",
  });
}

async function checkFolder(viewer: Viewer, folderId: string | undefined, scope: ResourceScope) {
  if (!folderId) return null;
  const folder = await db.resourceFolder.findFirst({ where: { id: folderId, institutionId: viewer.institution!.id } });
  if (!folder) throw new AppError("That folder no longer exists.");
  if (folder.scope !== scope) throw new AppError("Folders only hold resources from the same library.");
  if (folder.scope === "PERSONAL" && folder.ownerId !== viewer.user.id) throw forbidden();
  return folder.id;
}

export const createResourceAction = defineAction(createResourceSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  await enforceRateLimit(`resource:${viewer.user.id}`, 60, 600);
  if (!viewer.hasRole("TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN", "REGISTRAR", "STUDENT")) throw forbidden();
  // Students may only keep personal resources.
  const scope = viewer.hasRole("TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN", "REGISTRAR") ? input.scope : "PERSONAL";
  const target = await validateScopeTarget(viewer, scope, input.classroomId, input.departmentId);
  if ("error" in target) throw new AppError(target.error!);
  const folderId = await checkFolder(viewer, input.folderId, scope);
  const file = input.fileId ? await ownedFile(viewer.user.id, input.fileId) : null;
  const type = input.type ?? (file ? detectType(file.mimeType, file.originalName) : linkType(input.url!));
  const approvalStatus = await approvalFor(viewer, scope);
  const resource = await db.resource.create({
    data: {
      institutionId: viewer.institution.id,
      ownerId: viewer.user.id,
      folderId,
      scope,
      classroomId: target.classroomId,
      departmentId: target.departmentId,
      type,
      title: input.title,
      description: input.description,
      url: input.url ?? null,
      tags: input.tags,
      category: input.category,
      allowDownload: input.allowDownload,
      approvalStatus,
      searchText: buildSearchText([input.title, input.description, input.tags.join(" "), input.category, file?.originalName, file?.extractedText]),
      versions: { create: { version: 1, fileId: file?.id ?? null, url: input.url ?? null, note: "Initial version", createdById: viewer.user.id } },
    },
  });
  if (approvalStatus === "PENDING") await notifyApprovers(viewer, resource.id, resource.title);
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "resource.create", entityType: "Resource", entityId: resource.id, metadata: { scope } });
  redirect(`/resources/${resource.id}${approvalStatus === "PENDING" ? "?submitted=1" : ""}`);
});

export const updateResourceAction = defineAction(updateResourceSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  const r = await loadResource(input.id);
  if (!(await canManageResource(viewer, r))) throw forbidden();
  await db.resource.update({
    where: { id: r.id },
    data: {
      title: input.title,
      description: input.description ?? null,
      type: input.type,
      tags: input.tags,
      category: input.category ?? null,
      allowDownload: input.allowDownload,
    },
  });
  await refreshSearchText(r.id);
  return ok(null, "Resource updated.");
});

export const publishResourceAction = defineAction(publishResourceSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  const r = await loadResource(input.id);
  if (r.ownerId !== viewer.user.id && !(await canManageResource(viewer, r))) throw forbidden();
  if (viewer.hasRole("STUDENT") && !viewer.hasRole("TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN", "REGISTRAR") && input.scope !== "PERSONAL") {
    throw forbidden("Students keep resources in their personal library.");
  }
  const target = await validateScopeTarget(viewer, input.scope, input.classroomId, input.departmentId);
  if ("error" in target) throw new AppError(target.error!);
  const approvalStatus = await approvalFor(viewer, input.scope);
  await db.resource.update({
    where: { id: r.id },
    data: {
      scope: input.scope,
      classroomId: target.classroomId,
      departmentId: target.departmentId,
      approvalStatus,
      reviewNote: null,
      reviewedById: null,
      // Folders belong to one library; moving libraries removes the folder.
      folderId: input.scope === r.scope ? r.folderId : null,
    },
  });
  if (approvalStatus === "PENDING") await notifyApprovers(viewer, r.id, r.title);
  await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "resource.publish", entityType: "Resource", entityId: r.id, metadata: { scope: input.scope, approvalStatus } });
  if (input.scope === "CLASSROOM" && target.classroomId) {
    const classroom = await db.classroom.findUniqueOrThrow({ where: { id: target.classroomId }, select: { name: true } });
    const students = await db.classroomMember.findMany({ where: { classroomId: target.classroomId, status: "ACTIVE", role: "STUDENT" }, select: { userId: true } });
    await notify({
      userIds: students.map((s) => s.userId),
      institutionId: viewer.institution.id,
      category: "ANNOUNCEMENT",
      title: `New resource in ${classroom.name}`,
      body: r.title,
      link: `/resources/${r.id}`,
      groupKey: `resources:class:${target.classroomId}`,
    });
  }
  return ok(null, approvalStatus === "PENDING" ? "Submitted for approval. You'll be notified when it's reviewed." : "Sharing updated.");
});

export const reviewResourceAction = defineAction(reviewSchema, async ({ id, decision, note }) => {
  const viewer = await actionInstitutionViewer();
  assertPermission(viewer, "resources.approve");
  const r = await loadResource(id);
  if (r.institutionId !== viewer.institution.id) throw notFound();
  if (r.scope !== "DEPARTMENT" && r.scope !== "INSTITUTION") throw new AppError("Only shared library resources need approval.");
  if (decision === "REJECTED" && !note) throw new AppError("Add a note so the author knows what to change.", "BAD_REQUEST", { note: ["Required when rejecting."] });
  await db.resource.update({ where: { id }, data: { approvalStatus: decision, reviewedById: viewer.user.id, reviewNote: note ?? null } });
  await notify({
    userIds: [r.ownerId],
    institutionId: r.institutionId,
    category: "ADMIN",
    title: decision === "APPROVED" ? `"${r.title}" was approved` : `"${r.title}" needs changes`,
    body: note ?? (decision === "APPROVED" ? "It's now visible in the shared library." : undefined),
    link: `/resources/${r.id}`,
  });
  await audit({ actorId: viewer.user.id, institutionId: r.institutionId, action: `resource.${decision.toLowerCase()}`, entityType: "Resource", entityId: id });
  return ok(null, decision === "APPROVED" ? "Approved and published." : "Returned to the author with your note.");
});

export const deleteResourceAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionInstitutionViewer();
  const r = await loadResource(id);
  if (!(await canManageResource(viewer, r))) throw forbidden();
  await db.resource.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit({ actorId: viewer.user.id, institutionId: r.institutionId, action: "resource.delete", entityType: "Resource", entityId: id });
  redirect("/resources");
});

export const toggleFavoriteAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionInstitutionViewer();
  const r = await loadResource(id);
  if (!(await canViewResource(viewer, r))) throw notFound();
  const existing = await db.resourceFavorite.findUnique({ where: { userId_resourceId: { userId: viewer.user.id, resourceId: id } } });
  if (existing) await db.resourceFavorite.delete({ where: { id: existing.id } });
  else await db.resourceFavorite.create({ data: { userId: viewer.user.id, resourceId: id } });
  return ok(!existing, existing ? "Removed from favorites." : "Added to favorites.");
});

export const addVersionAction = defineAction(newVersionSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  const r = await loadResource(input.resourceId);
  if (!(await canManageResource(viewer, r))) throw forbidden();
  const file = input.fileId ? await ownedFile(viewer.user.id, input.fileId) : null;
  const last = await db.resourceVersion.findFirst({ where: { resourceId: r.id }, orderBy: { version: "desc" } });
  await db.$transaction([
    db.resourceVersion.create({
      data: { resourceId: r.id, version: (last?.version ?? 0) + 1, fileId: file?.id ?? null, url: input.url ?? null, note: input.note, createdById: viewer.user.id },
    }),
    db.resource.update({
      where: { id: r.id },
      data: {
        url: input.url ?? null,
        // Changing the content of an approved shared resource sends it back for review when approval is required.
        approvalStatus: (await approvalFor(viewer, r.scope)) === "PENDING" ? "PENDING" : r.approvalStatus,
      },
    }),
  ]);
  await refreshSearchText(r.id);
  return ok(null, "New version saved.");
});

/** Restoring creates a new version that copies the older one, so history is never lost. */
export const restoreVersionAction = defineAction(versionIdSchema, async ({ versionId }) => {
  const viewer = await actionInstitutionViewer();
  const v = await db.resourceVersion.findUnique({ where: { id: versionId }, include: { resource: true } });
  if (!v || v.resource.deletedAt) throw notFound();
  if (!(await canManageResource(viewer, v.resource))) throw forbidden();
  const last = await db.resourceVersion.findFirst({ where: { resourceId: v.resourceId }, orderBy: { version: "desc" } });
  if (last?.id === v.id) throw new AppError("This is already the current version.");
  await db.$transaction([
    db.resourceVersion.create({
      data: { resourceId: v.resourceId, version: (last?.version ?? 0) + 1, fileId: v.fileId, url: v.url, note: `Restored version ${v.version}`, createdById: viewer.user.id },
    }),
    db.resource.update({ where: { id: v.resourceId }, data: { url: v.url } }),
  ]);
  await refreshSearchText(v.resourceId);
  return ok(null, `Version ${v.version} restored as the current version.`);
});

export const moveResourceAction = defineAction(moveResourceSchema, async ({ id, folderId }) => {
  const viewer = await actionInstitutionViewer();
  const r = await loadResource(id);
  if (!(await canManageResource(viewer, r))) throw forbidden();
  const fid = await checkFolder(viewer, folderId, r.scope);
  await db.resource.update({ where: { id }, data: { folderId: fid } });
  return ok(null, fid ? "Moved to folder." : "Moved out of the folder.");
});

// ── Folders / collections ────────────────────────────────────────────────────

export const createFolderAction = defineAction(createFolderSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  if (input.scope !== "PERSONAL") assertPermission(viewer, "resources.publish");
  if (input.scope === "DEPARTMENT" && input.departmentId && !(await db.department.findFirst({ where: { id: input.departmentId, institutionId: viewer.institution.id } }))) {
    throw new AppError("That department doesn't exist.");
  }
  if (input.parentId) {
    const parent = await db.resourceFolder.findFirst({ where: { id: input.parentId, institutionId: viewer.institution.id } });
    if (!parent || parent.scope !== input.scope) throw new AppError("Parent folder not found in this library.");
    if (parent.scope === "PERSONAL" && parent.ownerId !== viewer.user.id) throw forbidden();
  }
  const folder = await db.resourceFolder.create({
    data: {
      institutionId: viewer.institution.id,
      ownerId: viewer.user.id,
      scope: input.scope,
      departmentId: input.scope === "DEPARTMENT" ? (input.departmentId ?? null) : null,
      parentId: input.parentId ?? null,
      name: input.name,
    },
  });
  return ok(folder.id, "Folder created.");
});

async function manageFolder(viewer: Viewer, id: string) {
  const folder = await db.resourceFolder.findFirst({ where: { id, institutionId: viewer.institution!.id } });
  if (!folder) throw notFound("Folder not found.");
  const allowed = folder.ownerId === viewer.user.id || (folder.scope !== "PERSONAL" && viewer.can("resources.approve"));
  if (!allowed) throw forbidden();
  return folder;
}

export const renameFolderAction = defineAction(renameFolderSchema, async ({ id, name }) => {
  const viewer = await actionInstitutionViewer();
  await manageFolder(viewer, id);
  await db.resourceFolder.update({ where: { id }, data: { name } });
  return ok(null, "Folder renamed.");
});

export const moveFolderAction = defineAction(moveFolderSchema, async ({ id, parentId }) => {
  const viewer = await actionInstitutionViewer();
  const folder = await manageFolder(viewer, id);
  if (parentId) {
    if (parentId === id) throw new AppError("A folder can't contain itself.");
    const parent = await db.resourceFolder.findFirst({ where: { id: parentId, institutionId: viewer.institution.id } });
    if (!parent || parent.scope !== folder.scope) throw new AppError("Choose a folder in the same library.");
    // Prevent cycles: walk up from the new parent.
    let cursor: string | null = parent.parentId;
    while (cursor) {
      if (cursor === id) throw new AppError("A folder can't be moved inside one of its own subfolders.");
      cursor = (await db.resourceFolder.findUnique({ where: { id: cursor }, select: { parentId: true } }))?.parentId ?? null;
    }
  }
  await db.resourceFolder.update({ where: { id }, data: { parentId: parentId ?? null } });
  return ok(null, "Folder moved.");
});

export const deleteFolderAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionInstitutionViewer();
  const folder = await manageFolder(viewer, id);
  // Resources inside are kept (folderId set to null by the relation); subfolders are removed.
  await db.resourceFolder.delete({ where: { id: folder.id } });
  return ok(null, "Folder deleted. Its resources are still in the library.");
});
