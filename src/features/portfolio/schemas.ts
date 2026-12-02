import { z } from "zod";
import { zf } from "@/server/action";

export const PORTFOLIO_KINDS = ["project", "submission", "achievement", "certificate", "reflection", "milestone"] as const;
export const VISIBILITIES = ["PRIVATE", "TEACHERS", "GUARDIANS", "LINK"] as const;

const skills = z.preprocess(
  (v) =>
    typeof v === "string"
      ? Array.from(
          new Set(
            v
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        )
      : Array.isArray(v)
        ? v
        : [],
  z.array(z.string().max(40)).max(15, "Up to 15 skills."),
);

const url = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim() : v),
  z.url("Enter a valid link.").refine((u) => /^https?:\/\//i.test(u), "Links must start with http:// or https://").optional(),
);

export const itemSchema = z.object({
  id: zf.optionalText(64),
  kind: z.enum(PORTFOLIO_KINDS),
  title: zf.text(1, 150, "Title"),
  description: zf.optionalText(3000),
  reflection: zf.optionalText(5000),
  skills,
  submissionId: zf.optionalText(64),
  fileId: zf.optionalText(64),
  url,
  visibility: z.enum(VISIBILITIES).default("PRIVATE"),
  occurredAt: zf.optionalDate(),
});

export const idSchema = z.object({ id: zf.id() });
export const visibilitySchema = z.object({ id: zf.id(), visibility: z.enum(VISIBILITIES) });
