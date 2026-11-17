import { desc, eq } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { messages, organizations, people } from "@/db/schema";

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

/** A person's own submissions, newest first, for the Customer view. */
export async function listMessagesForPerson(db: Executor, email: string) {
  return db
    .select({
      id: messages.id,
      source: messages.source,
      subject: messages.subject,
      body: messages.rawBody,
      status: messages.status,
      receivedAt: messages.receivedAt,
    })
    .from(messages)
    .innerJoin(people, eq(people.id, messages.personId))
    .where(eq(people.email, email.toLowerCase()))
    .orderBy(desc(messages.receivedAt));
}
