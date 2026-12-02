import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { InstitutionRole } from "@prisma/client";
import { db } from "../db";
import { getSession } from "../auth/session";
import { AppError, forbidden, unauthenticated } from "../errors";
import { resolvePermissions, type Permission } from "./permissions";
import { readPolicy, type InstitutionPolicy } from "@/config/policies";

export type Viewer = NonNullable<Awaited<ReturnType<typeof loadViewer>>>;

/** Primary role used to choose the dashboard when a user holds several roles. */
const ROLE_PRIORITY: InstitutionRole[] = ["INSTITUTION_ADMIN", "REGISTRAR", "TEACHER", "TEACHING_ASSISTANT", "PARENT", "STUDENT"];

const loadViewer = cache(async () => {
  const session = await getSession();
  if (!session || session.twoFactorPending) return null;
  const memberships = await db.institutionMembership.findMany({
    where: { userId: session.userId, status: "ACTIVE", institution: { deletedAt: null, status: "active" } },
    include: { institution: { select: { id: true, name: true, slug: true, settings: true, status: true, isDemo: true, timezone: true } } },
    orderBy: { createdAt: "asc" },
  });
  const institutions = Array.from(new Map(memberships.map((m) => [m.institutionId, m.institution])).values());
  const active = institutions.find((i) => i.id === session.activeInstitution) ?? institutions[0] ?? null;
  const roles = active ? memberships.filter((m) => m.institutionId === active.id).map((m) => m.role) : [];
  const overrides = active
    ? await db.rolePermissionOverride.findMany({ where: { institutionId: active.id }, select: { role: true, permission: true, allowed: true } })
    : [];
  const permissions = resolvePermissions(roles, overrides);
  const primaryRole = ROLE_PRIORITY.find((r) => roles.includes(r)) ?? null;
  return {
    sessionId: session.id,
    user: session.user,
    isSystemAdmin: session.user.platformRole === "SYSTEM_ADMIN",
    institutions,
    institution: active,
    policy: readPolicy(active?.settings) as InstitutionPolicy,
    roles,
    primaryRole,
    permissions,
    can: (p: Permission) => permissions.has(p),
    hasRole: (...r: InstitutionRole[]) => r.some((x) => roles.includes(x)),
  };
});

export const getViewer = loadViewer;

/** For pages: redirect to sign-in when there is no authenticated viewer. */
export async function requireViewer() {
  const viewer = await loadViewer();
  if (!viewer) redirect("/login");
  return viewer;
}

/** For pages that need an active institution. */
export async function requireInstitutionViewer() {
  const viewer = await requireViewer();
  if (!viewer.institution) redirect(viewer.isSystemAdmin ? "/system" : "/onboarding");
  return viewer as Viewer & { institution: NonNullable<Viewer["institution"]> };
}

/** For server actions: throw instead of redirecting. */
export async function actionViewer() {
  const viewer = await loadViewer();
  if (!viewer) throw unauthenticated();
  return viewer;
}

export async function actionInstitutionViewer() {
  const viewer = await actionViewer();
  if (!viewer.institution) throw new AppError("Join or select an institution first.", "FORBIDDEN");
  return viewer as Viewer & { institution: NonNullable<Viewer["institution"]> };
}

export function assertPermission(viewer: Viewer, permission: Permission) {
  if (!viewer.can(permission) && !viewer.isSystemAdmin) throw forbidden();
}

export async function requirePermissionPage(permission: Permission) {
  const viewer = await requireInstitutionViewer();
  if (!viewer.can(permission) && !viewer.isSystemAdmin) redirect("/dashboard?denied=1");
  return viewer;
}
