import { and, eq } from "drizzle-orm";
import { messages } from "@/db/schema";
import { QUEUES } from "@/queue/boss";
import type { IngestDeps, IngestResult } from "./ingest-form";
import { parseEmailHeaders } from "./parse-email";
import { upsertOrg, upsertPerson } from "./upsert";

export type EmailIngestResult = ({ ok: true } & IngestResult) | { ok: false; detail: string };

/**
 * Stores a raw `.eml` and enqueues its first job in one transaction. The whole email is kept
 * in `raw_body`; the pipeline cleans it. A repeated Message-ID returns the original message
 * unchanged. A malformed email stores nothing.
 */
export async function ingestEmail({ db, queue }: IngestDeps, raw: string): Promise<EmailIngestResult> {
  const parsed = await parseEmailHeaders(raw);
  if (!parsed.ok) return parsed;
  const { messageId, fromEmail, fromName, subject } = parsed.headers;

  return db.transaction(async (tx) => {
    const orgId = await upsertOrg(tx, fromEmail);
    const personId = await upsertPerson(tx, fromEmail, fromName, orgId);

    const [inserted] = await tx
      .insert(messages)
      .values({ source: "email", externalId: messageId, personId, subject, rawBody: raw })
      .onConflictDoNothing({ target: [messages.source, messages.externalId] })
      .returning({ id: messages.id, status: messages.status });

    if (inserted) {
      await queue.enqueue(tx, QUEUES.extract, { messageId: inserted.id });
      return { ok: true, messageId: inserted.id, status: inserted.status, isNew: true };
    }

    const [existing] = await tx
      .select({ id: messages.id, status: messages.status })
      .from(messages)
      .where(and(eq(messages.source, "email"), eq(messages.externalId, messageId)));
    return { ok: true, messageId: existing.id, status: existing.status, isNew: false };
  });
}
