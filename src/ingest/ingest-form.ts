import { and, eq, sql } from "drizzle-orm";
import type { Db, Executor } from "@/db/client";
import { messages, organizations, people } from "@/db/schema";
import { QUEUES } from "@/queue/boss";
import { isFreeMailDomain } from "./free-mail";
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
    const personId = await upsertPerson(tx, input.name, input.email, orgId);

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

/**
 * The org comes from the email domain. A company name, when given, renames it;
 * otherwise an existing name is kept. Free-mail senders get no org.
 */
async function upsertOrg(tx: Executor, email: string, company?: string): Promise<string | null> {
  const domain = email.split("@")[1].toLowerCase();
  if (isFreeMailDomain(domain)) return null;
  const name = company?.trim();
  const [org] = await tx
    .insert(organizations)
    .values({ name: name || domain, domain })
    .onConflictDoUpdate({
      target: organizations.domain,
      set: { name: name ? sql`excluded.name` : sql`${organizations.name}` },
    })
    .returning({ id: organizations.id });
  return org.id;
}

async function upsertPerson(tx: Executor, name: string, email: string, orgId: string | null): Promise<string> {
  const [person] = await tx
    .insert(people)
    .values({ name, email: email.toLowerCase(), orgId })
    .onConflictDoUpdate({ target: people.email, set: { name } })
    .returning({ id: people.id });
  return person.id;
}
