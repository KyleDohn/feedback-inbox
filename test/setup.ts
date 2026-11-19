import { afterAll, beforeEach } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

beforeEach(async () => {
  await getDb().execute(
    sql`TRUNCATE votes, requests, suggestions, messages, people, organizations, pgboss.job RESTART IDENTITY CASCADE`,
  );
});

afterAll(async () => {
  const g = globalThis as unknown as { __inboxDb?: { pool: { end(): Promise<void> } }; __inboxBoss?: Promise<{ stop(o: object): Promise<void> }> };
  if (g.__inboxBoss) await (await g.__inboxBoss).stop({ graceful: false });
  if (g.__inboxDb) await g.__inboxDb.pool.end();
  delete g.__inboxBoss;
  delete g.__inboxDb;
});
