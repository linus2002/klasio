import { z } from "zod";
import { zf } from "@/server/action";

export const updateAlertSchema = z.object({
  alertId: zf.id(),
  status: z.enum(["ACKNOWLEDGED", "RESOLVED", "DISMISSED", "OPEN"]),
  note: zf.optionalText(2000),
});

export const scanSchema = z.object({});
