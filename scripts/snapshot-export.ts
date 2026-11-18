// pnpm snapshot:export: dumps inbox_eval (after a real `pnpm eval --stage all`) to seed/snapshot.json.
import fs from "node:fs";
import { createDb, databaseUrlFor } from "../src/db/client";
import { exportSnapshot } from "../src/seed/snapshot";

const { db, pool } = createDb(databaseUrlFor("inbox_eval"));
try {
  const snapshot = await exportSnapshot(db);
  const counts = Object.entries(snapshot.tables).map(([t, rows]) => `${t} ${rows.length}`).join(", ");
  fs.mkdirSync("seed", { recursive: true });
  fs.writeFileSync("seed/snapshot.json", JSON.stringify(snapshot) + "\n");
  console.log(`[snapshot:export] seed/snapshot.json: ${counts}`);
} catch (err) {
  console.error(`[snapshot:export] ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
