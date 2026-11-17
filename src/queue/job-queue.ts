import { sql } from "drizzle-orm";
import { fromDrizzle, type PgBoss } from "pg-boss";
import type { Executor } from "@/db/client";
import { singletonKey, type QueueName, type StageJob } from "./boss";

/** Enqueues stage jobs inside the caller's transaction. */
export interface JobQueue {
  /** Returns false when a job for this stage and message is already queued or running. */
  enqueue(tx: Executor, stage: QueueName, job: StageJob): Promise<boolean>;
}

export function bossJobQueue(boss: PgBoss): JobQueue {
  return {
    async enqueue(tx, stage, job) {
      const id = await boss.send(stage, job, {
        db: fromDrizzle(tx, sql),
        singletonKey: singletonKey(stage, job.messageId),
      });
      return id !== null;
    },
  };
}
