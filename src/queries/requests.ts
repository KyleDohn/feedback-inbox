import { asc, eq } from "drizzle-orm";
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
