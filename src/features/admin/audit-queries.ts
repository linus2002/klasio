import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";

export const AUDIT_PAGE = 50;

export type AuditFilters = { q?: string; action?: string; entity?: string; from?: string; to?: string; page?: string };

export async function queryAudit(base: Prisma.AuditLogWhereInput, f: AuditFilters) {
  const from = f.from ? new Date(`${f.from}T00:00:00`) : null;
  const to = f.to ? new Date(`${f.to}T23:59:59.999`) : null;
  const where: Prisma.AuditLogWhereInput = {
    ...base,
    ...(f.action ? { action: { contains: f.action.trim(), mode: "insensitive" } } : {}),
    ...(f.entity ? { entityType: { contains: f.entity.trim(), mode: "insensitive" } } : {}),
    ...(f.q ? { actor: { OR: [{ name: { contains: f.q.trim(), mode: "insensitive" } }, { email: { contains: f.q.trim(), mode: "insensitive" } }] } } : {}),
    ...(from && !Number.isNaN(from.getTime()) ? { createdAt: { gte: from, ...(to && !Number.isNaN(to.getTime()) ? { lte: to } : {}) } } : to && !Number.isNaN(to.getTime()) ? { createdAt: { lte: to } } : {}),
  };
  const page = Math.max(1, Number(f.page) || 1);
  const [total, rows] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * AUDIT_PAGE,
      take: AUDIT_PAGE,
      include: { actor: { select: { name: true, email: true } }, institution: { select: { name: true } } },
    }),
  ]);
  return { rows, page, pages: Math.max(1, Math.ceil(total / AUDIT_PAGE)), total };
}

export function auditHref(path: string, f: AuditFilters) {
  return (page: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v && k !== "page") p.set(k, v);
    p.set("page", String(page));
    return `${path}?${p}`;
  };
}
