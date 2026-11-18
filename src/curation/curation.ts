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
  await tx.delete(suggestions).where(and(inArray(suggestions.id, ids)));
}
