// pnpm db:reset <inbox|dogfood|test|eval>: drop, recreate and migrate one database.
import pg from "pg";
import { databaseUrlFor } from "../src/db/client";
import { migrateDatabase } from "./migrate";

const NAMES: Record<string, string> = { inbox: "inbox", dogfood: "inbox_dogfood", test: "inbox_test", eval: "inbox_eval" };
const arg = process.argv[2] ?? "";
const dbName = NAMES[arg];
if (!dbName) {
  console.error(`usage: pnpm db:reset <${Object.keys(NAMES).join("|")}>`);
  process.exit(1);
}

const admin = new pg.Client({ connectionString: databaseUrlFor("postgres") });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
await admin.query(`CREATE DATABASE ${dbName}`);
await admin.end();

await migrateDatabase(databaseUrlFor(dbName));
console.log(`[db:reset] ${dbName} recreated and migrated`);
