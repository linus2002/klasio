import "server-only";
import type { AlertStatus, Prisma } from "@prisma/client";
import { db } from "@/server/db";

export type AlertFilters = { status?: AlertStatus | "ACTIVE" | "ALL"; signal?: string; classroomId?: string; studentIds?: string[] };

export async function listAlerts(institutionId: string, f: AlertFilters = {}, take = 100) {
  const where: Prisma.InterventionAlertWhereInput = {
    institutionId,
    ...(f.status === "ALL" ? {} : f.status && f.status !== "ACTIVE" ? { status: f.status } : { status: { in: ["OPEN", "ACKNOWLEDGED"] } }),
    ...(f.signal ? { signal: f.signal } : {}),
    ...(f.classroomId ? { classroomId: f.classroomId } : {}),
    ...(f.studentIds ? { studentId: { in: f.studentIds } } : {}),
  };
  const rows = await db.interventionAlert.findMany({
    where,
    orderBy: [{ status: "asc" }, { severity: "asc" }, { updatedAt: "desc" }],
    take,
    include: { student: { select: { id: true, name: true } }, classroom: { select: { id: true, name: true } } },
  });
  return rows.map((a) => ({
    id: a.id,
    signal: a.signal,
    severity: a.severity,
    status: a.status,
    details: a.details as Record<string, unknown>,
    note: a.note,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    student: a.student,
    classroom: a.classroom,
  }));
}

export type AlertRow = Awaited<ReturnType<typeof listAlerts>>[number];
