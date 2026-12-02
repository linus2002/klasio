import { z } from "zod";
import { zf } from "@/server/action";

export const awardBadgeSchema = z.object({
  classroomId: zf.id(),
  studentId: zf.id(),
  achievementId: zf.id(),
  note: zf.optionalText(300),
});

export const revokeBadgeSchema = z.object({ id: zf.id() });
