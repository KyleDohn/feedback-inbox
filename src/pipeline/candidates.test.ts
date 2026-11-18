import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { requests, suggestions } from "@/db/schema";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { EMBEDDING_DIMS } from "../../test/fakes";
import { findCandidates } from "./candidates";

/** A unit vector from sparse weights by dimension, e.g. vec({ 0: 1, 1: 0.2 }). */
function vec(weights: Record<number, number>): number[] {
  const v = new Array<number>(EMBEDDING_DIMS).fill(0);
  for (const [i, w] of Object.entries(weights)) v[Number(i)] = w;
  const norm = Math.hypot(...v);
  return v.map((x) => x / norm);
}

let messageId: string;
async function message() {
  const queue = bossJobQueue(await getProducerBoss());
  ({ messageId } = await ingestForm(
    { db: getDb(), queue },
    { name: "Ada", email: "ada@acme.test", body: "asks", idempotencyKey: randomUUID() },
  ));
}

async function bucket(title: string) {
  const [s] = await getDb().insert(suggestions).values({ title, createdBy: "model" }).returning({ id: suggestions.id });
  return s.id;
}

async function request(title: string, embedding: number[] | null, suggestionId: string | null) {
  await getDb()
    .insert(requests)
    .values({ messageId, title, summary: `${title} summary`, quote: "q", embedding, suggestionId });
}

describe("findCandidates", () => {
  it("finds nothing when no request has been placed", async () => {
    await message();
    await request("unplaced", vec({ 0: 1 }), null);

    expect(await findCandidates(getDb(), vec({ 0: 1 }))).toEqual([]);
  });

  it("groups hits by suggestion, ranks suggestions by their nearest member and lists members nearest first", async () => {
    await message();
    const csv = await bucket("Export reports to CSV");
    const pdf = await bucket("Export reports to PDF");
    await request("csv far", vec({ 0: 1, 1: 1 }), csv);
    await request("csv near", vec({ 0: 1, 1: 0.1 }), csv);
    await request("pdf", vec({ 0: 1, 2: 0.5 }), pdf);

    const found = await findCandidates(getDb(), vec({ 0: 1 }));

    expect(found).toEqual([
      {
        suggestionId: csv,
        title: "Export reports to CSV",
        // The nearest member's cosine similarity: 1/√1.01 for "csv near", 1/√1.25 for "pdf".
        similarity: expect.closeTo(1 / Math.sqrt(1.01), 5),
        members: [
          { title: "csv near", summary: "csv near summary" },
          { title: "csv far", summary: "csv far summary" },
        ],
      },
      {
        suggestionId: pdf,
        title: "Export reports to PDF",
        similarity: expect.closeTo(1 / Math.sqrt(1.25), 5),
        members: [{ title: "pdf", summary: "pdf summary" }],
      },
    ]);
  });

  it("keeps at most 3 members per suggestion and at most 5 suggestions", async () => {
    await message();
    for (let b = 0; b < 7; b++) {
      const id = await bucket(`bucket ${b}`);
      for (let m = 0; m < 4; m++) await request(`b${b} m${m}`, vec({ 0: 1, [b + 1]: 0.1 + b * 0.1 + m * 0.01 }), id);
    }

    const found = await findCandidates(getDb(), vec({ 0: 1 }));

    expect(found).toHaveLength(5);
    expect(found.every((c) => c.members.length === 3)).toBe(true);
    expect(found[0].members.map((m) => m.title)).toEqual(["b0 m0", "b0 m1", "b0 m2"]);
  });

  it("ignores placed requests that have no embedding", async () => {
    await message();
    await request("no embedding", null, await bucket("Legacy"));

    expect(await findCandidates(getDb(), vec({ 0: 1 }))).toEqual([]);
  });
});
