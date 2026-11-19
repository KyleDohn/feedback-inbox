import { and, asc, eq, ilike, isNull, or } from "drizzle-orm";
import type { Executor } from "@/db/client";
import { organizations, people, suggestions, votes } from "@/db/schema";
import { upsertOrg, upsertPerson } from "@/ingest/upsert";
import { likeLiteral } from "@/queries/suggestions";

/**
 * Votes: a customer's voice added by sales or the PM for a request that came in some other way
 * (issue 11). Casting is keyed by (suggestion, customer), so repeating it is a no-op.
 */

export type VoteRole = "pm" | "sales";
export type VoteCustomer = { orgId: string } | { email: string; name?: string };
export type Vote = typeof votes.$inferSelect;

export type CastResult =
  | { outcome: "created"; vote: Vote }
  | { outcome: "exists"; vote: Vote }
  | { outcome: "suggestion_missing" }
  | { outcome: "org_missing" };

export async function castVote(
  db: Executor,
  input: { suggestionId: string; customer: VoteCustomer; role: VoteRole; note?: string },
): Promise<CastResult> {
  return db.transaction(async (tx) => {
    // FOR SHARE: a merge holding the row FOR UPDATE finishes first, and then the suggestion is gone.
    const [suggestion] = await tx
      .select({ id: suggestions.id })
      .from(suggestions)
      .where(eq(suggestions.id, input.suggestionId))
      .for("share");
    if (!suggestion) return { outcome: "suggestion_missing" as const };

    const customer = await resolveCustomer(tx, input.customer);
    if (!customer) return { outcome: "org_missing" as const };

    const [vote] = await tx
      .insert(votes)
      .values({ suggestionId: input.suggestionId, ...customer, castByRole: input.role, note: input.note || null })
      .onConflictDoNothing()
      .returning();
    if (vote) return { outcome: "created" as const, vote };

    const [existing] = await tx
      .select()
      .from(votes)
      .where(
        and(
          eq(votes.suggestionId, input.suggestionId),
          customer.personId ? eq(votes.personId, customer.personId) : and(isNull(votes.personId), eq(votes.orgId, customer.orgId!)),
        ),
      );
    return { outcome: "exists" as const, vote: existing };
  });
}

/**
 * The vote's person and org. An org vote has no person. An email finds the person, or creates them
 * (and their org from the domain, none for free-mail) the way ingest does. A known person keeps
 * their stored name and org. Null when the org doesn't exist.
 */
async function resolveCustomer(tx: Executor, customer: VoteCustomer) {
  if ("orgId" in customer) {
    const [org] = await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, customer.orgId));
    return org ? { personId: null, orgId: org.id } : null;
  }
  const email = customer.email.trim().toLowerCase();
  const [known] = await tx.select({ id: people.id, orgId: people.orgId }).from(people).where(eq(people.email, email));
  if (known) return { personId: known.id, orgId: known.orgId };
  const orgId = await upsertOrg(tx, email);
  const personId = await upsertPerson(tx, email, customer.name?.trim() || null, orgId);
  return { personId, orgId };
}

/** Deletes a vote. Deleting one that's already gone does nothing. */
export async function removeVote(db: Executor, id: string): Promise<void> {
  await db.delete(votes).where(eq(votes.id, id));
}

function votesOn(db: Executor, suggestionId: string) {
  return db
    .select({
      id: votes.id,
      personName: people.name,
      personEmail: people.email,
      orgName: organizations.name,
      castByRole: votes.castByRole,
      note: votes.note,
      createdAt: votes.createdAt,
    })
    .from(votes)
    .leftJoin(people, eq(people.id, votes.personId))
    .leftJoin(organizations, eq(organizations.id, votes.orgId))
    .where(eq(votes.suggestionId, suggestionId))
    .orderBy(asc(votes.createdAt), asc(votes.id));
}

/** A suggestion's votes for the PM, oldest first: who, their org, who cast it, and the note. */
export async function listVotes(db: Executor, suggestionId: string) {
  return votesOn(db, suggestionId);
}

/**
 * What sales may see of a suggestion's votes (PRD Users): the org name, or "A customer" for a
 * free-mail person, and who cast it. Never a name, email or note. An explicit allowlist, as D-148.
 */
export type SalesVoter = { id: string; label: string; castByRole: VoteRole };

export async function listSalesVoters(db: Executor, suggestionId: string): Promise<SalesVoter[]> {
  const rows = await votesOn(db, suggestionId);
  return rows.map((v) => ({ id: v.id, label: v.orgName ?? "A customer", castByRole: v.castByRole }));
}

/** Up to 10 orgs whose name or domain contains `q`, ignoring case, by name. */
export async function searchOrgs(db: Executor, q: string) {
  const pattern = `%${likeLiteral(q)}%`;
  return db
    .select({ id: organizations.id, name: organizations.name, domain: organizations.domain })
    .from(organizations)
    .where(or(ilike(organizations.name, pattern), ilike(organizations.domain, pattern)))
    .orderBy(asc(organizations.name), asc(organizations.id))
    .limit(10);
}
