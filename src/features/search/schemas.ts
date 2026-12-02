import { z } from "zod";

export const suggestSchema = z.object({ q: z.string().max(100) });
export const emptySchema = z.object({});
