import { z } from "zod";
import { zf } from "@/server/action";
import { passwordSchema } from "@/server/auth/password";

export const profileSchema = z.object({
  name: zf.text(2, 100, "Your name"),
  bio: zf.optionalText(1000),
  phone: zf.optionalText(40),
  pronouns: zf.optionalText(40),
});

export const avatarSchema = z.object({ fileId: z.string().max(64).nullable() });

export const localeSchema = z.object({ locale: z.enum(["en"]) });

export const changePasswordSchema = z
  .object({ current: z.string().min(1, "Enter your current password."), password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match." });

export const sessionIdSchema = z.object({ sessionId: zf.id() });

export const totpCodeSchema = z.object({ code: z.string().regex(/^\s*\d{3}\s?\d{3}\s*$/, "Enter the 6-digit code.") });

export const disableTotpSchema = z.object({
  password: z.string().min(1, "Enter your password."),
  code: z.string().regex(/^\s*\d{3}\s?\d{3}\s*$/, "Enter the 6-digit code."),
});

export const deletionSchema = z.object({
  password: z.string().min(1, "Enter your password."),
  confirm: z.literal("DELETE", { error: 'Type DELETE to confirm.' }),
});

export const emptySchema = z.object({});
