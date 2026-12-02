import { z } from "zod";

/**
 * Institution policies stored in Institution.settings. Each institution
 * configures these instead of the platform forcing one approach.
 */
export const institutionPolicySchema = z.object({
  aiStudentAssistant: z.boolean().default(true),
  aiTeacherAssistant: z.boolean().default(true),
  /** "guided" never gives final answers to graded work; "open" allows full explanations of practice material */
  aiStudentMode: z.enum(["guided", "open"]).default("guided"),
  gamification: z.boolean().default(true),
  leaderboards: z.boolean().default(false),
  attendanceLocation: z.boolean().default(false),
  attendanceAffectsGrades: z.boolean().default(false),
  parentAttendanceAlerts: z.boolean().default(true),
  studentToStudentMessaging: z.boolean().default(false),
  parentTeacherMessaging: z.boolean().default(true),
  resourceApprovalRequired: z.boolean().default(true),
  minorProtections: z.boolean().default(true),
  absenceAlertThreshold: z.number().int().min(1).max(50).default(3),
  missingWorkAlertThreshold: z.number().int().min(1).max(50).default(3),
});
export type InstitutionPolicy = z.infer<typeof institutionPolicySchema>;

export function readPolicy(settings: unknown): InstitutionPolicy {
  const parsed = institutionPolicySchema.safeParse(settings ?? {});
  return parsed.success ? parsed.data : institutionPolicySchema.parse({});
}

export const classroomSettingsSchema = z.object({
  studentPosting: z.enum(["all", "comment_only", "teachers_only"]).default("all"),
  anonymousQuestions: z.boolean().default(false),
  aiAssistant: z.boolean().default(true),
  gamification: z.boolean().default(true),
  leaderboard: z.boolean().default(false),
  gradingMethod: z.enum(["total_points", "weighted", "ungraded"]).default("total_points"),
  gradingScaleId: z.string().nullable().default(null),
  showClassCode: z.boolean().default(true),
  notifyGuardians: z.boolean().default(true),
});
export type ClassroomSettings = z.infer<typeof classroomSettingsSchema>;

export function readClassroomSettings(settings: unknown): ClassroomSettings {
  const parsed = classroomSettingsSchema.safeParse(settings ?? {});
  return parsed.success ? parsed.data : classroomSettingsSchema.parse({});
}
