import { and, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { messages, requests, suggestions } from "@/db/schema";
import { QUEUES } from "@/queue/boss";
import type { JobQueue } from "@/queue/job-queue";
import { cleanText } from "./clean";
import type { Embedder, Extractor, Matcher, TokenUsage } from "./types";

export type StageDeps = { db: Db; queue: JobQueue; extractor: Extractor; embedder: Embedder; matcher: Matcher };

/** What the extract stage did, for the worker's log line. IDs and counts only, never text. */
export type ExtractOutcome = {
  status: "matching" | "no_request" | "missing";
  requestCount: number;
  usage: TokenUsage | null;
};

/**
 * Extract stage: cleans and masks the message, extracts its requests, embeds them, then
 * replaces any requests from an earlier run in one transaction. Messages with requests move
 * on to matching. Messages without any end as `no_request`. Safe to repeat.
 */
export async function runExtract(
  { db, queue, extractor, embedder }: StageDeps,
  messageId: string,
): Promise<ExtractOutcome> {
  const [msg] = await db
    .update(messages)
    .set({ status: "extracting", attempts: sql`${messages.attempts} + 1`, updatedAt: new Date() })
    .where(eq(messages.id, messageId))
    .returning({ rawBody: messages.rawBody });
  if (!msg) return { status: "missing", requestCount: 0, usage: null };

  const cleanBody = cleanText(msg.rawBody);
  const found = await extractor.extract(cleanBody);
  const embeddings =
    found.requests.length > 0 ? await embedder.embed(found.requests.map((r) => `${r.title}\n${r.summary}`)) : [];
  const status = found.requests.length > 0 ? "matching" : "no_request";

  await db.transaction(async (tx) => {
    await tx.delete(requests).where(eq(requests.messageId, messageId));
    if (found.requests.length > 0) {
      await tx.insert(requests).values(
        found.requests.map((r, i) => ({ ...r, embedding: embeddings[i], messageId, modelId: extractor.modelId })),
      );
    }
    await tx
      .update(messages)
      .set({ cleanBody, status, noRequestReason: found.noRequestReason, updatedAt: new Date() })
      .where(eq(messages.id, messageId));
    if (status === "matching") await queue.enqueue(tx, QUEUES.match, { messageId });
  });

  return { status, requestCount: found.requests.length, usage: found.usage };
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
