import "server-only";
import { Secret, TOTP } from "otpauth";

export function createTotpSecret() {
  return new Secret({ size: 20 }).base32;
}

export function totpUri(secretBase32: string, email: string) {
  return new TOTP({ issuer: "Klasio", label: email, secret: Secret.fromBase32(secretBase32), digits: 6, period: 30 }).toString();
}

export function verifyTotp(secretBase32: string, code: string): boolean {
  const totp = new TOTP({ secret: Secret.fromBase32(secretBase32), digits: 6, period: 30 });
  return totp.validate({ token: code.replace(/\s/g, ""), window: 1 }) !== null;
}
