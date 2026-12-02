import "server-only";
import type { InstitutionRole, Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { randomCode, randomToken } from "@/server/crypto";

export async function uniqueJoinCode(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = randomCode(7);
    if (!(await db.classroom.findUnique({ where: { joinCode: code }, select: { id: true } }))) return code;
  }
  throw new Error("Could not generate a unique class code");
}

export const newInviteToken = () => randomToken(18);

/** Ensure an institution membership exists (used when joining a class or accepting an invitation). */
export async function ensureMembership(userId: string, institutionId: string, role: InstitutionRole, tx: Prisma.TransactionClient = db) {
  const existing = await tx.institutionMembership.findUnique({ where: { userId_institutionId_role: { userId, institutionId, role } } });
  if (existing) {
    if (existing.status !== "ACTIVE") await tx.institutionMembership.update({ where: { id: existing.id }, data: { status: "ACTIVE" } });
    return existing;
  }
  return tx.institutionMembership.create({ data: { userId, institutionId, role } });
}

/** Add (or re-activate) a classroom member. */
export async function upsertClassMember(classroomId: string, userId: string, role: "STUDENT" | "CO_TEACHER" | "TEACHING_ASSISTANT" | "TEACHER", tx: Prisma.TransactionClient = db) {
  return tx.classroomMember.upsert({
    where: { classroomId_userId: { classroomId, userId } },
    create: { classroomId, userId, role },
    update: { role, status: "ACTIVE" },
  });
}

export async function classroomStaffIds(classroomId: string) {
  const rows = await db.classroomMember.findMany({
    where: { classroomId, status: "ACTIVE", role: { in: ["TEACHER", "CO_TEACHER", "TEACHING_ASSISTANT"] } },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

export async function classroomStudentIds(classroomId: string) {
  const rows = await db.classroomMember.findMany({ where: { classroomId, status: "ACTIVE", role: "STUDENT" }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

/** Guardians of the given students (active links only). */
export async function guardianIdsFor(studentIds: string[]) {
  if (!studentIds.length) return [];
  const rows = await db.guardianLink.findMany({ where: { studentId: { in: studentIds }, status: "ACTIVE" }, select: { guardianId: true } });
  return Array.from(new Set(rows.map((r) => r.guardianId)));
}
