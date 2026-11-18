// pnpm dogfood: web on :3001 and the worker, both against inbox_dogfood.
// Migrates first. To start from empty, run `pnpm db:reset dogfood` before this.
// `pnpm dogfood --no-worker` runs web only, so the worker can be stopped, restarted or given a
// FAULT_INJECT on its own: `DATABASE_URL=<inbox_dogfood url> pnpm worker`.
import { spawn, type ChildProcess } from "node:child_process";
import { databaseUrlFor } from "../src/db/client";
import { migrateDatabase } from "./migrate";

const url = databaseUrlFor("inbox_dogfood");
await migrateDatabase(url);

const env = { ...process.env, DATABASE_URL: url, NEXT_DIST_DIR: ".next-dogfood" };
const withWorker = !process.argv.includes("--no-worker");
const children: ChildProcess[] = [
  spawn("pnpm", ["exec", "next", "dev", "-p", "3001"], { env, stdio: "inherit" }),
  ...(withWorker ? [spawn("pnpm", ["worker"], { env, stdio: "inherit" })] : []),
];
console.log(`[dogfood] web http://localhost:3001${withWorker ? " and worker" : " (no worker)"} on inbox_dogfood`);

const stop = () => children.forEach((c) => c.kill("SIGTERM"));
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
for (const c of children) c.once("exit", (code) => { stop(); process.exitCode = code ?? 0; });
