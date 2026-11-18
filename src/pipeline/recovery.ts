import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { messages, type MessageStatus } from "@/db/schema";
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
