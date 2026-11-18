import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { listNoRequestMessages, listMessagesForPerson } from "@/queries/messages";
import { listRequestsForSuggestion } from "@/queries/requests";
import { listSuggestions } from "@/queries/suggestions";
import { fakeEmbedder, fakeMatcher, wholeBodyExtractor } from "../../test/fakes";
import { loadDataset } from "@/eval/dataset";
import { resetEvalData, runEval } from "@/eval/run";
import { exportSnapshot, loadSnapshot } from "./snapshot";
import path from "node:path";

const DAY = 86_400_000;
const NOW = new Date("2026-11-18T12:00:00Z");
const dataset = loadDataset(path.resolve("eval/dataset"));
const prices = { "test/whole-body": { input: 0, output: 0 }, "test/fake-matcher": { input: 0, output: 0 } };

/** A full fake run over the real dataset, so the snapshot covers every table and status. */
async function evalRun(stage: "all" | "match" = "all") {
  const db = getDb();
  await runEval(
    { db, extractor: wholeBodyExtractor, embedder: fakeEmbedder, matcher: fakeMatcher().matcher },
    { ...dataset, messages: dataset.messages.slice(0, 12) },
    { stage, runs: 1, maxCostUsd: 1, seed: 1, prices, now: () => NOW },
  );
}

async function dashboard(now: Date) {
  const db = getDb();
  const list = await listSuggestions(db);
  return {
    list,
    details: await Promise.all(list.map((s) => listRequestsForSuggestion(db, s.id))),
    noRequests: await listNoRequestMessages(db, new Date(now.getTime() - 7 * DAY)),
    customer: await listMessagesForPerson(db, "dana.whitfield@northwind.example"),
  };
}

describe("exportSnapshot and loadSnapshot", () => {
  it("reload the same dashboard, with every date moved forward to the time of loading", async () => {
    await evalRun();
    const before = await dashboard(NOW);
    expect(before.list.length).toBeGreaterThan(0);

    const snapshot = await exportSnapshot(getDb(), NOW);
    await resetEvalData(getDb());
    const later = new Date(NOW.getTime() + 3 * DAY);
    await loadSnapshot(getDb(), JSON.parse(JSON.stringify(snapshot)), later);
    const after = await dashboard(later);

    const shift = <T extends Record<string, unknown>>(rows: T[], ...fields: (keyof T)[]) =>
      rows.map((r) => ({ ...r, ...Object.fromEntries(fields.map((f) => [f, r[f] && new Date((r[f] as unknown as Date).getTime() + 3 * DAY)])) }));
    expect(after.list).toEqual(shift(before.list, "createdAt", "reviewedAt"));
    expect(after.noRequests).toEqual(shift(before.noRequests, "receivedAt"));
    expect(after.customer.map((m) => m.id)).toEqual(before.customer.map((m) => m.id));
    expect(after.details.map((d) => d.map((r) => r.id))).toEqual(before.details.map((d) => d.map((r) => r.id)));
  });

  it("keeps embeddings, so new messages can match the seeded buckets", async () => {
    await evalRun();
    const snapshot = await exportSnapshot(getDb(), NOW);
    await resetEvalData(getDb());
    await loadSnapshot(getDb(), JSON.parse(JSON.stringify(snapshot)), NOW);
    const r = await getDb().execute<{ missing: number; total: number }>(
      sql`SELECT count(*) FILTER (WHERE embedding IS NULL)::int AS missing, count(*)::int AS total FROM requests`,
    );
    expect(r.rows[0]).toEqual({ missing: 0, total: expect.any(Number) });
    expect(r.rows[0].total).toBeGreaterThan(0);
  });

  it("refuses to export a run that placed gold requests (--stage match)", async () => {
    await evalRun("match");
    await expect(exportSnapshot(getDb(), NOW)).rejects.toThrow(/gold requests/);
  });
});
