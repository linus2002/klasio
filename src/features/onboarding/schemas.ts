import { z } from "zod";
import { zf } from "@/server/action";

export const createInstitutionSchema = z.object({
  name: zf.text(2, 150, "Institution name"),
  type: z.enum(["K12", "HIGHER_ED", "TRAINING"]),
  country: zf.optionalText(80),
  timezone: zf.text(1, 64, "Time zone"),
  alsoTeach: zf.checkbox(),
});

export function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "institution"
  );
}
