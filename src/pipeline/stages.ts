import { and, asc, eq, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { messages, requests, suggestions, type MessageStatus } from "@/db/schema";
import { QUEUES } from "@/queue/boss";
import type { JobQueue } from "@/queue/job-queue";
import { cleanText } from "./clean";
import { cleanEmail } from "./clean-email";
import { findCandidates } from "./candidates";
import { ModelAnswerError } from "./errors";
import type { Embedder, Extraction, Extractor, MatchDecision, Matcher, TokenUsage } from "./types";

export type StageDeps = { db: Db; queue: JobQueue; extractor: Extractor; embedder: Embedder; matcher: Matcher };

/**
 * A message still needs extraction while it's `received` or `extracting`, or `failed` before its
 * requests were written. A failed message with requests failed in matching, and Retry sends it
 * back there (D-053).
 */
const needsExtraction = or(
  inArray(messages.status, ["received", "extracting"] satisfies MessageStatus[]),
  and(eq(messages.status, "failed"), notExists(sql`(SELECT 1 FROM ${requests} WHERE ${requests.messageId} = ${messages.id})`)),
);

const nothingLeft: Extraction = {
  requests: [],
  noRequestReason: "Nothing left after removing quoted text and signatures",
  usage: { inputTokens: 0, outputTokens: 0 },
};

/** What the extract stage did, for the worker's log line. IDs and counts only, never text. */
export type ExtractOutcome = {
  status: "matching" | "no_request" | "skipped" | "missing";
  requestCount: number;
  usage: TokenUsage | null;
};

/**
 * Extract stage: cleans and masks the message, extracts its requests, embeds them, then
 * replaces any requests from an earlier run in one transaction. Messages with requests move
 * on to matching. Messages without any end as `no_request`. Safe to repeat: a message already
 * past extraction is left as it is.
 */
export async function runExtract(
  { db, queue, extractor, embedder }: StageDeps,
  messageId: string,
): Promise<ExtractOutcome> {
  // Only messages still waiting for extraction are (re)extracted. Past that point the message's
  // requests may already sit in suggestions, and replacing them would orphan those buckets.
  const [msg] = await db
    .update(messages)
    .set({ status: "extracting", attempts: sql`${messages.attempts} + 1`, updatedAt: new Date() })
    .where(and(eq(messages.id, messageId), needsExtraction))
    .returning({ source: messages.source, rawBody: messages.rawBody });
  if (!msg) {
    const [exists] = await db.select({ id: messages.id }).from(messages).where(eq(messages.id, messageId));
    return { status: exists ? "skipped" : "missing", requestCount: 0, usage: null };
  }

  const cleanBody = msg.source === "email" ? await cleanEmail(msg.rawBody) : cleanText(msg.rawBody);
  // Nothing to read, so nothing to send: a reply that was all quote or signature costs no tokens.
  const found = cleanBody === "" ? nothingLeft : await extractor.extract(cleanBody);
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
      .set({ cleanBody, status, noRequestReason: found.noRequestReason, errorCode: null, updatedAt: new Date() })
      .where(eq(messages.id, messageId));
    if (status === "matching") await queue.enqueue(tx, QUEUES.match, { messageId });
  });

  return { status, requestCount: found.requests.length, usage: cleanBody === "" ? null : found.usage };
}

/** What the match stage did, for the worker's log line. Counts only, never text. */
export type MatchOutcome = {
  joined: number;
  created: number;
  /** New suggestions made without a model call, because there were no candidates. */
  createdWithoutModel: number;
  usage: TokenUsage;
};

/**
 * Writes one match decision. Locks an existing target `FOR SHARE`, which waits for any PM action
 * holding it, and answers false when that action deleted it, so the caller can match again.
 */
async function placeRequest(db: Db, requestId: string, decision: MatchDecision): Promise<boolean> {
  return db.transaction(async (tx) => {
    let suggestionId: string;
    if (decision.decision === "new") {
      const [created] = await tx
        .insert(suggestions)
        .values({ title: decision.newTitle, createdBy: "model" })
        .returning({ id: suggestions.id });
      suggestionId = created.id;
    } else {
      const [target] = await tx
        .select({ id: suggestions.id })
        .from(suggestions)
        .where(eq(suggestions.id, decision.suggestionId))
        .for("share");
      if (!target) return false;
      suggestionId = target.id;
    }
    await tx
      .update(requests)
      .set({ suggestionId, assignedBy: "model", matchReason: decision.reason })
      .where(and(eq(requests.id, requestId), isNull(requests.suggestionId)));
    return true;
  });
}

const NO_CANDIDATES_REASON = "No similar suggestion yet, so this started a new one.";

/**
 * Match stage: places each of the message's unplaced requests into a suggestion, one at a time,
 * so a later request can join a bucket an earlier one just created. Then marks the message done.
 * Requests that already have a suggestion, including ones the PM placed, are skipped, so a repeat
 * run changes nothing. Runs one job at a time (D-017).
 */
export async function runMatch({ db, matcher }: StageDeps, messageId: string): Promise<MatchOutcome> {
  await db
    .update(messages)
    .set({ attempts: sql`${messages.attempts} + 1`, updatedAt: new Date() })
    .where(and(eq(messages.id, messageId), eq(messages.status, "matching")));
  const unplaced = await db
    .select({
      id: requests.id,
      title: requests.title,
      summary: requests.summary,
      quote: requests.quote,
      embedding: requests.embedding,
    })
    .from(requests)
    .where(and(eq(requests.messageId, messageId), isNull(requests.suggestionId)))
    .orderBy(asc(requests.createdAt), asc(requests.id));

  const outcome: MatchOutcome = { joined: 0, created: 0, createdWithoutModel: 0, usage: { inputTokens: 0, outputTokens: 0 } };
  for (const { id, embedding, ...request } of unplaced) {
    // A PM merge or move can delete the chosen suggestion between the answer and the write.
    // Then the request is matched again against fresh candidates, once.
    for (let attempt = 1; ; attempt++) {
      const candidates = embedding ? await findCandidates(db, embedding) : [];
      let decision: MatchDecision;
      if (candidates.length === 0) {
        // Nothing to compare with, so there's nothing for the model to decide.
        decision = { decision: "new", newTitle: request.title, reason: NO_CANDIDATES_REASON };
      } else {
        const answer = await matcher.match(request, candidates);
        outcome.usage.inputTokens += answer.usage.inputTokens;
        outcome.usage.outputTokens += answer.usage.outputTokens;
        // The matcher may only pick a suggestion it was shown.
        if (answer.decision === "existing" && !candidates.some((c) => c.suggestionId === answer.suggestionId)) {
          throw new ModelAnswerError("schema_invalid");
        }
        decision = answer;
      }

      const placed = await placeRequest(db, id, decision);
      if (placed) {
        if (candidates.length === 0) outcome.createdWithoutModel++;
        else if (decision.decision === "existing") outcome.joined++;
        else outcome.created++;
        break;
      }
      if (attempt === 2) throw new Error("chosen suggestion was deleted twice during matching");
    }
  }

  await db.update(messages).set({ status: "done", errorCode: null, updatedAt: new Date() }).where(eq(messages.id, messageId));
  return outcome;
}
