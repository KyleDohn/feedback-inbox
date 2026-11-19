// pnpm seed [inbox|dogfood]: resets that database (inbox by default) and loads seed/snapshot.json, with dates moved to now,
// then the hand-written votes in seed/votes.json.
// No API calls.
import fs from "node:fs";
import { sql } from "drizzle-orm";
import { createDb, databaseUrlFor } from "../src/db/client";
import { loadSnapshot, type Snapshot } from "../src/seed/snapshot";
import { loadSeedVotes, type SeedVotes } from "../src/seed/votes";
import { seedTarget } from "../src/seed/target";
import { migrateDatabase } from "./migrate";

let target: string;
try {
  target = seedTarget(process.argv[2]);
} catch (err) {
  console.error(`[seed] ${(err as Error).message}`);
  process.exit(1);
}
const url = databaseUrlFor(target);
await migrateDatabase(url);
const snapshot = JSON.parse(fs.readFileSync("seed/snapshot.json", "utf8")) as Snapshot;
const seedVotes = JSON.parse(fs.readFileSync("seed/votes.json", "utf8")) as SeedVotes;
const { db, pool } = createDb(url);
try {
  await db.execute(sql`TRUNCATE pgboss.job`);
  await loadSnapshot(db, snapshot);
  await loadSeedVotes(db, seedVotes);
  const counts = Object.entries(snapshot.tables).map(([t, rows]) => `${t} ${rows.length}`).join(", ");
  console.log(`[seed] ${target} loaded from seed/snapshot.json: ${counts}, votes ${seedVotes.votes.length}`);
} finally {
  await pool.end();
}
