import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { requests, suggestions, votes } from "@/db/schema";

/**
 * PM curation. Each action is one transaction that locks the suggestion rows it touches
 * (`FOR UPDATE`), so a match job can't place a request into a suggestion while it's being merged
 * away. Every action is set-to-target, so repeating it is a no-op (PRD Idempotency).
 */

type Tx = Parameters<Parameters<Executor["transaction"]>[0]>[0];

/**
 * Locks the given suggestions and returns the ids that exist. The roadmap lock is taken first and the
 * rows in id order, the same order in every action, so two actions can't deadlock.
 */
async function lockSuggestions(tx: Tx, ids: string[]): Promise<Set<string>> {
  await lockRoadmap(tx);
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
    await deleteSuggestions(tx, [sourceId], targetId);
    await tx.update(suggestions).set(markReviewedNow).where(eq(suggestions.id, targetId));
    return { outcome: "merged", moved: moved.length };
  });
}

/**
 * Deletes suggestions (which must have no requests left) and closes up any roadmap gaps they leave.
 * Their votes move to `intoId`, the target of the action that emptied them (issue 11), and a vote
 * for a customer who already voted there is dropped, so each customer still counts once.
 */
async function deleteSuggestions(tx: Tx, ids: string[], intoId: string) {
  if (ids.length === 0) return;
  for (const id of ids) await moveVotes(tx, id, intoId);
  await tx.delete(suggestions).where(inArray(suggestions.id, ids));
  await closeUpRoadmap(tx);
}

async function moveVotes(tx: Tx, fromId: string, intoId: string) {
  await tx.execute(sql`
    delete from votes s using votes t
    where s.suggestion_id = ${fromId} and t.suggestion_id = ${intoId}
      and (s.person_id = t.person_id or (s.person_id is null and t.person_id is null and s.org_id = t.org_id))`);
  await tx.update(votes).set({ suggestionId: intoId }).where(eq(votes.suggestionId, fromId));
}

/** Serializes roadmap changes, so two suggestions joining at once can't take the same position. */
async function lockRoadmap(tx: Tx) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('inbox.roadmap'))`);
}

/** Renumbers roadmap positions 1..n in their current order. */
async function closeUpRoadmap(tx: Tx) {
  await tx.execute(sql`
    update suggestions s set roadmap_position = o.pos
    from (
      select id, row_number() over (order by roadmap_position, id)::int as pos
      from suggestions where status = 'roadmap'
    ) o
    where s.id = o.id and s.roadmap_position is distinct from o.pos`);
}

export const SUGGESTION_STATUSES = ["open", "roadmap", "passed"] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];

/**
 * Sets the title and/or status. Joining the roadmap appends to its end, and leaving it clears the
 * position and closes up the gap. Setting a value it already has changes nothing but `reviewed_at`.
 */
export async function updateSuggestion(
  db: Executor,
  id: string,
  change: { title?: string; status?: SuggestionStatus },
): Promise<{ outcome: "updated" } | { outcome: "missing" }> {
  return db.transaction(async (tx) => {
    await lockRoadmap(tx);
    const [current] = await tx
      .select({ status: suggestions.status })
      .from(suggestions)
      .where(eq(suggestions.id, id))
      .for("update");
    if (!current) return { outcome: "missing" as const };

    const joining = change.status === "roadmap" && current.status !== "roadmap";
    const leaving = change.status !== undefined && change.status !== "roadmap" && current.status === "roadmap";
    await tx
      .update(suggestions)
      .set({
        ...markReviewedNow,
        ...(change.title !== undefined && { title: change.title }),
        ...(change.status && { status: change.status }),
        ...(joining && {
          roadmapPosition: sql`(select coalesce(max(roadmap_position), 0) + 1 from suggestions where status = 'roadmap')`,
        }),
        ...(leaving && { roadmapPosition: null }),
      })
      .where(eq(suggestions.id, id));
    if (leaving) await closeUpRoadmap(tx);
    return { outcome: "updated" as const };
  });
}

/** Sets the whole roadmap order. `ids` must be exactly the current roadmap, each once. */
export async function setRoadmapOrder(
  db: Executor,
  ids: string[],
): Promise<{ outcome: "ordered" } | { outcome: "mismatch" }> {
  return db.transaction(async (tx) => {
    await lockRoadmap(tx);
    const current = await tx.select({ id: suggestions.id }).from(suggestions).where(eq(suggestions.status, "roadmap"));
    const wanted = new Set(ids);
    if (wanted.size !== ids.length || wanted.size !== current.length || current.some((r) => !wanted.has(r.id))) {
      return { outcome: "mismatch" as const };
    }
    for (const [i, id] of ids.entries()) {
      await tx.update(suggestions).set({ roadmapPosition: i + 1 }).where(eq(suggestions.id, id));
    }
    return { outcome: "ordered" as const };
  });
}

/** Marks a suggestion reviewed the first time the PM opens it. Later opens keep the first time. */
export async function markReviewed(db: Executor, id: string): Promise<{ outcome: "reviewed" } | { outcome: "missing" }> {
  const rows = await db.update(suggestions).set(markReviewedNow).where(eq(suggestions.id, id)).returning({ id: suggestions.id });
  return rows.length ? { outcome: "reviewed" } : { outcome: "missing" };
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
  await deleteSuggestions(tx, deleted, targetId);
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
