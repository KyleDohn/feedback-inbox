import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";

/** The model id the eval writes on gold requests (`--stage match`). Kept here so seeding doesn't import the eval. */
const GOLD_MODEL_ID = "gold";

/** Foreign-key order: each table only points at tables before it. */
const TABLES = ["organizations", "people", "messages", "suggestions", "requests"] as const;
type Table = (typeof TABLES)[number];

/** Every timestamp column, moved forward on load. */
const DATES: Record<Table, string[]> = {
  organizations: [],
  people: [],
  messages: ["received_at", "updated_at"],
  suggestions: ["created_at", "reviewed_at"],
  requests: ["created_at"],
};

/**
 * The demo database as data (PRD Seed data): every app table, ids and embeddings included, from
 * a real eval run. Rows are Postgres's own JSON for them, so timestamps keep their microseconds
 * and rows that tie in JavaScript still sort as they did. Loading moves every date forward by the
 * time since `exportedAt`, so the demo always looks recent.
 */
export type Snapshot = {
  version: 1;
  exportedAt: string;
  tables: Record<Table, Record<string, unknown>[]>;
};

export async function exportSnapshot(db: Db, now = new Date()): Promise<Snapshot> {
  const gold = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM requests WHERE model_id = ${GOLD_MODEL_ID}`);
  if (gold.rows[0].n > 0) {
    throw new Error(
      `The database holds ${gold.rows[0].n} gold requests from an eval --stage match run. Only a --stage all run becomes the seed.`,
    );
  }
  const tables = {} as Snapshot["tables"];
  for (const table of TABLES) {
    const result = await db.execute<{ rows: Record<string, unknown>[] }>(
      sql`SELECT coalesce(json_agg(t ORDER BY t.id), '[]'::json) AS rows FROM ${sql.identifier(table)} t`,
    );
    tables[table] = result.rows[0].rows;
  }
  return { version: 1, exportedAt: now.toISOString(), tables };
}

/**
 * Empties the app tables and loads a snapshot in foreign-key order, moving every date forward by
 * the time between the export and `now`. Makes no API calls.
 */
export async function loadSnapshot(db: Db, snapshot: Snapshot, now = new Date()) {
  if (snapshot.version !== 1) throw new Error(`Unknown snapshot version ${String(snapshot.version)}`);
  const shiftMs = now.getTime() - new Date(snapshot.exportedAt).getTime();

  await db.transaction(async (tx) => {
    await tx.execute(sql`TRUNCATE requests, suggestions, messages, people, organizations RESTART IDENTITY CASCADE`);
    for (const table of TABLES) {
      const t = sql.identifier(table);
      await tx.execute(
        sql`INSERT INTO ${t} SELECT * FROM json_populate_recordset(NULL::${t}, ${JSON.stringify(snapshot.tables[table])}::json)`,
      );
      for (const column of DATES[table]) {
        const c = sql.identifier(column);
        await tx.execute(sql`UPDATE ${t} SET ${c} = ${c} + ${shiftMs} * interval '1 millisecond' WHERE ${c} IS NOT NULL`);
      }
    }
  });
}
