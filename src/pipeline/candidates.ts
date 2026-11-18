import { sql } from "drizzle-orm";
import type { Executor } from "@/db/client";

/** An existing suggestion the matcher may put a request into, with the members nearest that request. */
export type Candidate = {
  suggestionId: string;
  title: string;
  /** Cosine similarity of the suggestion's nearest member to the request (1 is identical). */
  similarity: number;
  members: { title: string; summary: string }[];
};

// How many nearest placed requests to look at. Wider than the 5 kept, so one big bucket can't
// fill every slot and hide the others.
const NEAREST_REQUESTS = 50;
const MAX_CANDIDATES = 5;
const MEMBERS_PER_CANDIDATE = 3;

/**
 * The suggestions nearest a request's embedding (PRD Pipeline step 4, D-009). Searches placed
 * requests by cosine distance, groups the hits by suggestion, ranks suggestions by their nearest
 * member and keeps the top 5, each with up to 3 members nearest first. An exact scan with no
 * index: deterministic and fast at this volume.
 */
export async function findCandidates(db: Executor, embedding: number[]): Promise<Candidate[]> {
  const target = JSON.stringify(embedding);
  const result = await db.execute<{ suggestion_id: string; title: string; distance: number; members: Candidate["members"] }>(sql`
    WITH hits AS (
      SELECT r.suggestion_id, r.title, r.summary, r.id,
             r.embedding <=> ${target}::vector AS distance
      FROM requests r
      WHERE r.suggestion_id IS NOT NULL AND r.embedding IS NOT NULL
      ORDER BY distance, r.id
      LIMIT ${NEAREST_REQUESTS}
    ),
    ranked AS (
      SELECT *, row_number() OVER (PARTITION BY suggestion_id ORDER BY distance, id) AS rn
      FROM hits
    )
    SELECT s.id AS suggestion_id, s.title, min(ranked.distance) AS distance,
           json_agg(json_build_object('title', ranked.title, 'summary', ranked.summary) ORDER BY ranked.rn)
             FILTER (WHERE ranked.rn <= ${MEMBERS_PER_CANDIDATE}) AS members
    FROM ranked JOIN suggestions s ON s.id = ranked.suggestion_id
    GROUP BY s.id, s.title
    ORDER BY min(ranked.distance), s.id
    LIMIT ${MAX_CANDIDATES}
  `);
  return result.rows.map((r) => ({
    suggestionId: r.suggestion_id,
    title: r.title,
    similarity: 1 - Number(r.distance),
    members: r.members,
  }));
}
