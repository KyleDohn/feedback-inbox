import { afterEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss, QUEUES } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { listMessagesForPerson } from "@/queries/messages";
import { listSuggestions } from "@/queries/suggestions";
import { passThroughExtractor, passThroughMatcher } from "@/pipeline/pass-through";
import { startWorker, type RunningWorker } from "./worker";

let worker: RunningWorker | undefined;
afterEach(async () => {
  await worker?.stop();
  worker = undefined;
});

async function waitFor<T>(read: () => Promise<T>, done: (v: T) => boolean, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > deadline) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe("queues", () => {
  it("keep one job per stage and message, however many times it's enqueued", async () => {
    const queue = bossJobQueue(await getProducerBoss());
    const messageId = randomUUID();

    const first = await getDb().transaction((tx) => queue.enqueue(tx, QUEUES.extract, { messageId }));
    const second = await getDb().transaction((tx) => queue.enqueue(tx, QUEUES.extract, { messageId }));

    expect([first, second]).toEqual([true, false]);
    expect(await (await getProducerBoss()).findJobs(QUEUES.extract)).toHaveLength(1);
  });
});

describe("worker", () => {
  it("takes a form submission through to done with a new suggestion", async () => {
    worker = await startWorker({
      databaseUrl: process.env.DATABASE_URL!,
      extractor: passThroughExtractor,
      matcher: passThroughMatcher,
      pollingIntervalSeconds: 0.5,
    });
    const queue = bossJobQueue(await getProducerBoss());
    await ingestForm(
      { db: getDb(), queue },
      { name: "Ada", email: "ada@acme.test", body: "Dark mode, please.", idempotencyKey: randomUUID() },
    );

    const mine = await waitFor(
      () => listMessagesForPerson(getDb(), "ada@acme.test"),
      (rows) => rows[0]?.status === "done",
    );

    expect(mine.map((m) => m.status)).toEqual(["done"]);
    expect(await listSuggestions(getDb())).toMatchObject([{ title: "Dark mode, please.", mentions: 1 }]);
  });
});
