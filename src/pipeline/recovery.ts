import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { messages, requests, type MessageStatus } from "@/db/schema";
import { QUEUES } from "@/queue/boss";
import type { JobQueue } from "@/queue/job-queue";
import { classifyError, type Classified } from "./errors";

/** Statuses in which a message is still moving through the pipeline. */
export const IN_FLIGHT: MessageStatus[] = ["received", "extracting", "matching"];

export type FailureOutcome = Classified & { failed: boolean };

/**
 * Records a stage failure on the message. A non-retryable error, or any error on the last
 * attempt, fails the message for Needs attention. Otherwise only the code is recorded, and
 * the caller rethrows so pg-boss retries. A message that already left the pipeline is left alone.
 */
export async function recordFailure(db: Db, messageId: string, err: unknown, lastAttempt: boolean): Promise<FailureOutcome> {
  const classified = classifyError(err);
  const failed = !classified.retryable || lastAttempt;
  await db
    .update(messages)
    .set({ errorCode: classified.code, ...(failed ? { status: "failed" as const } : {}), updatedAt: new Date() })
    .where(and(eq(messages.id, messageId), inArray(messages.status, IN_FLIGHT)));
  return { ...classified, failed };
}

export type RetryResult =
  | { outcome: "retried"; status: "received" | "matching" }
  | { outcome: "not_failed"; status: MessageStatus }
  | { outcome: "missing" };

/**
 * The PM's Retry. Puts a failed message back at the stage it failed in and enqueues that stage,
 * in one transaction. A message with requests got past extraction (they're written in one
 * transaction), so it goes back to matching and keeps them. One without goes back to extraction.
 * Idempotent: only a `failed` message changes, so a second Retry is a no-op.
 */
export async function retryMessage({ db, queue }: { db: Db; queue: JobQueue }, messageId: string): Promise<RetryResult> {
  return db.transaction(async (tx) => {
    const extracted = sql`EXISTS (SELECT 1 FROM ${requests} WHERE ${requests.messageId} = ${messages.id})`;
    const [row] = await tx
      .update(messages)
      .set({
        status: sql`CASE WHEN ${extracted} THEN 'matching'::message_status ELSE 'received'::message_status END`,
        errorCode: null,
        updatedAt: new Date(),
      })
      .where(and(eq(messages.id, messageId), eq(messages.status, "failed")))
      .returning({ status: messages.status });
    if (row) {
      const status = row.status as "received" | "matching";
      await queue.enqueue(tx, status === "matching" ? QUEUES.match : QUEUES.extract, { messageId });
      return { outcome: "retried", status };
    }
    const [current] = await tx.select({ status: messages.status }).from(messages).where(eq(messages.id, messageId));
    return current ? { outcome: "not_failed", status: current.status } : { outcome: "missing" };
  });
}

/** Stuck in flight this long means the job was lost, not just slow (D-055). */
export const STUCK_AFTER_MS = 2 * 60_000;

/**
 * Worker startup sweep: re-enqueues messages stuck in flight. `received` and `extracting` need an
 * extract job, `matching` a match job. Never touches `done`, `no_request` or `failed`. Queues are
 * `exclusive`, so a message whose job is still queued or running gets no second one. Returns how
 * many jobs were actually enqueued.
 */
export async function sweepStuck(
  { db, queue }: { db: Db; queue: JobQueue },
  { olderThanMs = STUCK_AFTER_MS } = {},
): Promise<{ extract: number; match: number }> {
  const stuck = await db
    .select({ id: messages.id, status: messages.status })
    .from(messages)
    .where(and(inArray(messages.status, IN_FLIGHT), lt(messages.updatedAt, new Date(Date.now() - olderThanMs))));
  const swept = { extract: 0, match: 0 };
  for (const { id, status } of stuck) {
    const stage = status === "matching" ? QUEUES.match : QUEUES.extract;
    if (await queue.enqueue(db, stage, { messageId: id })) swept[stage]++;
  }
  return swept;
}

/**
 * Dead-letter handler: a stage job ran out of attempts without its handler recording the failure
 * (the worker died on the last attempt). Fails the message as `stalled` if it's still in flight.
 */
export async function markStalled(db: Db, messageId: string): Promise<boolean> {
  const rows = await db
    .update(messages)
    .set({ status: "failed", errorCode: "stalled", updatedAt: new Date() })
    .where(and(eq(messages.id, messageId), inArray(messages.status, IN_FLIGHT)))
    .returning({ id: messages.id });
  return rows.length > 0;
}
