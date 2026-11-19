import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { ingestForm } from "@/ingest/ingest-form";
import { ingestEmail } from "@/ingest/ingest-email";
import { readFileSync } from "node:fs";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { fakeEmbedder, fakeMatcher, wholeBodyExtractor } from "../../../test/fakes";
import { runExtract, runMatch } from "@/pipeline/stages";
import { GET as getSuggestions } from "./suggestions/route";
import { GET as getSuggestion } from "./suggestions/[id]/route";
import { GET as getNearest } from "./suggestions/nearest/route";
import { GET as getMyMessages } from "./my/messages/route";
import { GET as getNoRequests } from "./no-requests/route";
import { eq } from "drizzle-orm";
import { messages, requests, suggestions } from "@/db/schema";
import type { Extractor } from "@/pipeline/types";

function req(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://test${path}`, { headers });
}

async function submit(email: string, body: string) {
  const queue = bossJobQueue(await getProducerBoss());
  return ingestForm({ db: getDb(), queue }, { name: "Someone", email, body, idempotencyKey: randomUUID() });
}

// Every request starts its own suggestion, so each processed message is its own row.
const alwaysNew = fakeMatcher((r) => ({ decision: "new", newTitle: r.title, reason: "a new ask" })).matcher;

async function processed(email: string, body: string) {
  const { messageId } = await submit(email, body);
  const deps = { db: getDb(), queue: bossJobQueue(await getProducerBoss()), extractor: wholeBodyExtractor, embedder: fakeEmbedder, matcher: alwaysNew };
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
  it("lists suggestions with their rank counts", async () => {
    await processed("ada@acme.test", "Dark mode, please.");

    const res = await getSuggestions(req("/api/suggestions", { "x-role": "pm" }));

    expect(res.status).toBe(200);
    expect((await res.json()).suggestions).toMatchObject([
      { title: "Dark mode, please.", people: 1, orgs: 1, mentions: 1, status: "open", createdBy: "model", reviewedAt: null },
    ]);
  });

  it("sorts by the requested order", async () => {
    await processed("ada@acme.test", "Dark mode, please.");
    await processed("bo@globex.test", "Export to CSV.");

    const res = await getSuggestions(req("/api/suggestions?sort=newest", { "x-role": "pm" }));

    expect((await res.json()).suggestions.map((s: { title: string }) => s.title)).toEqual(["Export to CSV.", "Dark mode, please."]);
  });

  it("refuses an unknown sort", async () => {
    const res = await getSuggestions(req("/api/suggestions?sort=votes", { "x-role": "pm" }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "validation", fields: { sort: "must be one of people, orgs, mentions, newest" } });
  });
});

describe("GET /api/suggestions/:id", () => {
  const get = (id: string, headers: Record<string, string> = { "x-role": "pm" }) =>
    getSuggestion(req(`/api/suggestions/${id}`, headers), { params: Promise.resolve({ id }) });

  it.each([[{}], [{ "x-role": "sales" }], [{ "x-role": "customer", "x-person-email": "ada@acme.test" }]])(
    "refuses anyone but the PM (%o)",
    async (headers) => {
      expect((await get(randomUUID(), headers)).status).toBe(403);
    },
  );

  it.each([["an unknown id", randomUUID()], ["a malformed id", "not-a-uuid"]])("answers 404 for %s", async (_, id) => {
    const res = await get(id);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("shows the suggestion with each request's title, quote and match reason", async () => {
    await processed("ada@acme.test", "Dark mode, please.");
    const [listed] = (await (await getSuggestions(req("/api/suggestions", { "x-role": "pm" }))).json()).suggestions;

    const res = await get(listed.id);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      suggestion: { id: listed.id, title: "Dark mode, please.", people: 1, orgs: 1, mentions: 1 },
      requests: [
        { title: "Dark mode, please.", quote: "Dark mode, please.", matchReason: expect.any(String), assignedBy: "model" },
      ],
    });
  });

  it("adds each request's sender, org (none for free-mail), channel and the message's received date", async () => {
    const work = await processed("ada@acme.test", "Dark mode, please.");
    const personal = await processed("bo@gmail.com", "Also dark mode.");
    const receivedAt = new Date("2026-11-01T09:00:00Z");
    await getDb().update(messages).set({ receivedAt }).where(eq(messages.id, work));
    const [placed] = await getDb().select().from(requests).where(eq(requests.messageId, work));
    await getDb().update(requests).set({ suggestionId: placed.suggestionId }).where(eq(requests.messageId, personal));

    const body = await (await get(placed.suggestionId!)).json();

    expect(body.requests).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ senderName: "Someone", org: "acme.test", channel: "form", receivedAt: receivedAt.toISOString() }),
        expect.objectContaining({ senderName: "Someone", org: null, channel: "form" }),
      ]),
    );
  });
});

/** A unit vector along the given axes, so tests control nearness exactly. */
function axes(...dims: number[]): number[] {
  const v = Array.from({ length: 384 }, (_, i) => (dims.includes(i) ? 1 : 0));
  const norm = Math.hypot(...v);
  return v.map((x) => x / norm);
}

/** A suggestion holding one request per embedding. Returns the suggestion id and its request ids. */
async function bucketWith(title: string, ...embeddings: number[][]) {
  const [s] = await getDb().insert(suggestions).values({ title, createdBy: "model" }).returning({ id: suggestions.id });
  const { messageId } = await submit("ada@acme.test", title);
  const ids: string[] = [];
  for (const embedding of embeddings) {
    const [r] = await getDb()
      .insert(requests)
      .values({ messageId, suggestionId: s.id, title, summary: title, quote: title, embedding, assignedBy: "model" })
      .returning({ id: requests.id });
    ids.push(r.id);
  }
  return { id: s.id, requestIds: ids };
}

describe("GET /api/suggestions/nearest", () => {
  const nearest = (ids: string[], headers: Record<string, string> = { "x-role": "pm" }) =>
    getNearest(req(`/api/suggestions/nearest?${ids.map((id) => `request_ids=${id}`).join("&")}`, headers));

  it.each([[{}], [{ "x-role": "sales" }], [{ "x-role": "customer", "x-person-email": "ada@acme.test" }]])(
    "refuses anyone but the PM (%o)",
    async (headers) => {
      expect((await nearest([randomUUID()], headers)).status).toBe(403);
    },
  );

  it("refuses a missing or malformed request id", async () => {
    expect((await nearest([])).status).toBe(400);
    expect((await nearest(["nope"])).status).toBe(400);
  });

  it("ranks suggestions by nearness to the selection's average, leaving out the ones it's already in", async () => {
    const own = await bucketWith("own", axes(0), axes(1));
    const far = await bucketWith("far", axes(5));
    const half = await bucketWith("half", axes(0));
    const both = await bucketWith("both", axes(0, 1));

    const res = await nearest(own.requestIds);

    expect(res.status).toBe(200);
    expect((await res.json()).suggestions).toEqual([
      { id: both.id, title: "both" },
      { id: half.id, title: "half" },
      { id: far.id, title: "far" },
    ]);
  });

  it("returns at most 5", async () => {
    const own = await bucketWith("own", axes(0));
    for (let i = 1; i <= 7; i++) await bucketWith(`s${i}`, axes(i));

    expect((await (await nearest(own.requestIds)).json()).suggestions).toHaveLength(5);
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
  const deps = { db: getDb(), queue: bossJobQueue(await getProducerBoss()), extractor: nothingFound, embedder: fakeEmbedder, matcher: fakeMatcher().matcher };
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
