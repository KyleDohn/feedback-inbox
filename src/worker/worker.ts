import { PgBoss, type JobWithMetadata } from "pg-boss";
import { createDb } from "@/db/client";
import { errorFields, logError, logInfo, type LogFields } from "@/log";
import { DEAD_LETTER_QUEUE, DEFAULT_RETRY, QUEUES, ensureQueues, type RetryPolicy, type StageJob } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { markStalled, recordFailure, sweepStuck } from "@/pipeline/recovery";
import { runExtract, runMatch, type StageDeps } from "@/pipeline/stages";
import type { Embedder, Extractor, Matcher } from "@/pipeline/types";

export type WorkerOptions = {
  databaseUrl: string;
  extractor: Extractor;
  embedder: Embedder;
  matcher: Matcher;
  pollingIntervalSeconds?: number;
  extractConcurrency?: number;
  /** Tests shorten the delay. Defaults to `DEFAULT_RETRY`. */
  retry?: Partial<RetryPolicy>;
};

export type RunningWorker = { stop(): Promise<void> };

/** Starts pg-boss and the stage handlers. Logs carry IDs, statuses, timings, token counts and error names only. */
export async function startWorker(opts: WorkerOptions): Promise<RunningWorker> {
  const { db, pool } = createDb(opts.databaseUrl);
  // Check for lapsed heartbeats every 10s (both default to 60s), so a dead worker's job retries in
  // about 10–20s instead of a minute or more.
  const boss = new PgBoss({ connectionString: opts.databaseUrl, superviseIntervalSeconds: 10, monitorIntervalSeconds: 10 });
  boss.on("error", (err) => logError("[worker] boss error", errorFields(err)));
  await boss.start();
  await ensureQueues(boss, { ...DEFAULT_RETRY, ...opts.retry });

  const deps: StageDeps = {
    db,
    queue: bossJobQueue(boss),
    extractor: opts.extractor,
    embedder: opts.embedder,
    matcher: opts.matcher,
  };
  const pollingIntervalSeconds = opts.pollingIntervalSeconds ?? 1;

  /**
   * Runs one stage attempt. A failure is recorded on the message. A message that has now failed
   * (non-retryable, or out of attempts) completes the job, and anything else rethrows for a retry.
   */
  const attempt = async (stage: string, job: JobWithMetadata<StageJob>, run: () => Promise<LogFields>) => {
    const { messageId } = job.data;
    try {
      await timed(stage, messageId, run);
    } catch (err) {
      const outcome = await recordFailure(db, messageId, err, job.retryCount >= job.retryLimit);
      logError(`[worker] ${stage} ${outcome.failed ? "gave up" : "will retry"}`, {
        messageId,
        errorCode: outcome.code,
        retryable: outcome.retryable,
        attempt: job.retryCount + 1,
      });
      if (!outcome.failed) throw err;
    }
  };

  await boss.work(
    QUEUES.extract,
    { pollingIntervalSeconds, includeMetadata: true, localConcurrency: opts.extractConcurrency ?? 4 },
    async ([job]: JobWithMetadata<StageJob>[]) =>
      attempt("extract", job, async () => {
        const outcome = await runExtract(deps, job.data.messageId);
        return {
          status: outcome.status,
          requestCount: outcome.requestCount,
          inputTokens: outcome.usage?.inputTokens,
          outputTokens: outcome.usage?.outputTokens,
        };
      }),
  );
  // One match at a time, so two duplicates arriving together can't each create a bucket (D-017).
  await boss.work(
    QUEUES.match,
    { pollingIntervalSeconds, includeMetadata: true, localConcurrency: 1, batchSize: 1 },
    async ([job]: JobWithMetadata<StageJob>[]) =>
      attempt("match", job, async () => {
        const outcome = await runMatch(deps, job.data.messageId);
        return {
          joined: outcome.joined,
          created: outcome.created,
          createdWithoutModel: outcome.createdWithoutModel,
          inputTokens: outcome.usage.inputTokens,
          outputTokens: outcome.usage.outputTokens,
        };
      }),
  );

  // A stage job whose last attempt never reached its handler (the worker died) lands here.
  await boss.work<StageJob>(DEAD_LETTER_QUEUE, { pollingIntervalSeconds }, async ([job]) => {
    if (await markStalled(db, job.data.messageId)) {
      logError("[worker] message stalled", { messageId: job.data.messageId, errorCode: "stalled" });
    }
  });

  const swept = await sweepStuck(deps);
  logInfo("[worker] startup sweep", { extract: swept.extract, match: swept.match });

  return {
    async stop() {
      await boss.stop({ graceful: true, timeout: 5_000 });
      await pool.end();
    },
  };
}

async function timed(stage: string, messageId: string, run: () => Promise<LogFields>): Promise<void> {
  const started = Date.now();
  try {
    const fields = await run();
    logInfo(`[worker] ${stage} ok`, { messageId, ms: Date.now() - started, ...fields });
  } catch (err) {
    logError(`[worker] ${stage} failed`, { messageId, ms: Date.now() - started, ...errorFields(err) });
    throw err;
  }
}
