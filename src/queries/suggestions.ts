import { asc, desc, eq, ilike, isNotNull, sql, type SQL } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import type { Executor } from "@/db/client";
import { messages, people, requests, suggestions, votes } from "@/db/schema";

export const SUGGESTION_SORTS = ["people", "orgs", "mentions", "newest"] as const;
export type SuggestionSort = (typeof SUGGESTION_SORTS)[number];

// Rank is computed here, never stored (PRD Data model). Each customer "voice" on a suggestion is
// either a placed request (with its message's sender) or a vote (issue 11).
// people: distinct senders and person voters. orgs: distinct organizations, where a free-mail
// customer (no org) counts as their own. mentions: distinct messages, so two requests from one
// message count once, and votes never count. votes: the suggestion's votes.
function voicesOf(db: Executor) {
  const fromRequests = db
    .select({
      suggestionId: sql<string>`${requests.suggestionId}`.as("suggestion_id"),
      personId: sql<string | null>`${messages.personId}`.as("person_id"),
      orgKey: sql<string>`coalesce(${people.orgId}, ${people.id})`.as("org_key"),
      messageId: sql<string | null>`${requests.messageId}`.as("message_id"),
      voteId: sql<string | null>`null::uuid`.as("vote_id"),
    })
    .from(requests)
    .innerJoin(messages, eq(messages.id, requests.messageId))
    .innerJoin(people, eq(people.id, messages.personId))
    .where(isNotNull(requests.suggestionId));
  const fromVotes = db
    .select({
      suggestionId: sql<string>`${votes.suggestionId}`.as("suggestion_id"),
      personId: sql<string | null>`${votes.personId}`.as("person_id"),
      orgKey: sql<string>`coalesce(${votes.orgId}, ${votes.personId})`.as("org_key"),
      messageId: sql<string | null>`null::uuid`.as("message_id"),
      voteId: sql<string | null>`${votes.id}`.as("vote_id"),
    })
    .from(votes);
  return unionAll(fromRequests, fromVotes).as("voices");
}

function rankedSuggestions(db: Executor) {
  const voices = voicesOf(db);
  const peopleCount = sql<number>`count(distinct ${voices.personId})::int`;
  const orgCount = sql<number>`count(distinct ${voices.orgKey})::int`;
  const mentionCount = sql<number>`count(distinct ${voices.messageId})::int`;
  const voteCount = sql<number>`count(distinct ${voices.voteId})::int`;
  const order: Record<SuggestionSort, SQL[]> = {
    people: [desc(peopleCount), desc(orgCount), desc(mentionCount), desc(suggestions.createdAt)],
    orgs: [desc(orgCount), desc(peopleCount), desc(mentionCount), desc(suggestions.createdAt)],
    mentions: [desc(mentionCount), desc(peopleCount), desc(orgCount), desc(suggestions.createdAt)],
    newest: [desc(suggestions.createdAt)],
  };
  const query = db
    .select({
      id: suggestions.id,
      title: suggestions.title,
      status: suggestions.status,
      roadmapPosition: suggestions.roadmapPosition,
      createdBy: suggestions.createdBy,
      reviewedAt: suggestions.reviewedAt,
      createdAt: suggestions.createdAt,
      people: peopleCount,
      orgs: orgCount,
      mentions: mentionCount,
      votes: voteCount,
    })
    .from(suggestions)
    .leftJoin(voices, eq(voices.suggestionId, suggestions.id))
    .groupBy(suggestions.id)
    .$dynamic();
  return { query, order };
}

/** `%` and `_` (and the escape itself) taken literally in an ILIKE pattern. */
export const likeLiteral = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Suggestions with their rank counts, sorted by `sort` (default people). `titleContains` keeps
 * only titles containing that text, ignoring case.
 */
export async function listSuggestions(db: Executor, sort: SuggestionSort = "people", opts: { titleContains?: string } = {}) {
  const { query, order } = rankedSuggestions(db);
  if (opts.titleContains) query.where(ilike(suggestions.title, `%${likeLiteral(opts.titleContains)}%`));
  return query.orderBy(...order[sort], desc(suggestions.id));
}

/** One suggestion with its rank counts, or undefined. */
export async function getSuggestion(db: Executor, id: string) {
  const [row] = await rankedSuggestions(db).query.where(eq(suggestions.id, id));
  return row;
}

/** Roadmap suggestions in `roadmap_position` order, with their rank counts. */
export async function listRoadmap(db: Executor) {
  return rankedSuggestions(db).query.where(eq(suggestions.status, "roadmap")).orderBy(asc(suggestions.roadmapPosition));
}

/**
 * Up to 5 suggestions nearest the average embedding of `requestIds`, by each suggestion's nearest
 * member, leaving out the suggestions those requests are in. Empty when none has an embedding.
 */
export async function nearestSuggestions(db: Executor, requestIds: string[]) {
  const ids = sql.join(requestIds.map((id) => sql`${id}::uuid`), sql`, `);
  const result = await db.execute<{ id: string; title: string }>(sql`
    WITH selection AS (
      SELECT avg(embedding) AS centre FROM requests WHERE id IN (${ids}) AND embedding IS NOT NULL
    ),
    own AS (
      SELECT DISTINCT suggestion_id FROM requests WHERE id IN (${ids}) AND suggestion_id IS NOT NULL
    )
    SELECT s.id, s.title
    FROM suggestions s
    JOIN requests r ON r.suggestion_id = s.id AND r.embedding IS NOT NULL
    CROSS JOIN selection
    WHERE selection.centre IS NOT NULL AND s.id NOT IN (SELECT suggestion_id FROM own)
    GROUP BY s.id, s.title
    ORDER BY min(r.embedding <=> selection.centre), s.id
    LIMIT 5
  `);
  return result.rows.map((r) => ({ id: r.id, title: r.title }));
}
