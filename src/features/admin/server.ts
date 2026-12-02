import "server-only";
import type { InstitutionRole } from "@prisma/client";
import { db } from "@/server/db";
import { AppError, forbidden } from "@/server/errors";
import { sendAccountSetupEmail } from "@/server/auth/tokens";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications";
import type { Viewer } from "@/server/authz/viewer";

export const PRIVILEGED_ROLES: InstitutionRole[] = ["INSTITUTION_ADMIN", "REGISTRAR"];

/** Registrars manage people but cannot grant administrative roles. */
export function assertCanGrant(viewer: Viewer, roles: InstitutionRole[]) {
  if (roles.some((r) => PRIVILEGED_ROLES.includes(r)) && !viewer.hasRole("INSTITUTION_ADMIN") && !viewer.isSystemAdmin) {
    throw forbidden("Only institution administrators can grant administrator or registrar roles.");
  }
}

export type PersonInput = { name: string; email: string; roles: InstitutionRole[]; departmentId?: string; externalId?: string; title?: string };

/**
 * Add a person to the institution. New users are created without a password
 * and receive a set-password email; existing users simply gain memberships.
 */
export async function addPerson(viewer: Viewer & { institution: { id: string; name: string } }, input: PersonInput) {
  const institutionId = viewer.institution.id;
  assertCanGrant(viewer, input.roles);
  if (input.departmentId && !(await db.department.findFirst({ where: { id: input.departmentId, institutionId } }))) throw new AppError("That department doesn't exist.");
  if (input.externalId) {
    const clash = await db.institutionMembership.findFirst({ where: { institutionId, externalId: input.externalId }, include: { user: { select: { email: true } } } });
    if (clash && clash.user.email !== input.email) throw new AppError(`ID ${input.externalId} is already used by ${clash.user.email}.`);
  }
  let user = await db.user.findUnique({ where: { email: input.email } });
  let created = false;
  if (user?.deletedAt) throw new AppError("That email belongs to a deleted account.");
  if (!user) {
    user = await db.user.create({ data: { name: input.name, email: input.email, preferences: { create: {} }, profile: { create: {} } } });
    created = true;
  }
  const existing = await db.institutionMembership.findMany({ where: { userId: user.id, institutionId } });
  let added = 0;
  for (const [i, role] of input.roles.entries()) {
    const m = existing.find((e) => e.role === role);
    if (m) {
      if (m.status !== "ACTIVE") await db.institutionMembership.update({ where: { id: m.id }, data: { status: "ACTIVE" } });
      continue;
    }
    const hasExternal = existing.some((e) => e.externalId) || i > 0;
    await db.institutionMembership.create({
      data: { userId: user.id, institutionId, role, departmentId: input.departmentId, title: input.title, externalId: hasExternal ? null : input.externalId },
    });
    added++;
  }
  if (created || !user.passwordHash) {
    await sendAccountSetupEmail(user, viewer.institution.name);
  } else if (added) {
    await notify({ userIds: [user.id], institutionId, category: "ADMIN", title: `You were added to ${viewer.institution.name}`, link: "/dashboard" });
  }
  await audit({ actorId: viewer.user.id, institutionId, action: "people.add", entityType: "User", entityId: user.id, metadata: { roles: input.roles, created } });
  return { user, created, added };
}

/** Prevent an institution from ending up without an active administrator. */
export async function assertAdminRemains(institutionId: string, excludingUserId: string) {
  const others = await db.institutionMembership.count({ where: { institutionId, role: "INSTITUTION_ADMIN", status: "ACTIVE", userId: { not: excludingUserId } } });
  if (!others) throw new AppError("The institution needs at least one active administrator.");
}

/** Minimal RFC-4180-ish CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field.trim());
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field.trim());
  if (row.some((f) => f !== "")) rows.push(row);
  return rows;
}

export function toCsv(rows: (string | number | null | undefined)[][]) {
  return rows
    .map((r) =>
      r
        .map((v) => {
          const s = v === null || v === undefined ? "" : String(v);
          // Guard against spreadsheet formula injection.
          const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
          return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
        })
        .join(","),
    )
    .join("\r\n");
}
