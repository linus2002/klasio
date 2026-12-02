import "server-only";
import type { InstitutionRole, MembershipStatus, Prisma } from "@prisma/client";
import { db } from "@/server/db";

export const PAGE_SIZE = 40;

export async function listPeople(institutionId: string, f: { q?: string; role?: InstitutionRole; status?: MembershipStatus; page?: number }) {
  const where: Prisma.UserWhereInput = {
    deletedAt: null,
    memberships: { some: { institutionId, ...(f.role ? { role: f.role } : {}), ...(f.status ? { status: f.status } : {}) } },
    ...(f.q ? { OR: [{ name: { contains: f.q, mode: "insensitive" } }, { email: { contains: f.q, mode: "insensitive" } }] } : {}),
  };
  const page = Math.max(1, f.page ?? 1);
  const [total, users] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        lastLoginAt: true,
        memberships: {
          where: { institutionId },
          select: { role: true, status: true, externalId: true, title: true, departmentId: true, department: { select: { name: true } } },
        },
      },
    }),
  ]);
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    people: users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      invited: !u.passwordHash,
      lastLoginAt: u.lastLoginAt,
      roles: u.memberships.map((m) => m.role),
      status: u.memberships.some((m) => m.status === "ACTIVE") ? ("ACTIVE" as const) : ("SUSPENDED" as const),
      externalId: u.memberships.find((m) => m.externalId)?.externalId ?? null,
      title: u.memberships[0]?.title ?? null,
      departmentId: u.memberships[0]?.departmentId ?? null,
      department: u.memberships[0]?.department?.name ?? null,
    })),
  };
}

export type PersonRow = Awaited<ReturnType<typeof listPeople>>["people"][number];

/** Staff directory with teaching workload. */
export async function staffDirectory(institutionId: string) {
  const staff = await db.institutionMembership.findMany({
    where: { institutionId, status: "ACTIVE", role: { in: ["TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN", "REGISTRAR"] } },
    include: { user: { select: { id: true, name: true, email: true } }, department: { select: { name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  const ids = Array.from(new Set(staff.map((s) => s.userId)));
  const teaching = await db.classroomMember.findMany({
    where: { userId: { in: ids }, status: "ACTIVE", role: { not: "STUDENT" }, classroom: { institutionId, deletedAt: null, archivedAt: null } },
    select: { userId: true, classroomId: true },
  });
  const classIds = Array.from(new Set(teaching.map((t) => t.classroomId)));
  const studentCounts = await db.classroomMember.groupBy({ by: ["classroomId"], where: { classroomId: { in: classIds }, status: "ACTIVE", role: "STUDENT" }, _count: true });
  const byUser = new Map<string, { name: string; email: string; roles: InstitutionRole[]; department: string | null; title: string | null }>();
  for (const s of staff) {
    const e = byUser.get(s.userId) ?? { name: s.user.name, email: s.user.email, roles: [], department: s.department?.name ?? null, title: s.title };
    e.roles.push(s.role);
    byUser.set(s.userId, e);
  }
  return Array.from(byUser.entries()).map(([id, s]) => {
    const classes = teaching.filter((t) => t.userId === id).map((t) => t.classroomId);
    return { id, ...s, classes: classes.length, students: classes.reduce((sum, c) => sum + (studentCounts.find((x) => x.classroomId === c)?._count ?? 0), 0) };
  });
}

export async function guardianLinks(institutionId: string) {
  return db.guardianLink.findMany({
    where: { institutionId, status: "ACTIVE" },
    include: { guardian: { select: { id: true, name: true, email: true } }, student: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function studentOptions(institutionId: string) {
  const rows = await db.institutionMembership.findMany({
    where: { institutionId, role: "STUDENT", status: "ACTIVE" },
    select: { externalId: true, user: { select: { id: true, name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return rows.map((r) => ({ id: r.user.id, name: r.user.name, externalId: r.externalId }));
}
