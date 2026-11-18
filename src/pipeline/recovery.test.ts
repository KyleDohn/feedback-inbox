import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { messages, type MessageStatus } from "@/db/schema";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss, QUEUES } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { getMessageWithSender } from "@/queries/messages";
import { fakeEmbedder, wholeBodyExtractor } from "../../test/fakes";
import { passThroughMatcher } from "./pass-through";
import { markStalled, retryMessage, sweepStuck } from "./recovery";
import { runExtract, type StageDeps } from "./stages";

async function deps(): Promise<StageDeps> {
  return {
    db: getDb(),
    queue: bossJobQueue(await getProducerBoss()),
    extractor: wholeBodyExtractor,
    embedder: fakeEmbedder,
    matcher: passThroughMatcher,
  };
}

/** Arranges a message in `status`, optionally past extraction, with no jobs queued. */
async function arrange(status: MessageStatus, { extracted = false, errorCode = "model_unavailable" } = {}) {
  const d = await deps();
  const { messageId } = await ingestForm(d, { name: "Ada", email: "ada@acme.test", body: "Dark mode, please.", idempotencyKey: randomUUID() });
  if (extracted) await runExtract(d, messageId);
  await getDb().update(messages).set({ status, errorCode: status === "failed" ? errorCode : null }).where(eq(messages.id, messageId));
  await getDb().execute(sql`DELETE FROM pgboss.job`);
  return messageId;
}

const jobs = async (stage: (typeof QUEUES)[keyof typeof QUEUES]) =>
  (await (await getProducerBoss()).findJobs<{ messageId: string }>(stage)).map((j) => j.data.messageId);

describe("retryMessage", () => {
  it("sends a message that failed before extraction back to extract", async () => {
    const id = await arrange("failed");

    const result = await retryMessage(await deps(), id);

    expect(result).toEqual({ outcome: "retried", status: "received" });
    expect(await getMessageWithSender(getDb(), id)).toMatchObject({ status: "received", errorCode: null });
    expect(await jobs(QUEUES.extract)).toEqual([id]);
    expect(await jobs(QUEUES.match)).toEqual([]);
  });

  it("sends a message that failed during matching back to match, keeping its requests", async () => {
    const id = await arrange("failed", { extracted: true });

    const result = await retryMessage(await deps(), id);

    expect(result).toEqual({ outcome: "retried", status: "matching" });
    expect(await getMessageWithSender(getDb(), id)).toMatchObject({ status: "matching", errorCode: null });
    expect(await jobs(QUEUES.match)).toEqual([id]);
    expect(await jobs(QUEUES.extract)).toEqual([]);
  });

  it("enqueues one job when retried twice in a row", async () => {
    const id = await arrange("failed");

    const results = await Promise.all([retryMessage(await deps(), id), retryMessage(await deps(), id)]);

    expect(results.map((r) => r.outcome).sort()).toEqual(["not_failed", "retried"]);
    expect(await jobs(QUEUES.extract)).toEqual([id]);
  });

  it.each<MessageStatus>(["done", "no_request", "extracting"])("leaves a %s message alone", async (status) => {
    const id = await arrange(status);

    const result = await retryMessage(await deps(), id);

    expect(result).toEqual({ outcome: "not_failed", status });
    expect(await jobs(QUEUES.extract)).toEqual([]);
  });

  it("reports a message that doesn't exist", async () => {
    expect(await retryMessage(await deps(), randomUUID())).toEqual({ outcome: "missing" });
  });
});

describe("sweepStuck", () => {
  const MINUTE = 60_000;
  const age = (id: string, ms: number) =>
    getDb().update(messages).set({ updatedAt: new Date(Date.now() - ms) }).where(eq(messages.id, id));

  it("re-enqueues messages stuck in flight to the stage they need", async () => {
    const received = await arrange("received");
    const extracting = await arrange("extracting");
    const matching = await arrange("matching", { extracted: true });
    for (const id of [received, extracting, matching]) await age(id, 3 * MINUTE);

    const swept = await sweepStuck(await deps(), { olderThanMs: 2 * MINUTE });

    expect(swept).toEqual({ extract: 2, match: 1 });
    expect((await jobs(QUEUES.extract)).sort()).toEqual([received, extracting].sort());
    expect(await jobs(QUEUES.match)).toEqual([matching]);
  });

  it("leaves recent messages and finished or failed ones alone", async () => {
    const recent = await arrange("extracting");
    await age(recent, 30_000);
    for (const status of ["done", "no_request", "failed"] as const) await age(await arrange(status), 3 * MINUTE);

    const swept = await sweepStuck(await deps(), { olderThanMs: 2 * MINUTE });

    expect(swept).toEqual({ extract: 0, match: 0 });
    expect(await jobs(QUEUES.extract)).toEqual([]);
    expect(await jobs(QUEUES.match)).toEqual([]);
  });
});

describe("markStalled", () => {
  it.each<MessageStatus>(["received", "extracting", "matching"])("fails a %s message as stalled", async (status) => {
    const id = await arrange(status);

    await markStalled(getDb(), id);

    expect(await getMessageWithSender(getDb(), id)).toMatchObject({ status: "failed", errorCode: "stalled" });
  });

  it.each<MessageStatus>(["done", "no_request", "failed"])("leaves a %s message alone", async (status) => {
    const id = await arrange(status);

    await markStalled(getDb(), id);

    expect(await getMessageWithSender(getDb(), id)).toMatchObject({ status, errorCode: status === "failed" ? "model_unavailable" : null });
  });
});
