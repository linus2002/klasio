"use server";

import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionInstitutionViewer } from "@/server/authz/viewer";
import { randomToken } from "@/server/crypto";
import { enforceRateLimit } from "@/server/rate-limit";
import { idSchema, itemSchema, visibilitySchema } from "./schemas";

async function ownItem(viewerId: string, id: string) {
  const item = await db.portfolioItem.findUnique({ where: { id } });
  if (!item) throw notFound("Portfolio item not found.");
  if (item.studentId !== viewerId) throw forbidden("Only the student can change their portfolio.");
  return item;
}

export const saveItemAction = defineAction(itemSchema, async (input) => {
  const viewer = await actionInstitutionViewer();
  if (!viewer.hasRole("STUDENT")) throw forbidden("Portfolios belong to students.");
  await enforceRateLimit(`portfolio:${viewer.user.id}`, 60, 600);
  if (input.submissionId) {
    const sub = await db.submission.findFirst({ where: { id: input.submissionId, studentId: viewer.user.id, returnedAt: { not: null } } });
    if (!sub) throw new AppError("Choose one of your returned assignments.");
  }
  if (input.fileId) {
    const file = await db.storedFile.findFirst({ where: { id: input.fileId, ownerId: viewer.user.id, deletedAt: null } });
    if (!file) throw new AppError("The uploaded file could not be found. Please upload it again.");
  }
  const data = {
    kind: input.kind,
    title: input.title,
    description: input.description ?? null,
    reflection: input.reflection ?? null,
    skills: input.skills,
    submissionId: input.kind === "submission" ? (input.submissionId ?? null) : null,
    fileId: input.fileId ?? null,
    url: input.url ?? null,
    visibility: input.visibility,
    occurredAt: input.occurredAt ?? new Date(),
  };
  if (input.id) {
    const item = await ownItem(viewer.user.id, input.id);
    await db.portfolioItem.update({
      where: { id: item.id },
      data: { ...data, shareToken: input.visibility === "LINK" ? (item.shareToken ?? randomToken(18)) : null },
    });
    return ok(null, "Portfolio item updated.");
  }
  await db.portfolioItem.create({
    data: { ...data, institutionId: viewer.institution.id, studentId: viewer.user.id, shareToken: input.visibility === "LINK" ? randomToken(18) : null },
  });
  return ok(null, "Added to your portfolio.");
});

export const setVisibilityAction = defineAction(visibilitySchema, async ({ id, visibility }) => {
  const viewer = await actionInstitutionViewer();
  const item = await ownItem(viewer.user.id, id);
  const shareToken = visibility === "LINK" ? (item.shareToken ?? randomToken(18)) : null;
  await db.portfolioItem.update({ where: { id }, data: { visibility, shareToken } });
  return ok(shareToken, visibility === "LINK" ? "Share link created." : "Sharing updated. Any previous share link no longer works.");
});

/** Issue a fresh link, invalidating the old one. */
export const regenerateLinkAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionInstitutionViewer();
  const item = await ownItem(viewer.user.id, id);
  if (item.visibility !== "LINK") throw new AppError("Turn on link sharing first.");
  const shareToken = randomToken(18);
  await db.portfolioItem.update({ where: { id }, data: { shareToken } });
  return ok(shareToken, "New link created. The old link no longer works.");
});

export const deleteItemAction = defineAction(idSchema, async ({ id }) => {
  const viewer = await actionInstitutionViewer();
  await ownItem(viewer.user.id, id);
  await db.portfolioItem.delete({ where: { id } });
  return ok(null, "Removed from your portfolio.");
});
