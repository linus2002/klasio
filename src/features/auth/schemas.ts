import { z } from "zod";
import { zf } from "@/server/action";
import { passwordSchema } from "@/server/auth/password";

export const emailField = z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.email("Enter a valid email address.").max(200));

export const registerSchema = z.object({
  name: zf.text(2, 100, "Your name"),
  email: emailField,
  password: passwordSchema,
  next: z.string().optional(),
  acceptTerms: zf.checkbox().refine((v) => v, "Please accept the terms and privacy notice."),
});

export const loginSchema = z.object({ email: emailField, password: z.string().min(1, "Enter your password.").max(200), next: z.string().optional() });

export const twoFactorSchema = z.object({ code: z.string().regex(/^\s*\d{3}\s?\d{3}\s*$/, "Enter the 6-digit code."), next: z.string().optional() });

export const forgotSchema = z.object({ email: emailField });

export const resetSchema = z
  .object({ token: z.string().min(10), password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match." });

/** Only allow same-site relative redirects after sign-in. */
export function safeNext(next: unknown) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}
