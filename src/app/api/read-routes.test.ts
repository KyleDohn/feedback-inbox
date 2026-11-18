import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { ingestForm } from "@/ingest/ingest-form";
import { ingestEmail } from "@/ingest/ingest-email";
import { readFileSync } from "node:fs";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { passThroughMatcher } from "@/pipeline/pass-through";
import { fakeEmbedder, wholeBodyExtractor } from "../../../test/fakes";
import { runExtract, runMatch } from "@/pipeline/stages";
import { GET as getSuggestions } from "./suggestions/route";
import { GET as getMyMessages } from "./my/messages/route";
import { GET as getNoRequests } from "./no-requests/route";
import { eq } from "drizzle-orm";
import { messages } from "@/db/schema";
import type { Extractor } from "@/pipeline/types";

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
  it("previews an email by its subject, never its raw headers", async () => {
    const queue = bossJobQueue(await getProducerBoss());
    await ingestEmail({ db: getDb(), queue }, readFileSync("fixtures/email/single-ask.eml", "utf8"));

    const res = await getMyMessages(req("/api/my/messages", { "x-role": "customer", "x-person-email": "ada@acme.test" }));

    const body = await res.json();
    expect(body.messages).toMatchObject([{ source: "email", preview: "CSV export?" }]);
    expect(JSON.stringify(body)).not.toContain("Message-ID");
  });

  it("returns only the caller's own submissions", async () => {
    const mine = await submit("ada@acme.test", "Mine");
    await submit("bo@other.test", "Not mine");

    const res = await getMyMessages(req("/api/my/messages", { "x-role": "customer", "x-person-email": "Ada@acme.test" }));

    expect(res.status).toBe(200);
    expect((await res.json()).messages).toMatchObject([{ id: mine.messageId, preview: "Mine", status: "received" }]);
  });

  it("shows a failed message as delayed, without its error code", async () => {
    const { messageId } = await submit("ada@acme.test", "Mine");
    await getDb().update(messages).set({ status: "failed", errorCode: "auth" }).where(eq(messages.id, messageId));

    const res = await getMyMessages(req("/api/my/messages", { "x-role": "customer", "x-person-email": "ada@acme.test" }));

    const body = await res.json();
    expect(body.messages).toMatchObject([{ id: messageId, status: "delayed" }]);
    expect(JSON.stringify(body)).not.toMatch(/failed|auth|error/i);
  });

  it.each([[{ "x-role": "customer" }], [{ "x-role": "pm", "x-person-email": "ada@acme.test" }], [{}]])(
    "refuses callers without a customer identity (%o)",
    async (headers) => {
      const res = await getMyMessages(req("/api/my/messages", headers));
      expect(res.status).toBe(403);
    },
  );
});

const nothingFound: Extractor = {
  modelId: "test/nothing",
  async extract() {
    return { requests: [], noRequestReason: "A thank-you note with no request.", usage: { inputTokens: 0, outputTokens: 0 } };
  },
};

async function noRequest(email: string, body: string, daysAgo = 0) {
  const { messageId } = await submit(email, body);
  const deps = { db: getDb(), queue: bossJobQueue(await getProducerBoss()), extractor: nothingFound, embedder: fakeEmbedder, matcher: passThroughMatcher };
  await runExtract(deps, messageId);
  if (daysAgo > 0) {
    await getDb().update(messages).set({ receivedAt: new Date(Date.now() - daysAgo * 86_400_000) }).where(eq(messages.id, messageId));
  }
  return messageId;
}

describe("GET /api/no-requests", () => {
  it.each([[{}], [{ "x-role": "sales" }], [{ "x-role": "customer", "x-person-email": "ada@acme.test" }]])(
    "refuses anyone but the PM (%o)",
    async (headers) => {
      const res = await getNoRequests(req("/api/no-requests", headers));
      expect(res.status).toBe(403);
    },
  );

  it("counts and lists only the no-request messages from the last 7 days, newest first", async () => {
    const older = await noRequest("ada@acme.test", "Thanks!  Call +1 415 555 0132", 2);
    const newer = await noRequest("bo@gmail.com", "Cheers, team");
    await noRequest("cy@acme.test", "Thanks again", 8);
    await processed("di@acme.test", "Dark mode, please.");

    const res = await getNoRequests(req("/api/no-requests", { "x-role": "pm" }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.count).toBe(2);
    expect(body.messages).toMatchObject([
      { id: newer, source: "form", reason: "A thank-you note with no request.", cleanBody: "Cheers, team", sender: { email: "bo@gmail.com" }, org: null },
      { id: older, cleanBody: "Thanks! Call [phone]", sender: { email: "ada@acme.test" }, org: { domain: "acme.test" } },
    ]);
  });
});
