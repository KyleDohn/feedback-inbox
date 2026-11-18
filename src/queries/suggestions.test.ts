import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { requests, suggestions } from "@/db/schema";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { listSuggestions } from "./suggestions";

async function bucket(title: string, createdAt = new Date()) {
  const [s] = await getDb().insert(suggestions).values({ title, createdBy: "model", createdAt }).returning({ id: suggestions.id });
  return s.id;
}

/** One message from `email`, with one placed request per bucket given. */
async function mention(email: string, ...suggestionIds: string[]) {
  const queue = bossJobQueue(await getProducerBoss());
  const { messageId } = await ingestForm(
    { db: getDb(), queue },
    { name: email.split("@")[0], email, body: "an ask", idempotencyKey: randomUUID() },
  );
  for (const suggestionId of suggestionIds) {
    await getDb()
      .insert(requests)
      .values({ messageId, suggestionId, title: "t", summary: "s", quote: "q", assignedBy: "model" });
  }
}

describe("listSuggestions rank counts", () => {
  it("counts three people at one org plus one person sending twice as people=4, orgs=2, mentions=5", async () => {
    const id = await bucket("Export reports to CSV");
    await mention("ada@acme.test", id);
    await mention("bo@acme.test", id);
    await mention("cy@acme.test", id);
    await mention("di@globex.test", id);
    await mention("di@globex.test", id);

    expect(await listSuggestions(getDb())).toMatchObject([{ id, people: 4, orgs: 2, mentions: 5 }]);
  });

  it("counts each free-mail sender as their own org", async () => {
    const id = await bucket("Add dark mode");
    await mention("ada@gmail.com", id);
    await mention("bo@gmail.com", id);

    expect(await listSuggestions(getDb())).toMatchObject([{ people: 2, orgs: 2, mentions: 2 }]);
  });

  it("counts two requests from one message in the same bucket as one mention", async () => {
    const id = await bucket("Add dark mode");
    await mention("ada@acme.test", id, id);

    expect(await listSuggestions(getDb())).toMatchObject([{ people: 1, orgs: 1, mentions: 1 }]);
  });

  it("shows a suggestion with no requests as zeros", async () => {
    await bucket("Empty");

    expect(await listSuggestions(getDb())).toMatchObject([{ people: 0, orgs: 0, mentions: 0 }]);
  });
});

describe("listSuggestions sorting", () => {
  // wide: 3 people at one org, 3 mentions. orgs: 2 people at 2 orgs. chatty: 1 person, 4 messages. fresh: newest, 1 mention.
  async function fixture() {
    const day = (d: number) => new Date(Date.UTC(2026, 10, d));
    const wide = await bucket("wide", day(1));
    const orgs = await bucket("orgs", day(2));
    const chatty = await bucket("chatty", day(3));
    const fresh = await bucket("fresh", day(4));
    for (const p of ["a", "b", "c"]) await mention(`${p}@acme.test`, wide);
    await mention("d@initech.test", orgs);
    await mention("e@globex.test", orgs);
    for (let i = 0; i < 4; i++) await mention("f@umbrella.test", chatty);
    await mention("g@hooli.test", fresh);
  }
  const titles = async (sort?: Parameters<typeof listSuggestions>[1]) =>
    (await listSuggestions(getDb(), sort)).map((s) => s.title);

  it("sorts by people by default, breaking ties by orgs, then mentions, then newest", async () => {
    await fixture();
    expect(await titles()).toEqual(["wide", "orgs", "chatty", "fresh"]);
  });

  it("sorts by orgs", async () => {
    await fixture();
    expect(await titles("orgs")).toEqual(["orgs", "wide", "chatty", "fresh"]);
  });

  it("sorts by mentions", async () => {
    await fixture();
    expect(await titles("mentions")).toEqual(["chatty", "wide", "orgs", "fresh"]);
  });

  it("sorts by newest", async () => {
    await fixture();
    expect(await titles("newest")).toEqual(["fresh", "chatty", "orgs", "wide"]);
  });
});
