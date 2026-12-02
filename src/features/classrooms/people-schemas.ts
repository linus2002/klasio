import { z } from "zod";
import { zf } from "@/server/action";

export const joinToggleSchema = z.object({ classroomId: zf.id(), enabled: z.boolean() });
