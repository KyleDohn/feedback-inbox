import { PgBoss } from "pg-boss";
import { databaseUrl } from "@/db/client";

export const QUEUES = { extract: "extract", match: "match" } as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Where a stage job lands when its last attempt never reached the handler (a dead worker). */
export const DEAD_LETTER_QUEUE = "dead_letter";

/** How stage jobs retry. pg-boss is the only retry layer (the Claude client has `maxRetries: 0`). */
export type RetryPolicy = { limit: number; delaySeconds: number; backoff: boolean; delayMaxSeconds: number };

/** 3 attempts in total, waiting about 5s, then 10s (D-052). */
export const DEFAULT_RETRY: RetryPolicy = { limit: 2, delaySeconds: 5, backoff: true, delayMaxSeconds: 60 };

/** A live worker refreshes its jobs' heartbeat. A dead one's jobs are retried after this long. */
const HEARTBEAT_SECONDS = 10;

export type StageJob = { messageId: string };

/** The idempotency key for a stage job (PRD idempotency table). */
export function singletonKey(stage: QueueName, messageId: string): string {
  return `${stage}:${messageId}`;
}

/**
 * Creates the queues and applies the retry policy, heartbeat and dead-letter queue to the
 * stage queues, including ones created by an earlier version. `exclusive` allows one
 * queued-or-active job per singletonKey. pg-boss ignores singletonKey on the default
 * `standard` policy.
 */
export async function ensureQueues(boss: PgBoss, retry: RetryPolicy = DEFAULT_RETRY): Promise<void> {
  if (!(await boss.getQueue(DEAD_LETTER_QUEUE))) await boss.createQueue(DEAD_LETTER_QUEUE);
  for (const name of Object.values(QUEUES)) {
    if (!(await boss.getQueue(name))) {
      await boss.createQueue(name, { policy: "exclusive" });
    }
    await boss.updateQueue(name, {
      retryLimit: retry.limit,
      retryDelay: retry.delaySeconds,
      retryBackoff: retry.backoff,
      retryDelayMax: retry.backoff ? retry.delayMaxSeconds : null,
      heartbeatSeconds: HEARTBEAT_SECONDS,
      deadLetter: DEAD_LETTER_QUEUE,
    });
  }
}

/** A started pg-boss for producers (the web app): no maintenance or cron work. */
export async function startProducerBoss(url = databaseUrl()): Promise<PgBoss> {
  const boss = new PgBoss({ connectionString: url, supervise: false, schedule: false, migrate: false, max: 3 });
  boss.on("error", (err) => console.error("[boss] error", { code: (err as { code?: string }).code }));
  await boss.start();
  return boss;
}

const globalForBoss = globalThis as unknown as { __inboxBoss?: Promise<PgBoss> };

export function getProducerBoss(): Promise<PgBoss> {
  globalForBoss.__inboxBoss ??= startProducerBoss();
  return globalForBoss.__inboxBoss;
}
