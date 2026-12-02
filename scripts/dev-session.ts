/**
 * Development helper: create a session for a user and print the cookie value.
 * Used for scripted smoke tests (`curl -b klasio_session=...`). Refuses to run
 * in production.
 *
 *   npx tsx scripts/dev-session.ts teacher@demo.klasio.test
 */
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";

if (process.env.NODE_ENV === "production") throw new Error("dev-session is disabled in production");
const db = new PrismaClient();

async function main() {
  const email = process.argv[2];
  if (!email) throw new Error("Usage: tsx scripts/dev-session.ts <email>");
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const token = randomBytes(32).toString("base64url");
  await db.session.create({
    data: { userId: user.id, tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 86400_000), userAgent: "dev-session" },
  });
  process.stdout.write(token);
}

main().finally(() => db.$disconnect());
