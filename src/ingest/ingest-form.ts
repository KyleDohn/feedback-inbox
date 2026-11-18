import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { messages } from "@/db/schema";
import { QUEUES } from "@/queue/boss";
import { upsertOrg, upsertPerson } from "./upsert";
import type { JobQueue } from "@/queue/job-queue";

export type FormInput = {
  name: string;
  email: string;
  company?: string;
  body: string;
  idempotencyKey: string;
};

export type IngestDeps = { db: Db; queue: JobQueue };
export type IngestResult = { messageId: string; status: string; isNew: boolean };

/**
 * Stores a form submission and enqueues its first job in one transaction.
 * Repeating an idempotency key returns the original message unchanged.
 */
export async function ingestForm({ db, queue }: IngestDeps, input: FormInput): Promise<IngestResult> {
  return db.transaction(async (tx) => {
    const orgId = await upsertOrg(tx, input.email, input.company);
    const personId = await upsertPerson(tx, input.email, input.name, orgId);

    const [inserted] = await tx
      .insert(messages)
      .values({ source: "form", externalId: input.idempotencyKey, personId, rawBody: input.body })
      .onConflictDoNothing({ target: [messages.source, messages.externalId] })
      .returning({ id: messages.id, status: messages.status });

    if (inserted) {
      await queue.enqueue(tx, QUEUES.extract, { messageId: inserted.id });
      return { messageId: inserted.id, status: inserted.status, isNew: true };
    }

    const [existing] = await tx
      .select({ id: messages.id, status: messages.status })
      .from(messages)
      .where(and(eq(messages.source, "form"), eq(messages.externalId, input.idempotencyKey)));
    return { messageId: existing.id, status: existing.status, isNew: false };
  });
}
