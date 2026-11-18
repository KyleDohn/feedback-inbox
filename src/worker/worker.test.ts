import { afterEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss, QUEUES } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { getMessageWithSender, listMessagesForPerson } from "@/queries/messages";
import { listSuggestions } from "@/queries/suggestions";
import { retryMessage } from "@/pipeline/recovery";
import { createHaikuExtractor } from "@/pipeline/haiku-extractor";
import { ModelAnswerError } from "@/pipeline/errors";
import type { Extractor } from "@/pipeline/types";
import { APIError } from "@anthropic-ai/sdk";
import { fakeClaude, fakeEmbedder, fakeMatcher, wholeBodyExtractor } from "../../test/fakes";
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
      matcher: fakeMatcher().matcher,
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

  it("puts two duplicate messages submitted together into one suggestion", async () => {
    // An unrelated bucket first, so both duplicates go to the (slow) matcher. If matching ran in
    // parallel, both would see only this bucket and each create their own.
    const queue = bossJobQueue(await getProducerBoss());
    const ingest = (email: string, body: string) =>
      ingestForm({ db: getDb(), queue }, { name: "Someone", email, body, idempotencyKey: randomUUID() });
    const { matcher } = fakeMatcher((request, candidates) => {
      const same = candidates.find((c) => c.title === request.title);
      return same
        ? { decision: "existing", suggestionId: same.suggestionId, reason: "same ask" }
        : { decision: "new", newTitle: request.title, reason: "new ask" };
    });
    const slow: typeof matcher = {
      modelId: matcher.modelId,
      match: async (request, candidates) => {
        await new Promise((r) => setTimeout(r, 300));
        return matcher.match(request, candidates);
      },
    };
    worker = await startWorker({
      databaseUrl: process.env.DATABASE_URL!,
      extractor: wholeBodyExtractor,
      embedder: fakeEmbedder,
      matcher: slow,
      pollingIntervalSeconds: 0.5,
    });
    await ingest("zed@acme.test", "Add dark mode");
    await waitFor(() => listSuggestions(getDb()), (s) => s.length === 1);

    await Promise.all([ingest("ada@acme.test", "Export reports to CSV"), ingest("bo@globex.test", "Export reports to CSV")]);
    const suggestions = await waitFor(
      () => listSuggestions(getDb()),
      (s) => s.some((x) => x.mentions === 2),
    );

    expect(suggestions.map((s) => [s.title, s.mentions]).sort()).toEqual([
      ["Add dark mode", 1],
      ["Export reports to CSV", 2],
    ]);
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
      matcher: fakeMatcher().matcher,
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
      matcher: fakeMatcher().matcher,
      pollingIntervalSeconds: 0.5,
    });
    await submitSecret();

    await waitFor(async () => lines, (l) => l.some((args) => args[0] === "[worker] extract failed"));

    expect(JSON.stringify(lines)).not.toContain(SECRET);
    expect(lines).toContainEqual(["[worker] extract failed", expect.objectContaining({ error: "Error" })]);
  });
});

describe("worker failures", () => {
  const unavailable = () => APIError.generate(503, { type: "error", error: { type: "api_error", message: "down" } }, "down", new Headers());

  /** An extractor that throws `fail()` while `failing` is true, then extracts the whole body. */
  function flakyExtractor(fail: () => unknown) {
    const state = { failing: true, calls: 0 };
    const extractor: Extractor = {
      modelId: "test/flaky",
      async extract(cleanBody) {
        state.calls++;
        if (state.failing) throw fail();
        return wholeBodyExtractor.extract(cleanBody);
      },
    };
    return { extractor, state };
  }

  async function start(extractor: Extractor) {
    worker = await startWorker({
      databaseUrl: process.env.DATABASE_URL!,
      extractor,
      embedder: fakeEmbedder,
      matcher: fakeMatcher().matcher,
      pollingIntervalSeconds: 0.5,
      retry: { delaySeconds: 1, backoff: false },
    });
  }

  async function submit() {
    const queue = bossJobQueue(await getProducerBoss());
    const { messageId } = await ingestForm(
      { db: getDb(), queue },
      { name: "Ada", email: "ada@acme.test", body: "Dark mode, please.", idempotencyKey: randomUUID() },
    );
    return messageId;
  }

  const message = (id: string) => getMessageWithSender(getDb(), id);

  it("retries a retryable failure, then fails the message with its code after 3 attempts", async () => {
    const { extractor, state } = flakyExtractor(unavailable);
    await start(extractor);
    const id = await submit();

    const msg = await waitFor(() => message(id), (m) => m?.status === "failed", 15_000);

    expect(msg).toMatchObject({ status: "failed", errorCode: "model_unavailable", attempts: 3 });
    expect(state.calls).toBe(3);
  });

  it("fails a non-retryable failure on the first attempt", async () => {
    const { extractor, state } = flakyExtractor(() => new ModelAnswerError("model_refusal"));
    await start(extractor);
    const id = await submit();

    const msg = await waitFor(() => message(id), (m) => m?.status === "failed");

    expect(msg).toMatchObject({ status: "failed", errorCode: "model_refusal", attempts: 1 });
    expect(state.calls).toBe(1);
  });

  it("takes a failed message to done with Retry once the fault is cleared", async () => {
    const { extractor, state } = flakyExtractor(() => new ModelAnswerError("model_refusal"));
    await start(extractor);
    const id = await submit();
    await waitFor(() => message(id), (m) => m?.status === "failed");

    state.failing = false;
    await retryMessage({ db: getDb(), queue: bossJobQueue(await getProducerBoss()) }, id);

    const msg = await waitFor(() => message(id), (m) => m?.status === "done");
    expect(msg).toMatchObject({ status: "done", errorCode: null });
    expect(await listSuggestions(getDb())).toMatchObject([{ title: "Dark mode, please.", mentions: 1 }]);
  });
});
