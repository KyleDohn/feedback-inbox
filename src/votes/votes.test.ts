import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { organizations, requests, suggestions } from "@/db/schema";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { getSuggestion } from "@/queries/suggestions";
import { castVote, listSalesVoters, listVotes, removeVote } from "./votes";

async function bucket(title = "Export reports to CSV") {
  const [s] = await getDb().insert(suggestions).values({ title, createdBy: "model" }).returning({ id: suggestions.id });
  return s.id;
}

async function org(name: string, domain: string) {
  const [o] = await getDb().insert(organizations).values({ name, domain }).returning({ id: organizations.id });
  return o.id;
}

/** One message from `email` with one request placed in `suggestionId`. */
async function mention(email: string, suggestionId: string) {
  const queue = bossJobQueue(await getProducerBoss());
  const { messageId } = await ingestForm(
    { db: getDb(), queue },
    { name: email.split("@")[0], email, body: "an ask", idempotencyKey: randomUUID() },
  );
  await getDb().insert(requests).values({ messageId, suggestionId, title: "t", summary: "s", quote: "q", assignedBy: "model" });
}

const rank = async (id: string) => {
  const s = await getSuggestion(getDb(), id);
  return { people: s?.people, orgs: s?.orgs, mentions: s?.mentions, votes: s?.votes };
};

describe("castVote and rank", () => {
  it("counts an org vote in orgs and votes, not in people or mentions", async () => {
    const id = await bucket();
    await mention("ada@globex.test", id);
    const acme = await org("Acme", "acme.test");

    const result = await castVote(getDb(), { suggestionId: id, customer: { orgId: acme }, role: "sales" });

    expect(result.outcome).toBe("created");
    expect(await rank(id)).toEqual({ people: 1, orgs: 2, mentions: 1, votes: 1 });
  });

  it("counts a vote for a new person in people and orgs, creating them from the email like ingest", async () => {
    const id = await bucket();

    const result = await castVote(getDb(), { suggestionId: id, customer: { email: "Jo@Initech.test", name: "Jo" }, role: "sales" });

    expect(result).toMatchObject({ outcome: "created", vote: { castByRole: "sales" } });
    expect(await rank(id)).toEqual({ people: 1, orgs: 1, mentions: 0, votes: 1 });
    const again = await castVote(getDb(), { suggestionId: id, customer: { orgId: result.outcome === "created" ? result.vote.orgId! : "" }, role: "pm" });
    expect(again.outcome).toBe("created"); // the org initech.test now exists
  });

  it("gives a free-mail voter no org and counts them as their own org", async () => {
    const id = await bucket();

    const result = await castVote(getDb(), { suggestionId: id, customer: { email: "sam@gmail.com" }, role: "sales" });

    expect(result).toMatchObject({ outcome: "created", vote: { orgId: null } });
    expect(await rank(id)).toEqual({ people: 1, orgs: 1, mentions: 0, votes: 1 });
  });

  it("adds nothing to people or orgs for a customer who already emailed about it", async () => {
    const id = await bucket();
    await mention("ada@acme.test", id);

    await castVote(getDb(), { suggestionId: id, customer: { email: "ada@acme.test" }, role: "sales" });

    expect(await rank(id)).toEqual({ people: 1, orgs: 1, mentions: 1, votes: 1 });
  });
});

describe("castVote repeats and missing targets", () => {
  it("answers exists for the same person voting twice, keeps the first note, and counts once", async () => {
    const id = await bucket();
    const first = await castVote(getDb(), { suggestionId: id, customer: { email: "jo@initech.test" }, role: "sales", note: "on a call" });

    const second = await castVote(getDb(), { suggestionId: id, customer: { email: "JO@initech.test" }, role: "pm", note: "again" });

    expect(second).toMatchObject({ outcome: "exists", vote: { note: "on a call", castByRole: "sales" } });
    expect(second.outcome === "exists" && first.outcome === "created" && second.vote.id).toBe(first.outcome === "created" && first.vote.id);
    expect(await rank(id)).toMatchObject({ votes: 1 });
  });

  it("answers exists for the same org voting twice", async () => {
    const id = await bucket();
    const acme = await org("Acme", "acme.test");
    await castVote(getDb(), { suggestionId: id, customer: { orgId: acme }, role: "sales" });

    const second = await castVote(getDb(), { suggestionId: id, customer: { orgId: acme }, role: "sales" });

    expect(second.outcome).toBe("exists");
    expect(await rank(id)).toMatchObject({ orgs: 1, votes: 1 });
  });

  it("keeps an org vote and a vote for a person at that org as two votes, one org", async () => {
    const id = await bucket();
    const acme = await org("Acme", "acme.test");
    await castVote(getDb(), { suggestionId: id, customer: { orgId: acme }, role: "sales" });

    await castVote(getDb(), { suggestionId: id, customer: { email: "ada@acme.test" }, role: "sales" });

    expect(await rank(id)).toEqual({ people: 1, orgs: 1, mentions: 0, votes: 2 });
  });

  it("answers suggestion_missing and org_missing without writing anything", async () => {
    const id = await bucket();
    const acme = await org("Acme", "acme.test");

    expect((await castVote(getDb(), { suggestionId: randomUUID(), customer: { orgId: acme }, role: "sales" })).outcome).toBe("suggestion_missing");
    expect((await castVote(getDb(), { suggestionId: id, customer: { orgId: randomUUID() }, role: "sales" })).outcome).toBe("org_missing");
    expect(await rank(id)).toMatchObject({ votes: 0 });
  });
});

describe("removeVote", () => {
  it("removes a vote from the counts, and removing it again is a no-op", async () => {
    const id = await bucket();
    const cast = await castVote(getDb(), { suggestionId: id, customer: { email: "jo@initech.test" }, role: "sales" });
    const voteId = cast.outcome === "created" ? cast.vote.id : "";

    await removeVote(getDb(), voteId);
    await removeVote(getDb(), voteId);

    expect(await rank(id)).toEqual({ people: 0, orgs: 0, mentions: 0, votes: 0 });
  });
});

describe("vote lists", () => {
  it("gives the PM each vote with the person, org, role and note, oldest first", async () => {
    const id = await bucket();
    const acme = await org("Acme", "acme.test");
    await castVote(getDb(), { suggestionId: id, customer: { orgId: acme }, role: "sales", note: "QBR" });
    await castVote(getDb(), { suggestionId: id, customer: { email: "jo@initech.test", name: "Jo Park" }, role: "pm" });

    expect(await listVotes(getDb(), id)).toMatchObject([
      { personName: null, personEmail: null, orgName: "Acme", castByRole: "sales", note: "QBR" },
      { personName: "Jo Park", personEmail: "jo@initech.test", orgName: "initech.test", castByRole: "pm", note: null },
    ]);
  });

  it("gives sales only an org name or 'A customer' as the label, and who cast it", async () => {
    const id = await bucket();
    const acme = await org("Acme", "acme.test");
    await castVote(getDb(), { suggestionId: id, customer: { orgId: acme }, role: "sales", note: "named Jo" });
    await castVote(getDb(), { suggestionId: id, customer: { email: "ben@initech.test", name: "Ben" }, role: "sales" });
    await castVote(getDb(), { suggestionId: id, customer: { email: "sam@gmail.com", name: "Sam" }, role: "pm" });

    const voters = await listSalesVoters(getDb(), id);

    expect(voters.map((v) => ({ label: v.label, castByRole: v.castByRole }))).toEqual([
      { label: "Acme", castByRole: "sales" },
      { label: "initech.test", castByRole: "sales" },
      { label: "A customer", castByRole: "pm" },
    ]);
  });
});
