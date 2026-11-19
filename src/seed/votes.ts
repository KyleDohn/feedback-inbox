import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { organizations, people, suggestions } from "@/db/schema";
import { castVote, type VoteRole } from "@/votes/votes";

/**
 * Hand-written votes added after the snapshot (`seed/votes.json`, issue 11). The eval that makes the
 * snapshot casts no votes, so they live apart and are keyed by suggestion title plus an org domain
 * or a person's email, which survive a re-export where ids don't.
 */
export type SeedVote = { suggestion: string; role: VoteRole; note?: string } & ({ org: string } | { email: string });
export type SeedVotes = { votes: readonly SeedVote[] };

/** Casts every seed vote in one transaction. Throws, adding none, when any key doesn't resolve. */
export async function loadSeedVotes(db: Db, seed: SeedVotes) {
  await db.transaction(async (tx) => {
    for (const v of seed.votes) {
      const found = await tx.select({ id: suggestions.id }).from(suggestions).where(eq(suggestions.title, v.suggestion));
      if (found.length !== 1) throw new Error(`seed/votes.json: ${found.length} suggestions titled "${v.suggestion}", expected 1`);

      let customer;
      if ("org" in v) {
        const [org] = await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.domain, v.org));
        if (!org) throw new Error(`seed/votes.json: no organization with domain ${v.org}`);
        customer = { orgId: org.id };
      } else {
        const [person] = await tx.select({ id: people.id }).from(people).where(eq(people.email, v.email));
        if (!person) throw new Error(`seed/votes.json: no person with email ${v.email}`);
        customer = { email: v.email };
      }
      await castVote(tx, { suggestionId: found[0].id, customer, role: v.role, note: v.note });
    }
  });
}
