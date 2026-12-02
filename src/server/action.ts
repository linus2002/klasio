import "server-only";
import { z } from "zod";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import type { ActionResult } from "@/lib/action-result";
import { AppError } from "./errors";

/**
 * Convert FormData into a plain object. Repeated keys become arrays; keys
 * ending in [] are always arrays. Empty strings are kept so zod can decide.
 */
export function formDataToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [rawKey, value] of fd.entries()) {
    if (rawKey.startsWith("$ACTION")) continue;
    const isArray = rawKey.endsWith("[]");
    const key = isArray ? rawKey.slice(0, -2) : rawKey;
    const v = value;
    if (isArray) {
      if (Array.isArray(out[key])) (out[key] as unknown[]).push(v);
      else out[key] = [v];
    } else if (key in out) {
      out[key] = Array.isArray(out[key]) ? [...(out[key] as unknown[]), v] : [out[key], v];
    } else {
      out[key] = v;
    }
  }
  return out;
}

function toFailure(error: unknown): ActionResult<never> {
  if (error instanceof AppError) return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
  if (error instanceof z.ZodError) {
    return { ok: false, error: "Please check the highlighted fields.", fieldErrors: z.flattenError(error).fieldErrors as Record<string, string[]> };
  }
  console.error("[action] unexpected error", error);
  return { ok: false, error: "Something went wrong. Please try again." };
}

/**
 * Wrap a server action with input validation and consistent error handling.
 * The returned function accepts either a plain object or FormData, and also
 * works as a `useActionState` reducer (prevState, formData).
 */
export function defineAction<S extends z.ZodType, R>(schema: S, handler: (input: z.infer<S>) => Promise<R | ActionResult<R>>) {
  async function run(input: unknown): Promise<ActionResult<R>> {
    try {
      const raw = input instanceof FormData ? formDataToObject(input) : input;
      const parsed = schema.safeParse(raw);
      if (!parsed.success) return toFailure(parsed.error);
      const result = await handler(parsed.data);
      if (result && typeof result === "object" && "ok" in result && typeof (result as ActionResult<R>).ok === "boolean") {
        return result as ActionResult<R>;
      }
      return { ok: true, data: result as R };
    } catch (error) {
      if (isRedirectError(error)) throw error;
      return toFailure(error);
    }
  }
  return async function action(stateOrInput: unknown, maybeFormData?: FormData): Promise<ActionResult<R>> {
    return run(maybeFormData instanceof FormData ? maybeFormData : stateOrInput);
  };
}

export function ok<T>(data: T, message?: string): ActionResult<T> {
  return { ok: true, data, message };
}

/** Common zod helpers for form input */
export const zf = {
  /** Trimmed text; empty string → undefined */
  optionalText: (max = 5000) =>
    z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim() : v), z.string().max(max).optional()),
  text: (min = 1, max = 5000, label = "This field") =>
    z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(min, `${label} is required.`).max(max, `${label} is too long.`)),
  checkbox: () => z.preprocess((v) => v === "on" || v === "true" || v === true || v === "1", z.boolean()),
  optionalNumber: () =>
    z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : Number(v)), z.number().finite().optional()),
  optionalDate: () =>
    z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : new Date(String(v))), z.date().optional()),
  id: () => z.string().min(1).max(64),
  ids: () => z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(z.string().min(1).max(64))),
};
