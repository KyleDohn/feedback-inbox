import { count, desc, eq } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { requests, suggestions } from "@/db/schema";

/**
 * Suggestions with their mention count (requests), most-mentioned first, then newest.
 * People and org counts arrive with ranking in issue 05/08.
 */
export async function listSuggestions(db: Executor) {
  const mentions = count(requests.id);
  return db
    .select({
      id: suggestions.id,
      title: suggestions.title,
      status: suggestions.status,
      createdBy: suggestions.createdBy,
      createdAt: suggestions.createdAt,
      mentions,
    })
    .from(suggestions)
    .leftJoin(requests, eq(requests.suggestionId, suggestions.id))
    .groupBy(suggestions.id)
    .orderBy(desc(mentions), desc(suggestions.createdAt));
}
