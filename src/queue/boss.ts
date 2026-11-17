import { PgBoss } from "pg-boss";
import { databaseUrl } from "@/db/client";

export const QUEUES = { extract: "extract", match: "match" } as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export type StageJob = { messageId: string };

/** The idempotency key for a stage job (PRD idempotency table). */
export function singletonKey(stage: QueueName, messageId: string): string {
  return `${stage}:${messageId}`;
}

/**
 * Creates the queues. `exclusive` allows one queued-or-active job per singletonKey.
 * pg-boss ignores singletonKey on the default `standard` policy.
 */
export async function ensureQueues(boss: PgBoss): Promise<void> {
  for (const name of Object.values(QUEUES)) {
    if (!(await boss.getQueue(name))) {
      await boss.createQueue(name, { policy: "exclusive" });
    }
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
