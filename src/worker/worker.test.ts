import { afterEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss, QUEUES } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { listMessagesForPerson } from "@/queries/messages";
import { listSuggestions } from "@/queries/suggestions";
import { passThroughMatcher } from "@/pipeline/pass-through";
import { createHaikuExtractor } from "@/pipeline/haiku-extractor";
import { fakeClaude, fakeEmbedder, wholeBodyExtractor } from "../../test/fakes";
import { startWorker, type RunningWorker } from "./worker";

let worker: RunningWorker | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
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
      extractor: wholeBodyExtractor,
      embedder: fakeEmbedder,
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

describe("worker logs", () => {
  const SECRET = "zebra-papaya-4471";

  function captureConsole() {
    const lines: unknown[][] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { lines.push(args); });
    }
    return lines;
  }

  async function submitSecret() {
    const queue = bossJobQueue(await getProducerBoss());
    await ingestForm(
      { db: getDb(), queue },
      { name: "Ada", email: "ada@acme.test", body: `Please add ${SECRET} export.`, idempotencyKey: randomUUID() },
    );
  }

  it("carry IDs, counts and tokens, but never message or model text", async () => {
    const lines = captureConsole();
    const claude = fakeClaude({
      parsed_output: { requests: [{ title: `Add ${SECRET}`, summary: `Wants ${SECRET}.`, quote: `add ${SECRET} export` }], no_request_reason: null },
      usage: { input_tokens: 812, output_tokens: 64 },
    });
    worker = await startWorker({
      databaseUrl: process.env.DATABASE_URL!,
      extractor: createHaikuExtractor(claude.client),
      embedder: fakeEmbedder,
      matcher: passThroughMatcher,
      pollingIntervalSeconds: 0.5,
    });
    await submitSecret();

    await waitFor(() => listMessagesForPerson(getDb(), "ada@acme.test"), (rows) => rows[0]?.status === "done");

    expect(JSON.stringify(lines)).not.toContain(SECRET);
    expect(lines).toContainEqual([
      "[worker] extract ok",
      expect.objectContaining({ messageId: expect.any(String), status: "matching", requestCount: 1, inputTokens: 812, outputTokens: 64 }),
    ]);
  });

  it("don't carry the text of an error that quotes the message", async () => {
    const lines = captureConsole();
    worker = await startWorker({
      databaseUrl: process.env.DATABASE_URL!,
      extractor: { modelId: "test/broken", extract: async () => { throw new Error(`could not read: ${SECRET}`); } },
      embedder: fakeEmbedder,
      matcher: passThroughMatcher,
      pollingIntervalSeconds: 0.5,
    });
    await submitSecret();

    await waitFor(async () => lines, (l) => l.some((args) => args[0] === "[worker] extract failed"));

    expect(JSON.stringify(lines)).not.toContain(SECRET);
    expect(lines).toContainEqual(["[worker] extract failed", expect.objectContaining({ error: "Error" })]);
  });
});
