import { z } from "zod";
import { zf } from "@/server/action";

const role = z.enum(["INSTITUTION_ADMIN", "REGISTRAR", "TEACHER", "TEACHING_ASSISTANT", "STUDENT", "PARENT"]);
const email = z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.email("Enter a valid email address."));

// ── People ─────────────────────────────────────────────────────────────────
export const addPersonSchema = z.object({
  name: zf.text(2, 100, "Name"),
  email,
  roles: z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(role).min(1, "Choose at least one role.")),
  departmentId: zf.optionalText(64),
  externalId: zf.optionalText(40),
  title: zf.optionalText(80),
});

export const importSchema = z.object({ csv: zf.text(1, 200_000, "CSV") });

export const setRolesSchema = z.object({ userId: zf.id(), roles: z.array(role).min(1, "Keep at least one role.") });
export const membershipStatusSchema = z.object({ userId: zf.id(), status: z.enum(["ACTIVE", "SUSPENDED"]) });
export const memberDetailsSchema = z.object({ userId: zf.id(), departmentId: zf.optionalText(64), externalId: zf.optionalText(40), title: zf.optionalText(80) });
export const guardianLinkSchema = z.object({ guardianEmail: email, studentId: zf.id(), relationship: zf.text(1, 40, "Relationship") });
export const guardianIdSchema = z.object({ linkId: zf.id() });
export const resendSetupSchema = z.object({ userId: zf.id() });

// ── Academics ──────────────────────────────────────────────────────────────
const dateRange = {
  startDate: zf.optionalDate().refine((v) => v instanceof Date, "Start date is required."),
  endDate: zf.optionalDate().refine((v) => v instanceof Date, "End date is required."),
};
export const yearSchema = z
  .object({ id: zf.optionalText(64), name: zf.text(2, 40, "Name"), ...dateRange, isCurrent: zf.checkbox() })
  .refine((v) => !v.startDate || !v.endDate || v.endDate > v.startDate, { path: ["endDate"], message: "End date must be after the start date." });
export const termSchema = z
  .object({ id: zf.optionalText(64), academicYearId: zf.id(), name: zf.text(2, 40, "Name"), ...dateRange })
  .refine((v) => !v.startDate || !v.endDate || v.endDate > v.startDate, { path: ["endDate"], message: "End date must be after the start date." });
export const departmentSchema = z.object({ id: zf.optionalText(64), name: zf.text(2, 80, "Name"), code: zf.text(1, 16, "Code"), description: zf.optionalText(500), headUserId: zf.optionalText(64) });
export const programSchema = z.object({ id: zf.optionalText(64), name: zf.text(2, 120, "Name"), code: zf.text(1, 24, "Code"), level: zf.optionalText(60), departmentId: zf.optionalText(64) });
export const subjectSchema = z.object({
  id: zf.optionalText(64),
  name: zf.text(2, 120, "Name"),
  code: zf.text(1, 24, "Code"),
  description: zf.optionalText(500),
  units: zf.optionalNumber(),
  departmentId: zf.optionalText(64),
});
export const sectionSchema = z.object({
  id: zf.optionalText(64),
  name: zf.text(1, 80, "Name"),
  gradeLevel: zf.optionalText(40),
  academicYearId: zf.optionalText(64),
  programId: zf.optionalText(64),
  adviserId: zf.optionalText(64),
  capacity: zf.optionalNumber(),
});
export const gradingScaleSchema = z.object({
  id: zf.optionalText(64),
  name: zf.text(2, 60, "Name"),
  isDefault: zf.checkbox(),
  bands: z
    .array(z.object({ label: z.string().trim().min(1, "Band label is required.").max(40), min: z.coerce.number().min(0).max(100) }))
    .min(2, "Add at least two bands.")
    .max(20)
    .refine((bands) => bands.some((b) => b.min === 0), "One band must start at 0 so every score has a grade."),
});
export const deleteEntitySchema = z.object({
  kind: z.enum(["year", "term", "department", "program", "subject", "section", "scale"]),
  id: zf.id(),
});

// ── Enrollment ─────────────────────────────────────────────────────────────
export const createEnrollmentSchema = z.object({
  studentId: zf.id(),
  academicYearId: zf.optionalText(64),
  programId: zf.optionalText(64),
  sectionId: zf.optionalText(64),
  notes: zf.optionalText(1000),
});
export const decideEnrollmentSchema = z.object({
  enrollmentId: zf.id(),
  decision: z.enum(["APPROVED", "REJECTED", "WITHDRAWN"]),
  note: zf.optionalText(1000),
});
export const placeEnrollmentSchema = z.object({
  enrollmentId: zf.id(),
  academicYearId: zf.optionalText(64),
  programId: zf.optionalText(64),
  sectionId: zf.optionalText(64),
  note: zf.optionalText(1000),
});

// ── Institution settings ───────────────────────────────────────────────────
export const institutionProfileSchema = z.object({
  name: zf.text(2, 150, "Name"),
  type: z.enum(["K12", "HIGHER_ED", "TRAINING"]),
  country: zf.optionalText(80),
  timezone: zf.text(1, 64, "Time zone"),
  address: zf.optionalText(300),
  email: z.preprocess((v) => (v === "" ? undefined : v), z.email("Enter a valid email.").optional()),
  phone: zf.optionalText(40),
});
export const policySchemaForm = z.object({
  aiStudentAssistant: zf.checkbox(),
  aiTeacherAssistant: zf.checkbox(),
  aiStudentMode: z.enum(["guided", "open"]),
  gamification: zf.checkbox(),
  leaderboards: zf.checkbox(),
  attendanceLocation: zf.checkbox(),
  attendanceAffectsGrades: zf.checkbox(),
  parentAttendanceAlerts: zf.checkbox(),
  studentToStudentMessaging: zf.checkbox(),
  parentTeacherMessaging: zf.checkbox(),
  resourceApprovalRequired: zf.checkbox(),
  minorProtections: zf.checkbox(),
  absenceAlertThreshold: z.coerce.number().int().min(1).max(50),
  missingWorkAlertThreshold: z.coerce.number().int().min(1).max(50),
});
export const permissionOverrideSchema = z.object({
  role,
  permission: z.string().min(1).max(64),
  state: z.enum(["default", "allow", "deny"]),
});

export const announcementSchema = z.object({
  title: zf.text(2, 150, "Title"),
  body: zf.text(2, 5000, "Message"),
  audience: z.enum(["ALL", "STAFF", "STUDENTS", "PARENTS"]),
});
export const announcementIdSchema = z.object({ id: zf.id() });

// ── System console ─────────────────────────────────────────────────────────
export const systemInstitutionSchema = z.object({
  name: zf.text(2, 150, "Name"),
  type: z.enum(["K12", "HIGHER_ED", "TRAINING"]),
  timezone: zf.text(1, 64, "Time zone"),
  country: zf.optionalText(80),
  adminEmail: email,
  adminName: zf.text(2, 100, "Administrator name"),
});
export const institutionStatusSchema = z.object({ institutionId: zf.id(), status: z.enum(["active", "suspended"]) });
export const platformRoleSchema = z.object({ userId: zf.id(), platformRole: z.enum(["USER", "SYSTEM_ADMIN"]) });

export const ROLE_OPTIONS = role.options;
