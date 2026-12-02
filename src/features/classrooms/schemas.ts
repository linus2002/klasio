import { z } from "zod";
import { zf } from "@/server/action";

import { COVER_COLORS } from "@/config/cover";

export const classroomFields = {
  name: zf.text(1, 120, "Class name"),
  section: zf.optionalText(120),
  description: zf.optionalText(4000),
  room: zf.optionalText(60),
  subjectId: zf.optionalText(64),
  termId: zf.optionalText(64),
  coverColor: z.enum(COVER_COLORS).default("blue"),
};

export const createClassroomSchema = z.object(classroomFields);

export const updateClassroomSchema = z.object({
  classroomId: zf.id(),
  ...classroomFields,
  studentPosting: z.enum(["all", "comment_only", "teachers_only"]),
  anonymousQuestions: zf.checkbox(),
  aiAssistant: zf.checkbox(),
  gamification: zf.checkbox(),
  leaderboard: zf.checkbox(),
  showClassCode: zf.checkbox(),
  notifyGuardians: zf.checkbox(),
  joinCodeEnabled: zf.checkbox(),
  gradingMethod: z.enum(["total_points", "weighted", "ungraded"]),
});

export const joinByCodeSchema = z.object({
  code: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase().replace(/\s/g, "") : v), z.string().min(5, "Class codes are 5–8 characters.").max(8, "Class codes are 5–8 characters.")),
});

export const inviteSchema = z.object({
  classroomId: zf.id(),
  emails: z.preprocess(
    (v) =>
      typeof v === "string"
        ? v
            .split(/[\s,;]+/)
            .map((e) => e.trim().toLowerCase())
            .filter(Boolean)
        : v,
    z.array(z.email("One of the email addresses is invalid.")).min(1, "Enter at least one email.").max(100),
  ),
  role: z.enum(["STUDENT", "CO_TEACHER", "TEACHING_ASSISTANT"]),
});

export const memberSchema = z.object({ classroomId: zf.id(), userId: zf.id() });
export const changeRoleSchema = memberSchema.extend({ role: z.enum(["CO_TEACHER", "TEACHING_ASSISTANT"]) });
export const transferStudentSchema = memberSchema.extend({ targetClassroomId: zf.id() });

export const topicSchema = z.object({ classroomId: zf.id(), name: zf.text(1, 80, "Topic name") });
export const renameTopicSchema = z.object({ topicId: zf.id(), name: zf.text(1, 80, "Topic name") });
export const reorderTopicsSchema = z.object({ classroomId: zf.id(), topicIds: z.array(zf.id()).max(200) });
export const classroomIdSchema = z.object({ classroomId: zf.id() });
export const idSchema = z.object({ id: zf.id() });
