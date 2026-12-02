import "server-only";
import bcrypt from "bcryptjs";
import { z } from "zod";

/**
 * bcrypt work factor. 10 is the OWASP-recommended minimum and keeps sign-in
 * fast (~120 ms per check on typical hardware). Hashes created with another
 * cost still verify, and are upgraded on the next successful sign-in
 * (see needsRehash).
 */
export const BCRYPT_COST = 10;

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(128, "Use at most 128 characters.")
  .refine((v) => /[a-zA-Z]/.test(v) && /[0-9]/.test(v), "Include at least one letter and one number.");

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** True when a stored hash uses a different work factor than BCRYPT_COST. */
export function needsRehash(hash: string): boolean {
  try {
    return bcrypt.getRounds(hash) !== BCRYPT_COST;
  } catch {
    return false;
  }
}
