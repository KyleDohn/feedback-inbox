import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
/** Either the top-level db or a transaction: anything that can run queries. */
export type Executor = Pick<Db, "select" | "insert" | "update" | "delete" | "execute" | "transaction">;

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

/** The same server URL pointed at another of the four databases. */
export function databaseUrlFor(name: string): string {
  const url = new URL(process.env.DATABASE_URL ?? "postgres://inbox:inbox@localhost:5433/inbox");
  url.pathname = `/${name}`;
  return url.toString();
}

export function createDb(url = databaseUrl()): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  return { db: drizzle(pool, { schema }), pool };
}

const globalForDb = globalThis as unknown as { __inboxDb?: { db: Db; pool: pg.Pool } };

/** Process-wide db, reused across Next.js hot reloads. */
export function getDb(): Db {
  globalForDb.__inboxDb ??= createDb();
  return globalForDb.__inboxDb.db;
}
