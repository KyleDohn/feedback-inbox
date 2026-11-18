import { asc, desc, eq } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { requests } from "@/db/schema";

export async function listRequestsForMessage(db: Executor, messageId: string) {
  return db
    .select({
      id: requests.id,
      title: requests.title,
      summary: requests.summary,
      quote: requests.quote,
      embedding: requests.embedding,
      modelId: requests.modelId,
      suggestionId: requests.suggestionId,
      assignedBy: requests.assignedBy,
      matchReason: requests.matchReason,
    })
    .from(requests)
    .where(eq(requests.messageId, messageId))
    .orderBy(asc(requests.createdAt), asc(requests.id));
}

/** A suggestion's requests, newest first, with what the PM needs to judge the grouping. */
export async function listRequestsForSuggestion(db: Executor, suggestionId: string) {
  return db
    .select({
      id: requests.id,
      title: requests.title,
      summary: requests.summary,
      quote: requests.quote,
      assignedBy: requests.assignedBy,
      matchReason: requests.matchReason,
      createdAt: requests.createdAt,
    })
    .from(requests)
    .where(eq(requests.suggestionId, suggestionId))
    .orderBy(desc(requests.createdAt), asc(requests.id));
}
