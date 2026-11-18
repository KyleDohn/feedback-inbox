import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { passThroughMatcher } from "@/pipeline/pass-through";
import { fakeEmbedder, wholeBodyExtractor } from "../../../test/fakes";
import { runExtract, runMatch } from "@/pipeline/stages";
import { GET as getSuggestions } from "./suggestions/route";
import { GET as getMyMessages } from "./my/messages/route";

function req(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://test${path}`, { headers });
}

async function submit(email: string, body: string) {
  const queue = bossJobQueue(await getProducerBoss());
  return ingestForm({ db: getDb(), queue }, { name: "Someone", email, body, idempotencyKey: randomUUID() });
}

async function processed(email: string, body: string) {
  const { messageId } = await submit(email, body);
  const deps = { db: getDb(), queue: bossJobQueue(await getProducerBoss()), extractor: wholeBodyExtractor, embedder: fakeEmbedder, matcher: passThroughMatcher };
  await runExtract(deps, messageId);
  await runMatch(deps, messageId);
  return messageId;
}

describe("GET /api/suggestions", () => {
  it.each([[{}], [{ "x-role": "customer" }], [{ "x-role": "admin" }]])("refuses anyone but the PM (%o)", async (headers) => {
    const res = await getSuggestions(req("/api/suggestions", headers));
    expect(res.status).toBe(403);
  });
});

describe("GET /api/suggestions as the PM", () => {
  it("lists suggestions with their mention counts", async () => {
    await processed("ada@acme.test", "Dark mode, please.");

    const res = await getSuggestions(req("/api/suggestions", { "x-role": "pm" }));

    expect(res.status).toBe(200);
    expect((await res.json()).suggestions).toMatchObject([{ title: "Dark mode, please.", mentions: 1, status: "open" }]);
  });
});

describe("GET /api/my/messages", () => {
  it("returns only the caller's own submissions", async () => {
    const mine = await submit("ada@acme.test", "Mine");
    await submit("bo@other.test", "Not mine");

    const res = await getMyMessages(req("/api/my/messages", { "x-role": "customer", "x-person-email": "Ada@acme.test" }));

    expect(res.status).toBe(200);
    expect((await res.json()).messages).toMatchObject([{ id: mine.messageId, body: "Mine", status: "received" }]);
  });

  it.each([[{ "x-role": "customer" }], [{ "x-role": "pm", "x-person-email": "ada@acme.test" }], [{}]])(
    "refuses callers without a customer identity (%o)",
    async (headers) => {
      const res = await getMyMessages(req("/api/my/messages", headers));
      expect(res.status).toBe(403);
    },
  );
});
