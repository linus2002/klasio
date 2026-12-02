/** Remove all seeded demonstration data (isDemo institutions and users). */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  const insts = await db.institution.deleteMany({ where: { isDemo: true } });
  const demoUsers = await db.user.findMany({ where: { isDemo: true }, select: { id: true } });
  const ids = demoUsers.map((u) => u.id);
  // Classrooms owned by demo users in non-demo institutions would block deletion; there should be none.
  await db.classwork.deleteMany({ where: { authorId: { in: ids } } });
  await db.classroom.deleteMany({ where: { ownerId: { in: ids } } });
  await db.resource.deleteMany({ where: { ownerId: { in: ids } } });
  await db.attendanceSession.deleteMany({ where: { createdById: { in: ids } } });
  const users = await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.emailOutbox.deleteMany({ where: { to: { endsWith: "@demo.klasio.test" } } });
  console.log(`Removed ${insts.count} demo institution(s) and ${users.count} demo user(s).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
