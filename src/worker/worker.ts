import { PgBoss } from "pg-boss";
import { createDb } from "@/db/client";
import { QUEUES, ensureQueues, type StageJob } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { runExtract, runMatch, type StageDeps } from "@/pipeline/stages";
import type { Extractor, Matcher } from "@/pipeline/types";

export type WorkerOptions = {
  databaseUrl: string;
  extractor: Extractor;
  matcher: Matcher;
  pollingIntervalSeconds?: number;
  extractConcurrency?: number;
};

export type RunningWorker = { stop(): Promise<void> };

/** Starts pg-boss and the stage handlers. Logs carry IDs, timings and error names only. */
export async function startWorker(opts: WorkerOptions): Promise<RunningWorker> {
  const { db, pool } = createDb(opts.databaseUrl);
  const boss = new PgBoss({ connectionString: opts.databaseUrl });
  boss.on("error", (err) => console.error("[worker] boss error", { name: err.name }));
  await boss.start();
  await ensureQueues(boss);

  const deps: StageDeps = { db, queue: bossJobQueue(boss), extractor: opts.extractor, matcher: opts.matcher };
  const polling = { pollingIntervalSeconds: opts.pollingIntervalSeconds ?? 1 };

  await boss.work<StageJob>(
    QUEUES.extract,
    { ...polling, localConcurrency: opts.extractConcurrency ?? 4 },
    async ([job]) => timed("extract", job.data.messageId, () => runExtract(deps, job.data.messageId)),
  );
  // One match at a time, so two duplicates arriving together can't each create a bucket (D-017).
  await boss.work<StageJob>(
    QUEUES.match,
    { ...polling, localConcurrency: 1, batchSize: 1 },
    async ([job]) => timed("match", job.data.messageId, () => runMatch(deps, job.data.messageId)),
  );

  return {
    async stop() {
      await boss.stop({ graceful: true, timeout: 5_000 });
      await pool.end();
    },
  };
}

async function timed(stage: string, messageId: string, run: () => Promise<void>): Promise<void> {
  const started = Date.now();
  try {
    await run();
    console.log(`[worker] ${stage} ok`, { messageId, ms: Date.now() - started });
  } catch (err) {
    console.error(`[worker] ${stage} failed`, { messageId, ms: Date.now() - started, error: (err as Error).name });
    throw err;
  }
}
