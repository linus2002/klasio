// Local development PostgreSQL server (real PostgreSQL binaries via embedded-postgres).
// Production deployments use a hosted PostgreSQL instance through DATABASE_URL instead.
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import path from "node:path";

const dataDir = path.resolve(".data/postgres");
const port = Number(process.env.DEV_DB_PORT ?? 54341);
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "klasio",
  password: "klasio_dev_password",
  port,
  persistent: true,
  onLog: (m) => process.env.DB_DEBUG && console.log(m),
  onError: (e) => console.error("[db:err]", e?.toString?.() ?? e),
});

const fresh = !existsSync(path.join(dataDir, "PG_VERSION"));
if (fresh) await pg.initialise();
await pg.start();
if (fresh) {
  await pg.createDatabase("klasio");
  await pg.createDatabase("klasio_test");
}
console.log(`[db] PostgreSQL running on postgresql://klasio:***@localhost:${port}/klasio`);
if (process.argv.includes("--check")) {
  await pg.stop();
  console.log("[db] check ok, stopped");
  process.exit(0);
}
const stop = async () => { await pg.stop(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
