import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { forbidden, notFound } from "@/server/errors";
import type { Viewer } from "@/server/authz/viewer";

type InstViewer = Viewer & { institution: NonNullable<Viewer["institution"]> };

export function canUseBanks(viewer: Viewer) {
  return viewer.isSystemAdmin || viewer.hasRole("TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN");
}

/** Departments the viewer belongs to in the active institution (via staff memberships). */
async function viewerDepartments(viewer: InstViewer) {
  const rows = await db.institutionMembership.findMany({
    where: { userId: viewer.user.id, institutionId: viewer.institution.id, status: "ACTIVE", departmentId: { not: null } },
    select: { departmentId: true },
  });
  return rows.map((r) => r.departmentId!);
}

/**
 * Banks the viewer may read:
 *   own banks · INSTITUTION banks · DEPARTMENT banks whose department
 *   (subject's department, else owner's department) matches one of the viewer's,
 *   or that have no department at all. Institution admins see every bank.
 */
export async function visibleBankWhere(viewer: InstViewer): Promise<Prisma.QuestionBankWhereInput> {
  const base = { institutionId: viewer.institution.id };
  if (viewer.hasRole("INSTITUTION_ADMIN") || viewer.isSystemAdmin) return base;
  const depts = await viewerDepartments(viewer);
  const ownersInDepts = depts.length
    ? (await db.institutionMembership.findMany({ where: { institutionId: viewer.institution.id, departmentId: { in: depts } }, select: { userId: true } })).map((r) => r.userId)
    : [];
  const ownersWithDept = (
    await db.institutionMembership.findMany({ where: { institutionId: viewer.institution.id, departmentId: { not: null } }, select: { userId: true } })
  ).map((r) => r.userId);
  return {
    ...base,
    OR: [
      { ownerId: viewer.user.id },
      { visibility: "INSTITUTION" },
      {
        visibility: "DEPARTMENT",
        OR: [
          { subject: { departmentId: { in: depts } } },
          { subjectId: null, ownerId: { in: ownersInDepts } },
          { subject: { departmentId: null }, ownerId: { in: ownersInDepts } },
          { subjectId: null, ownerId: { notIn: ownersWithDept } },
        ],
      },
    ],
  };
}

export async function getReadableBank(viewer: InstViewer, bankId: string) {
  const bank = await db.questionBank.findFirst({ where: { AND: [{ id: bankId }, await visibleBankWhere(viewer)] } });
  if (!bank) throw notFound("Question bank not found.");
  return bank;
}

/** Only the owner (or an institution admin) edits a bank. */
export async function getEditableBank(viewer: InstViewer, bankId: string) {
  const bank = await getReadableBank(viewer, bankId);
  if (bank.ownerId !== viewer.user.id && !viewer.hasRole("INSTITUTION_ADMIN") && !viewer.isSystemAdmin) throw forbidden("Only the bank's owner can change it.");
  return bank;
}
