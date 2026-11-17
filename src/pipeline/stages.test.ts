import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss, QUEUES } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { getMessageWithSender } from "@/queries/messages";
import { listRequestsForMessage } from "@/queries/requests";
import { listSuggestions } from "@/queries/suggestions";
import { runExtract, runMatch, type StageDeps } from "./stages";
import { passThroughExtractor, passThroughMatcher } from "./pass-through";
import type { Extractor } from "./types";

async function deps(overrides: Partial<StageDeps> = {}): Promise<StageDeps> {
  return { db: getDb(), queue: bossJobQueue(await getProducerBoss()), extractor: passThroughExtractor, matcher: passThroughMatcher, ...overrides };
}

async function received(body = "Please add CSV export to the reports page.") {
  const d = await deps();
  const { messageId } = await ingestForm(d, { name: "Ada", email: "ada@acme.test", body, idempotencyKey: randomUUID() });
  return messageId;
}

describe("runExtract", () => {
  it("turns the whole message into one request and moves it on to matching", async () => {
    const messageId = await received();

    await runExtract(await deps(), messageId);

    expect((await getMessageWithSender(getDb(), messageId))?.status).toBe("matching");
    expect(await listRequestsForMessage(getDb(), messageId)).toMatchObject([
      {
        title: "Please add CSV export to the reports page.",
        quote: "Please add CSV export to the reports page.",
        suggestionId: null,
      },
    ]);
    const matchJobs = await (await getProducerBoss()).findJobs<{ messageId: string }>(QUEUES.match);
    expect(matchJobs.map((j) => j.data)).toEqual([{ messageId }]);
  });

  it("replaces requests rather than adding to them when it runs again", async () => {
    const messageId = await received();

    await runExtract(await deps(), messageId);
    await runExtract(await deps(), messageId);

    expect(await listRequestsForMessage(getDb(), messageId)).toHaveLength(1);
    expect(await (await getProducerBoss()).findJobs(QUEUES.match)).toHaveLength(1);
  });

  it("writes nothing and doesn't move on when the extractor fails", async () => {
    const messageId = await received();
    const broken: Extractor = { modelId: "broken", extract: async () => { throw new Error("model down"); } };

    await expect(runExtract(await deps({ extractor: broken }), messageId)).rejects.toThrow("model down");

    expect(await listRequestsForMessage(getDb(), messageId)).toEqual([]);
    expect((await getMessageWithSender(getDb(), messageId))?.status).toBe("extracting");
    expect(await (await getProducerBoss()).findJobs(QUEUES.match)).toEqual([]);
  });
});

describe("runMatch", () => {
  it("puts each request in a new suggestion and marks the message done", async () => {
    const messageId = await received();
    await runExtract(await deps(), messageId);

    await runMatch(await deps(), messageId);

    expect((await getMessageWithSender(getDb(), messageId))?.status).toBe("done");
    const suggestions = await listSuggestions(getDb());
    expect(suggestions).toMatchObject([
      { title: "Please add CSV export to the reports page.", createdBy: "model", mentions: 1 },
    ]);
    expect(await listRequestsForMessage(getDb(), messageId)).toMatchObject([
      { suggestionId: suggestions[0].id, assignedBy: "model", matchReason: expect.stringContaining("pass-through") },
    ]);
  });

  it("doesn't create a second suggestion when it runs again", async () => {
    const messageId = await received();
    await runExtract(await deps(), messageId);

    await runMatch(await deps(), messageId);
    await runMatch(await deps(), messageId);

    expect(await listSuggestions(getDb())).toHaveLength(1);
  });
});
