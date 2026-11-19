import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { organizations, requests, suggestions } from "@/db/schema";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { getSuggestion } from "@/queries/suggestions";
import { castVote } from "./votes";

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
