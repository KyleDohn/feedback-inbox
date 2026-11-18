import { asc, desc, eq, sql, type SQL } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { messages, people, requests, suggestions } from "@/db/schema";

export const SUGGESTION_SORTS = ["people", "orgs", "mentions", "newest"] as const;
export type SuggestionSort = (typeof SUGGESTION_SORTS)[number];

// Rank is computed here, never stored (PRD Data model).
// people: distinct senders. orgs: distinct organizations, where a free-mail sender (no org)
// counts as their own. mentions: distinct messages, so two requests from one message count once.
const peopleCount = sql<number>`count(distinct ${messages.personId})::int`;
const orgCount = sql<number>`count(distinct coalesce(${people.orgId}, ${people.id}))::int`;
const mentionCount = sql<number>`count(distinct ${requests.messageId})::int`;

const ORDER: Record<SuggestionSort, SQL[]> = {
  people: [desc(peopleCount), desc(orgCount), desc(mentionCount), desc(suggestions.createdAt)],
  orgs: [desc(orgCount), desc(peopleCount), desc(mentionCount), desc(suggestions.createdAt)],
  mentions: [desc(mentionCount), desc(peopleCount), desc(orgCount), desc(suggestions.createdAt)],
  newest: [desc(suggestions.createdAt)],
};

function rankedSuggestions(db: Executor) {
  return db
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
    })
    .from(suggestions)
    .leftJoin(requests, eq(requests.suggestionId, suggestions.id))
    .leftJoin(messages, eq(messages.id, requests.messageId))
    .leftJoin(people, eq(people.id, messages.personId))
    .groupBy(suggestions.id)
    .$dynamic();
}

/** Suggestions with their rank counts, sorted by `sort` (default people). */
export async function listSuggestions(db: Executor, sort: SuggestionSort = "people") {
  return rankedSuggestions(db).orderBy(...ORDER[sort], desc(suggestions.id));
}

/** One suggestion with its rank counts, or undefined. */
export async function getSuggestion(db: Executor, id: string) {
  const [row] = await rankedSuggestions(db).where(eq(suggestions.id, id));
  return row;
}

/** Roadmap suggestions in `roadmap_position` order, with their rank counts. */
export async function listRoadmap(db: Executor) {
  return rankedSuggestions(db).where(eq(suggestions.status, "roadmap")).orderBy(asc(suggestions.roadmapPosition));
}
