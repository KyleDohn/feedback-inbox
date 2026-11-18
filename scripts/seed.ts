// pnpm seed: resets the inbox database and loads seed/snapshot.json, with dates moved to now.
// No API calls.
import fs from "node:fs";
import { sql } from "drizzle-orm";
import { createDb, databaseUrlFor } from "../src/db/client";
import { loadSnapshot, type Snapshot } from "../src/seed/snapshot";
import { migrateDatabase } from "./migrate";

const url = databaseUrlFor("inbox");
await migrateDatabase(url);
const snapshot = JSON.parse(fs.readFileSync("seed/snapshot.json", "utf8")) as Snapshot;
const { db, pool } = createDb(url);
try {
  await db.execute(sql`TRUNCATE pgboss.job`);
  await loadSnapshot(db, snapshot);
  const counts = Object.entries(snapshot.tables).map(([t, rows]) => `${t} ${rows.length}`).join(", ");
  console.log(`[seed] inbox loaded from seed/snapshot.json: ${counts}`);
} finally {
  await pool.end();
}
