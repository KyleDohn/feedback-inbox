import { sql } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { organizations, people } from "@/db/schema";
import { isFreeMailDomain } from "./free-mail";

/**
 * The org comes from the email domain. A company name, when given, renames it;
 * otherwise an existing name is kept. Free-mail senders get no org (D-030).
 */
export async function upsertOrg(tx: Executor, email: string, company?: string): Promise<string | null> {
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

/**
 * People are keyed by email. A known name replaces the stored one (the latest wins). Without a
 * name, a new person is named after the address's local part and a known person keeps theirs.
 */
export async function upsertPerson(
  tx: Executor,
  email: string,
  name: string | null,
  orgId: string | null,
): Promise<string> {
  const address = email.toLowerCase();
  const [person] = await tx
    .insert(people)
    .values({ name: name ?? address.split("@")[0], email: address, orgId })
    .onConflictDoUpdate({ target: people.email, set: { name: name ? sql`excluded.name` : sql`${people.name}` } })
    .returning({ id: people.id });
  return person.id;
}
