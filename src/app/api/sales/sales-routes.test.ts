import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { fakeEmbedder, fakeMatcher, wholeBodyExtractor } from "../../../../test/fakes";
import { runExtract, runMatch } from "@/pipeline/stages";
import { GET as getSales } from "./suggestions/route";

function req(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://test${path}`, { headers });
}

const sales = { "x-role": "sales" };

// Every request starts its own suggestion, so each processed message is its own row.
const alwaysNew = fakeMatcher((r) => ({ decision: "new", newTitle: r.title, reason: "a new ask" })).matcher;

async function processed(email: string, body: string, name = "Someone") {
  const deps = { db: getDb(), queue: bossJobQueue(await getProducerBoss()), extractor: wholeBodyExtractor, embedder: fakeEmbedder, matcher: alwaysNew };
  const { messageId } = await ingestForm(deps, { name, email, body, idempotencyKey: randomUUID() });
  await runExtract(deps, messageId);
  await runMatch(deps, messageId);
  return messageId;
}

describe("GET /api/sales/suggestions access", () => {
  it.each([[{}], [{ "x-role": "customer", "x-person-email": "ada@acme.test" }], [{ "x-role": "admin" }]])(
    "refuses anyone but sales and the PM (%o)",
    async (headers) => {
      expect((await getSales(req("/api/sales/suggestions", headers))).status).toBe(403);
    },
  );

  it.each([[{ "x-role": "sales" }], [{ "x-role": "pm" }]])("answers sales and the PM (%o)", async (headers) => {
    const res = await getSales(req("/api/sales/suggestions", headers));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestions: [], roadmap: [] });
  });
});
