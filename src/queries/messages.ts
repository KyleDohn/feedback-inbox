import { and, desc, eq, gte } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { messages, organizations, people } from "@/db/schema";
import { cleanText } from "@/pipeline/clean";
import { describeErrorCode } from "@/pipeline/errors";

const PREVIEW_CHARS = 140;

/** One message with its sender and the sender's org (null for free-mail senders). */
export async function getMessageWithSender(db: Executor, messageId: string) {
  const [row] = await db
    .select({ message: messages, sender: people, org: organizations })
    .from(messages)
    .innerJoin(people, eq(people.id, messages.personId))
    .leftJoin(organizations, eq(organizations.id, people.orgId))
    .where(eq(messages.id, messageId));
  if (!row) return null;
  return { ...row.message, sender: row.sender, org: row.org };
}

/**
 * A person's own submissions, newest first, for the Customer view. The preview is the subject,
 * or the cleaned text once extraction has stored it. A form message falls back to its own text,
 * but an email never shows `raw_body`, which holds its headers and quoted thread.
 */
export async function listMessagesForPerson(db: Executor, email: string) {
  const rows = await db
    .select({
      id: messages.id,
      source: messages.source,
      subject: messages.subject,
      cleanBody: messages.cleanBody,
      rawBody: messages.rawBody,
      status: messages.status,
      receivedAt: messages.receivedAt,
    })
    .from(messages)
    .innerJoin(people, eq(people.id, messages.personId))
    .where(eq(people.email, email.toLowerCase()))
    .orderBy(desc(messages.receivedAt));
  return rows.map(({ subject, cleanBody, rawBody, ...row }) => ({
    ...row,
    subject,
    preview: (subject ?? cleanBody ?? (row.source === "form" ? rawBody : "")).slice(0, PREVIEW_CHARS),
  }));
}

/**
 * Messages that ended as `no_request` since `since`, newest first, with sender and org.
 * Read-only for the PM: they're counted and listed, never triaged (PRD "Not doing").
 */
export async function listNoRequestMessages(db: Executor, since: Date) {
  const rows = await db
    .select({
      id: messages.id,
      source: messages.source,
      subject: messages.subject,
      cleanBody: messages.cleanBody,
      reason: messages.noRequestReason,
      receivedAt: messages.receivedAt,
      sender: { name: people.name, email: people.email },
      org: { name: organizations.name, domain: organizations.domain },
    })
    .from(messages)
    .innerJoin(people, eq(people.id, messages.personId))
    .leftJoin(organizations, eq(organizations.id, people.orgId))
    .where(and(eq(messages.status, "no_request"), gte(messages.receivedAt, since)))
    .orderBy(desc(messages.receivedAt));
  return rows;
}


/**
 * Failed messages for the PM's Needs attention strip, newest failure first, with sender, org and
 * a plain-language explanation of the error code. The preview is the subject, or the start of the
 * cleaned text (cleaned here for a form message that failed before extraction stored it; an email's
 * raw body holds headers, so it's never used).
 */
export async function listFailedMessages(db: Executor) {
  const rows = await db
    .select({
      id: messages.id,
      source: messages.source,
      subject: messages.subject,
      cleanBody: messages.cleanBody,
      rawBody: messages.rawBody,
      errorCode: messages.errorCode,
      attempts: messages.attempts,
      receivedAt: messages.receivedAt,
      failedAt: messages.updatedAt,
      sender: { name: people.name, email: people.email },
      org: { name: organizations.name, domain: organizations.domain },
    })
    .from(messages)
    .innerJoin(people, eq(people.id, messages.personId))
    .leftJoin(organizations, eq(organizations.id, people.orgId))
    .where(eq(messages.status, "failed"))
    .orderBy(desc(messages.updatedAt));
  return rows.map(({ cleanBody, rawBody, subject, errorCode, ...row }) => ({
    ...row,
    preview: subject ?? (cleanBody ?? (row.source === "form" ? cleanText(rawBody) : "")).slice(0, PREVIEW_CHARS),
    errorCode: errorCode ?? "internal",
    explanation: describeErrorCode(errorCode ?? "internal"),
  }));
}
