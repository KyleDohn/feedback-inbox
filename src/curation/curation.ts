import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { requests, suggestions } from "@/db/schema";

/**
 * PM curation. Each action is one transaction that locks the suggestion rows it touches
 * (`FOR UPDATE`), so a match job can't place a request into a suggestion while it's being merged
 * away. Every action is set-to-target, so repeating it is a no-op (PRD Idempotency).
 */

type Tx = Parameters<Parameters<Executor["transaction"]>[0]>[0];

/** Locks the given suggestions in id order (so two actions can't deadlock) and returns the ids that exist. */
async function lockSuggestions(tx: Tx, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await tx
    .select({ id: suggestions.id })
    .from(suggestions)
    .where(inArray(suggestions.id, ids))
    .orderBy(asc(suggestions.id))
    .for("update");
  return new Set(rows.map((r) => r.id));
}

const markReviewedNow = { reviewedAt: sql`coalesce(${suggestions.reviewedAt}, now())` };

export type MergeResult =
  | { outcome: "merged"; moved: number }
  | { outcome: "source_missing" }
  | { outcome: "target_missing" }
  | { outcome: "same" };

/** Moves every request in `sourceId` into `targetId` as PM-placed and deletes the source. */
export async function mergeSuggestion(db: Executor, sourceId: string, targetId: string): Promise<MergeResult> {
  if (sourceId === targetId) return { outcome: "same" };
  return db.transaction(async (tx) => {
    const found = await lockSuggestions(tx, [sourceId, targetId]);
    if (!found.has(targetId)) return { outcome: "target_missing" };
    if (!found.has(sourceId)) return { outcome: "source_missing" };

    const moved = await tx
      .update(requests)
      .set({ suggestionId: targetId, assignedBy: "pm" })
      .where(eq(requests.suggestionId, sourceId))
      .returning({ id: requests.id });
    await deleteSuggestions(tx, [sourceId]);
    await tx.update(suggestions).set(markReviewedNow).where(eq(suggestions.id, targetId));
    return { outcome: "merged", moved: moved.length };
  });
}

/** Deletes suggestions (which must be empty) and closes up any roadmap gaps they leave. */
async function deleteSuggestions(tx: Tx, ids: string[]) {
  if (ids.length === 0) return;
  await tx.delete(suggestions).where(inArray(suggestions.id, ids));
}

/**
 * Places `requestIds` in `targetId` (which the caller has checked exists) as PM-placed, deleting any
 * source suggestion it empties. Undefined when a request doesn't exist, before anything is written.
 */
async function placeRequests(tx: Tx, requestIds: string[], targetId: string) {
  const found = await tx
    .select({ id: requests.id, suggestionId: requests.suggestionId })
    .from(requests)
    .where(inArray(requests.id, requestIds))
    .orderBy(asc(requests.id))
    .for("update");
  if (found.length !== new Set(requestIds).size) return undefined;

  const sources = [...new Set(found.map((r) => r.suggestionId).filter((id): id is string => !!id && id !== targetId))];
  await lockSuggestions(tx, [...sources, targetId]);

  const moved = await tx
    .update(requests)
    .set({ suggestionId: targetId, assignedBy: "pm" })
    .where(and(inArray(requests.id, requestIds), sql`${requests.suggestionId} is distinct from ${targetId}`))
    .returning({ id: requests.id });

  const stillUsed = sources.length
    ? await tx
        .selectDistinct({ id: requests.suggestionId })
        .from(requests)
        .where(inArray(requests.suggestionId, sources))
    : [];
  const deleted = sources.filter((id) => !stillUsed.some((r) => r.id === id));
  await deleteSuggestions(tx, deleted);
  await tx.update(suggestions).set(markReviewedNow).where(eq(suggestions.id, targetId));
  return { moved: moved.length, deleted };
}

export type MoveResult =
  | { outcome: "moved"; moved: number; deleted: string[] }
  | { outcome: "target_missing" }
  | { outcome: "request_missing" };

/** Moves requests into an existing suggestion. `deleted` lists the sources it emptied. */
export async function moveRequests(db: Executor, requestIds: string[], targetId: string): Promise<MoveResult> {
  return db.transaction(async (tx) => {
    const found = await lockSuggestions(tx, [targetId]);
    if (!found.has(targetId)) return { outcome: "target_missing" };
    const placed = await placeRequests(tx, requestIds, targetId);
    return placed ? { outcome: "moved", ...placed } : { outcome: "request_missing" };
  });
}

export type CreateResult =
  | { outcome: "created"; moved: number; deleted: string[] }
  | { outcome: "exists" }
  | { outcome: "request_missing" };

class RequestMissing extends Error {}

/**
 * Creates a PM suggestion (already reviewed) and moves the requests into it. Keyed by the
 * client-generated `id`, so a repeat answers `exists` and changes nothing.
 */
export async function createSuggestionWithRequests(
  db: Executor,
  input: { id: string; title: string; requestIds: string[] },
): Promise<CreateResult> {
  try {
    return await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(suggestions)
        .values({ id: input.id, title: input.title, createdBy: "pm", reviewedAt: sql`now()` })
        .onConflictDoNothing({ target: suggestions.id })
        .returning({ id: suggestions.id });
      if (inserted.length === 0) return { outcome: "exists" as const };
      const placed = await placeRequests(tx, input.requestIds, input.id);
      if (!placed) throw new RequestMissing(); // rolls back the insert
      return { outcome: "created" as const, ...placed };
    });
  } catch (err) {
    if (err instanceof RequestMissing) return { outcome: "request_missing" };
    throw err;
  }
}
