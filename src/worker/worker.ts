import { PgBoss } from "pg-boss";
import { createDb } from "@/db/client";
import { errorFields, logError, logInfo, type LogFields } from "@/log";
import { QUEUES, ensureQueues, type StageJob } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { runExtract, runMatch, type StageDeps } from "@/pipeline/stages";
import type { Embedder, Extractor, Matcher } from "@/pipeline/types";

export type WorkerOptions = {
  databaseUrl: string;
  extractor: Extractor;
  embedder: Embedder;
  matcher: Matcher;
  pollingIntervalSeconds?: number;
  extractConcurrency?: number;
};

export type RunningWorker = { stop(): Promise<void> };

/** Starts pg-boss and the stage handlers. Logs carry IDs, statuses, timings, token counts and error names only. */
export async function startWorker(opts: WorkerOptions): Promise<RunningWorker> {
  const { db, pool } = createDb(opts.databaseUrl);
  const boss = new PgBoss({ connectionString: opts.databaseUrl });
  boss.on("error", (err) => logError("[worker] boss error", errorFields(err)));
  await boss.start();
  await ensureQueues(boss);

  const deps: StageDeps = {
    db,
    queue: bossJobQueue(boss),
    extractor: opts.extractor,
    embedder: opts.embedder,
    matcher: opts.matcher,
  };
  const polling = { pollingIntervalSeconds: opts.pollingIntervalSeconds ?? 1 };

  await boss.work<StageJob>(
    QUEUES.extract,
    { ...polling, localConcurrency: opts.extractConcurrency ?? 4 },
    async ([job]) =>
      timed("extract", job.data.messageId, async () => {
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
  await boss.work<StageJob>(
    QUEUES.match,
    { ...polling, localConcurrency: 1, batchSize: 1 },
    async ([job]) => timed("match", job.data.messageId, async () => (await runMatch(deps, job.data.messageId), {})),
  );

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
