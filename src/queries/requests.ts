import { asc, desc, eq } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { messages, organizations, people, requests } from "@/db/schema";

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

/**
 * A suggestion's requests, newest message first, with what the PM needs to judge the grouping:
 * who sent it, their org (null for a free-mail sender), the channel and when it arrived.
 */
export async function listRequestsForSuggestion(db: Executor, suggestionId: string) {
  return db
    .select({
      id: requests.id,
      title: requests.title,
      summary: requests.summary,
      quote: requests.quote,
      assignedBy: requests.assignedBy,
      matchReason: requests.matchReason,
      senderName: people.name,
      org: organizations.name,
      channel: messages.source,
      receivedAt: messages.receivedAt,
    })
    .from(requests)
    .innerJoin(messages, eq(messages.id, requests.messageId))
    .innerJoin(people, eq(people.id, messages.personId))
    .leftJoin(organizations, eq(organizations.id, people.orgId))
    .where(eq(requests.suggestionId, suggestionId))
    .orderBy(desc(messages.receivedAt), asc(requests.id));
}
