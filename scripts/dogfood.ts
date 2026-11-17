// pnpm dogfood: web on :3001 and the worker, both against inbox_dogfood.
// Migrates first. To start from empty, run `pnpm db:reset dogfood` before this.
import { spawn, type ChildProcess } from "node:child_process";
import { databaseUrlFor } from "../src/db/client";
import { migrateDatabase } from "./migrate";

const url = databaseUrlFor("inbox_dogfood");
await migrateDatabase(url);

const env = { ...process.env, DATABASE_URL: url, NEXT_DIST_DIR: ".next-dogfood" };
const children: ChildProcess[] = [
  spawn("pnpm", ["exec", "next", "dev", "-p", "3001"], { env, stdio: "inherit" }),
  spawn("pnpm", ["worker"], { env, stdio: "inherit" }),
];
console.log("[dogfood] web http://localhost:3001 and worker on inbox_dogfood");

const stop = () => children.forEach((c) => c.kill("SIGTERM"));
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
for (const c of children) c.once("exit", (code) => { stop(); process.exitCode = code ?? 0; });
