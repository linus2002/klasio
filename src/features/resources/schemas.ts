import { z } from "zod";
import { zf } from "@/server/action";

export const RESOURCE_TYPES = [
  "DOCUMENT",
  "PRESENTATION",
  "SPREADSHEET",
  "IMAGE",
  "VIDEO",
  "AUDIO",
  "LINK",
  "EBOOK",
  "STUDY_GUIDE",
  "WORKSHEET",
  "REFERENCE",
  "OTHER",
] as const;
export const SCOPES = ["PERSONAL", "CLASSROOM", "DEPARTMENT", "INSTITUTION"] as const;

const tags = z.preprocess(
  (v) =>
    typeof v === "string"
      ? Array.from(
          new Set(
            v
              .split(",")
              .map((t) => t.trim().toLowerCase())
              .filter(Boolean),
          ),
        )
      : Array.isArray(v)
        ? v
        : [],
  z.array(z.string().max(40)).max(20, "Up to 20 tags."),
);

const url = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim() : v), z.url("Enter a valid link.").refine((u) => /^https?:\/\//i.test(u), "Links must start with http:// or https://").optional());

export const createResourceSchema = z
  .object({
    title: zf.text(1, 200, "Title"),
    description: zf.optionalText(4000),
    type: z.enum(RESOURCE_TYPES).optional().or(z.literal("").transform(() => undefined)),
    tags,
    category: zf.optionalText(80),
    url,
    fileId: zf.optionalText(64),
    folderId: zf.optionalText(64),
    scope: z.enum(SCOPES).default("PERSONAL"),
    classroomId: zf.optionalText(64),
    departmentId: zf.optionalText(64),
    allowDownload: zf.checkbox(),
  })
  .refine((v) => Boolean(v.url) !== Boolean(v.fileId), { path: ["url"], message: "Upload a file or add a link." });

export const updateResourceSchema = z.object({
  id: zf.id(),
  title: zf.text(1, 200, "Title"),
  description: zf.optionalText(4000),
  type: z.enum(RESOURCE_TYPES),
  tags,
  category: zf.optionalText(80),
  allowDownload: zf.checkbox(),
});

export const publishResourceSchema = z.object({
  id: zf.id(),
  scope: z.enum(SCOPES),
  classroomId: zf.optionalText(64),
  departmentId: zf.optionalText(64),
});

export const newVersionSchema = z
  .object({ resourceId: zf.id(), fileId: zf.optionalText(64), url, note: zf.optionalText(300) })
  .refine((v) => Boolean(v.url) !== Boolean(v.fileId), { path: ["url"], message: "Upload a file or add a link." });

export const versionIdSchema = z.object({ versionId: zf.id() });
export const reviewSchema = z.object({ id: zf.id(), decision: z.enum(["APPROVED", "REJECTED"]), note: zf.optionalText(500) });
export const idSchema = z.object({ id: zf.id() });
export const moveResourceSchema = z.object({ id: zf.id(), folderId: zf.optionalText(64) });

export const createFolderSchema = z.object({
  name: zf.text(1, 80, "Folder name"),
  parentId: zf.optionalText(64),
  scope: z.enum(["PERSONAL", "DEPARTMENT", "INSTITUTION"]).default("PERSONAL"),
  departmentId: zf.optionalText(64),
});
export const renameFolderSchema = z.object({ id: zf.id(), name: zf.text(1, 80, "Folder name") });
export const moveFolderSchema = z.object({ id: zf.id(), parentId: zf.optionalText(64) });
