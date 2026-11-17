import { and, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { messages, requests, suggestions } from "@/db/schema";
import { QUEUES } from "@/queue/boss";
import type { JobQueue } from "@/queue/job-queue";
import type { Extractor, Matcher } from "./types";

export type StageDeps = { db: Db; queue: JobQueue; extractor: Extractor; matcher: Matcher };

/**
 * Extract stage: finds the message's requests, replaces any from an earlier run,
 * and hands the message to matching. Safe to repeat.
 */
export async function runExtract({ db, queue, extractor }: StageDeps, messageId: string): Promise<void> {
  const [msg] = await db
    .update(messages)
    .set({ status: "extracting", attempts: sql`${messages.attempts} + 1`, updatedAt: new Date() })
    .where(eq(messages.id, messageId))
    .returning({ rawBody: messages.rawBody });
  if (!msg) return;

  // Issue 02 adds whitespace and email/phone masking here.
  const cleanBody = msg.rawBody.trim();
  const found = await extractor.extract(cleanBody);

  await db.transaction(async (tx) => {
    await tx.delete(requests).where(eq(requests.messageId, messageId));
    if (found.length > 0) {
      await tx.insert(requests).values(found.map((r) => ({ ...r, messageId, modelId: extractor.modelId })));
    }
    await tx
      .update(messages)
      .set({ cleanBody, status: "matching", updatedAt: new Date() })
      .where(eq(messages.id, messageId));
    await queue.enqueue(tx, QUEUES.match, { messageId });
  });
}

/**
 * Match stage: places each of the message's unplaced requests into a suggestion,
 * then marks the message done. Requests that already have a suggestion are skipped,
 * so a repeat run changes nothing. Runs one job at a time (D-017).
 */
export async function runMatch({ db, matcher }: StageDeps, messageId: string): Promise<void> {
  const unplaced = await db
    .select({ id: requests.id, title: requests.title, summary: requests.summary, quote: requests.quote })
    .from(requests)
    .where(and(eq(requests.messageId, messageId), isNull(requests.suggestionId)));

  for (const request of unplaced) {
    const decision = await matcher.match(request);
    await db.transaction(async (tx) => {
      let suggestionId: string;
      if (decision.decision === "new") {
        const [created] = await tx
          .insert(suggestions)
          .values({ title: decision.newTitle, createdBy: "model" })
          .returning({ id: suggestions.id });
        suggestionId = created.id;
      } else {
        suggestionId = decision.suggestionId;
      }
      await tx
        .update(requests)
        .set({ suggestionId, assignedBy: "model", matchReason: decision.reason })
        .where(and(eq(requests.id, request.id), isNull(requests.suggestionId)));
    });
  }

  await db.update(messages).set({ status: "done", updatedAt: new Date() }).where(eq(messages.id, messageId));
}
