import type { InstitutionRole } from "@prisma/client";

/**
 * Institution-level permissions. Classroom-level abilities (teach, grade,
 * moderate) are derived from ClassroomMember roles in ./classroom.ts and are
 * deliberately separate from administrative permissions.
 */
export const PERMISSIONS = {
  "institution.settings": "Edit institution profile and policies",
  "users.manage": "Register and manage teachers, students and parents",
  "roles.manage": "Adjust role permissions",
  "academics.manage": "Manage academic years, terms, departments, programs, subjects and sections",
  "enrollment.manage": "Approve, transfer and withdraw student enrollments",
  "records.view": "View student academic records across the institution",
  "reports.view": "Generate institutional reports",
  "classrooms.create": "Create classrooms",
  "classrooms.oversee": "View and manage any classroom in the institution",
  "analytics.view": "View institution-wide analytics",
  "automations.manage": "Create institution-wide automation rules",
  "audit.view": "Review audit logs",
  "resources.approve": "Approve shared learning resources",
  "resources.publish": "Publish resources to department and institution libraries",
  "announcements.publish": "Publish institution announcements",
  "interventions.view": "View early-intervention alerts across classrooms",
  "calendar.institution": "Create institution-wide calendar events",
  "messaging.staff": "Message any member of the institution",
  "questionbanks.share": "Share question banks with the institution",
  "ai.teacher": "Use the AI teacher assistant",
  "ai.student": "Use the AI learning assistant",
} as const;

export type Permission = keyof typeof PERMISSIONS;

const ALL = Object.keys(PERMISSIONS) as Permission[];

export const ROLE_PERMISSIONS: Record<InstitutionRole, Permission[]> = {
  INSTITUTION_ADMIN: ALL,
  REGISTRAR: [
    "users.manage",
    "academics.manage",
    "enrollment.manage",
    "records.view",
    "reports.view",
    "analytics.view",
    "announcements.publish",
    "calendar.institution",
    "messaging.staff",
  ],
  TEACHER: ["classrooms.create", "resources.publish", "messaging.staff", "questionbanks.share", "ai.teacher"],
  TEACHING_ASSISTANT: ["messaging.staff", "ai.teacher"],
  STUDENT: ["ai.student"],
  PARENT: [],
};

export const ROLE_LABELS: Record<InstitutionRole, string> = {
  INSTITUTION_ADMIN: "Institution admin",
  REGISTRAR: "Registrar",
  TEACHER: "Teacher",
  TEACHING_ASSISTANT: "Teaching assistant",
  STUDENT: "Student",
  PARENT: "Parent or guardian",
};

/** Resolve the effective permission set for a set of roles plus per-institution overrides. */
export function resolvePermissions(
  roles: InstitutionRole[],
  overrides: { role: InstitutionRole; permission: string; allowed: boolean }[] = [],
): Set<Permission> {
  const result = new Set<Permission>();
  for (const role of roles) {
    const granted = new Set<Permission>(ROLE_PERMISSIONS[role]);
    for (const o of overrides) {
      if (o.role !== role || !(o.permission in PERMISSIONS)) continue;
      if (o.allowed) granted.add(o.permission as Permission);
      else granted.delete(o.permission as Permission);
    }
    granted.forEach((p) => result.add(p));
  }
  return result;
}
