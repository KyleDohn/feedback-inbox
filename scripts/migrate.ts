// Migrates one database: the app schema (Drizzle) plus pg-boss's schema and queues.
// Uses DATABASE_URL, or the database named as the first argument.
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { PgBoss } from "pg-boss";
import { createDb, databaseUrl, databaseUrlFor } from "../src/db/client";
import { ensureQueues } from "../src/queue/boss";

export async function migrateDatabase(url: string): Promise<void> {
  const { db, pool } = createDb(url);
  try {
    await migrate(db, { migrationsFolder: "drizzle" });
  } finally {
    await pool.end();
  }
  const boss = new PgBoss({ connectionString: url, supervise: false, schedule: false });
  await boss.start();
  try {
    await ensureQueues(boss);
  } finally {
    await boss.stop({ graceful: false });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const name = process.argv[2];
  const url = name ? databaseUrlFor(name.startsWith("inbox") ? name : `inbox_${name}`) : databaseUrl();
  await migrateDatabase(url);
  console.log(`[migrate] done: ${new URL(url).pathname.slice(1)}`);
}
