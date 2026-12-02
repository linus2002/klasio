import "server-only";
import { z } from "zod";

/**
 * Server environment, validated once at startup. Never import this file from
 * client components — `server-only` makes that a build error.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  APP_ENCRYPTION_KEY: z.string().min(32, "APP_ENCRYPTION_KEY must be 32 random bytes (base64)"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().optional().transform((v) => v || undefined),
  SMTP_HOST: z.string().optional().transform((v) => v || undefined),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  EMAIL_FROM: z.string().default("Klasio <no-reply@example.com>"),
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  S3_ENDPOINT: z.string().optional().transform((v) => v || undefined),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  MAX_UPLOAD_MB: z.coerce.number().default(25),
  MALWARE_SCAN_URL: z.string().optional().transform((v) => v || undefined),
  ANTHROPIC_API_KEY: z.string().optional().transform((v) => v || undefined),
  AI_MODEL: z.string().default("claude-opus-5-5"),
  CRON_SECRET: z.string().optional().transform((v) => v || undefined),
  /** Allow /dev/mailbox on localhost when running a production build without SMTP. */
  LOCAL_MAILBOX: z.preprocess((v) => v === "true" || v === "1", z.boolean()).default(false),
  GOOGLE_CLIENT_ID: z.string().optional().transform((v) => v || undefined),
  GOOGLE_CLIENT_SECRET: z.string().optional().transform((v) => v || undefined),
  MICROSOFT_CLIENT_ID: z.string().optional().transform((v) => v || undefined),
  MICROSOFT_CLIENT_SECRET: z.string().optional().transform((v) => v || undefined),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:", z.flattenError(parsed.error).fieldErrors);
  throw new Error("Invalid environment configuration. See .env.example.");
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";

export const features = {
  ai: Boolean(env.ANTHROPIC_API_KEY),
  smtp: Boolean(env.SMTP_HOST),
  redis: Boolean(env.REDIS_URL),
  s3: env.STORAGE_DRIVER === "s3",
  google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  microsoft: Boolean(env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET),
};
