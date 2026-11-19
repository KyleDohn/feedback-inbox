import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { requests, suggestions } from "@/db/schema";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { listRequestsForSuggestion } from "@/queries/requests";
import { getSuggestion, listRoadmap, listSuggestions } from "@/queries/suggestions";
import {
  createSuggestionWithRequests,
  markReviewed,
  mergeSuggestion,
  moveRequests,
  setRoadmapOrder,
  updateSuggestion,
} from "./curation";
import { castVote, listVotes } from "@/votes/votes";

async function bucket(title: string, extra: Partial<typeof suggestions.$inferInsert> = {}) {
  const [s] = await getDb()
    .insert(suggestions)
    .values({ title, createdBy: "model", ...extra })
    .returning({ id: suggestions.id });
  return s.id;
}

/** One message from `email` with one model-placed request in `suggestionId`. Returns the request id. */
async function mention(email: string, suggestionId: string) {
  const queue = bossJobQueue(await getProducerBoss());
  const { messageId } = await ingestForm(
    { db: getDb(), queue },
    { name: email.split("@")[0], email, body: "an ask", idempotencyKey: randomUUID() },
  );
  const [r] = await getDb()
    .insert(requests)
    .values({ messageId, suggestionId, title: "t", summary: "s", quote: "q", assignedBy: "model", matchReason: "model said so" })
    .returning({ id: requests.id });
  return r.id;
}

describe("mergeSuggestion", () => {
  it("moves every request into the target as PM-placed, deletes the source and updates rank counts", async () => {
    const a = await bucket("Export to CSV");
    const b = await bucket("Export reports to spreadsheet");
    await mention("ada@acme.test", a);
    await mention("bo@globex.test", a);
    await mention("cy@initech.test", b);

    expect(await mergeSuggestion(getDb(), a, b)).toEqual({ outcome: "merged", moved: 2 });

    expect(await getSuggestion(getDb(), a)).toBeUndefined();
    expect(await getSuggestion(getDb(), b)).toMatchObject({ people: 3, orgs: 3, mentions: 3 });
    const moved = await listRequestsForSuggestion(getDb(), b);
    expect(moved.filter((r) => r.assignedBy === "pm")).toHaveLength(2);
    expect(moved.every((r) => r.matchReason === "model said so")).toBe(true);
  });

  it("is a no-op when repeated after the source is gone", async () => {
    const a = await bucket("A");
    const b = await bucket("B");
    await mention("ada@acme.test", a);
    await mergeSuggestion(getDb(), a, b);

    expect(await mergeSuggestion(getDb(), a, b)).toEqual({ outcome: "source_missing" });
    expect(await listSuggestions(getDb())).toMatchObject([{ id: b, mentions: 1 }]);
  });

  it("refuses a missing target and a merge into itself, changing nothing", async () => {
    const a = await bucket("A");
    await mention("ada@acme.test", a);

    expect(await mergeSuggestion(getDb(), a, randomUUID())).toEqual({ outcome: "target_missing" });
    expect(await mergeSuggestion(getDb(), a, a)).toEqual({ outcome: "same" });
    expect(await getSuggestion(getDb(), a)).toMatchObject({ mentions: 1 });
  });
});

describe("moveRequests", () => {
  it("moves requests as PM-placed, keeps the source while it has requests, and updates rank counts", async () => {
    const a = await bucket("A");
    const b = await bucket("B");
    const r1 = await mention("ada@acme.test", a);
    await mention("bo@globex.test", a);

    expect(await moveRequests(getDb(), [r1], b)).toEqual({ outcome: "moved", moved: 1, deleted: [] });

    expect(await getSuggestion(getDb(), a)).toMatchObject({ mentions: 1 });
    expect(await getSuggestion(getDb(), b)).toMatchObject({ mentions: 1 });
    expect(await listRequestsForSuggestion(getDb(), b)).toMatchObject([{ id: r1, assignedBy: "pm", matchReason: "model said so" }]);
  });

  it("deletes a source it empties, and is a no-op when repeated", async () => {
    const a = await bucket("A");
    const b = await bucket("B");
    const c = await bucket("C");
    const r1 = await mention("ada@acme.test", a);
    const r2 = await mention("bo@globex.test", b);
    await mention("cy@initech.test", b);

    expect(await moveRequests(getDb(), [r1, r2], c)).toEqual({ outcome: "moved", moved: 2, deleted: [a] });
    expect(await moveRequests(getDb(), [r1, r2], c)).toEqual({ outcome: "moved", moved: 0, deleted: [] });

    expect(await getSuggestion(getDb(), a)).toBeUndefined();
    expect(await getSuggestion(getDb(), b)).toMatchObject({ mentions: 1 });
    expect(await getSuggestion(getDb(), c)).toMatchObject({ mentions: 2 });
  });

  it("refuses a missing target or unknown request, changing nothing", async () => {
    const a = await bucket("A");
    const r1 = await mention("ada@acme.test", a);

    expect(await moveRequests(getDb(), [r1], randomUUID())).toEqual({ outcome: "target_missing" });
    expect(await moveRequests(getDb(), [r1, randomUUID()], a)).toEqual({ outcome: "request_missing" });
    expect(await getSuggestion(getDb(), a)).toMatchObject({ mentions: 1 });
  });
});

describe("createSuggestionWithRequests", () => {
  it("creates a reviewed PM suggestion holding the requests, deleting a source it empties", async () => {
    const a = await bucket("A");
    const r1 = await mention("ada@acme.test", a);
    const id = randomUUID();

    expect(await createSuggestionWithRequests(getDb(), { id, title: "Webhooks", requestIds: [r1] })).toEqual({
      outcome: "created",
      moved: 1,
      deleted: [a],
    });

    expect(await listSuggestions(getDb())).toMatchObject([{ id, title: "Webhooks", createdBy: "pm", mentions: 1 }]);
    expect((await getSuggestion(getDb(), id))?.reviewedAt).not.toBeNull();
  });

  it("is a no-op when repeated with the same id", async () => {
    const a = await bucket("A");
    const r1 = await mention("ada@acme.test", a);
    await mention("bo@globex.test", a);
    const id = randomUUID();
    await createSuggestionWithRequests(getDb(), { id, title: "Webhooks", requestIds: [r1] });

    expect(await createSuggestionWithRequests(getDb(), { id, title: "Webhooks", requestIds: [r1] })).toEqual({
      outcome: "exists",
    });
    expect(await getSuggestion(getDb(), id)).toMatchObject({ mentions: 1 });
  });

  it("refuses unknown requests without creating anything", async () => {
    expect(
      await createSuggestionWithRequests(getDb(), { id: randomUUID(), title: "X", requestIds: [randomUUID()] }),
    ).toEqual({ outcome: "request_missing" });
    expect(await listSuggestions(getDb())).toEqual([]);
  });
});

const roadmapIds = async () => (await listRoadmap(getDb())).map((s) => s.id);

describe("updateSuggestion", () => {
  it("renames and marks the suggestion reviewed", async () => {
    const a = await bucket("Send webhooks on shipment delivery");

    expect(await updateSuggestion(getDb(), a, { title: "Webhooks" })).toEqual({ outcome: "updated" });

    expect(await getSuggestion(getDb(), a)).toMatchObject({ title: "Webhooks", reviewedAt: expect.any(Date) });
  });

  it("appends a suggestion joining the roadmap to the end, and repeating changes nothing", async () => {
    const a = await bucket("A");
    const b = await bucket("B");
    await updateSuggestion(getDb(), a, { status: "roadmap" });
    await updateSuggestion(getDb(), b, { status: "roadmap" });
    await updateSuggestion(getDb(), a, { status: "roadmap" });

    expect(await listRoadmap(getDb())).toMatchObject([
      { id: a, roadmapPosition: 1 },
      { id: b, roadmapPosition: 2 },
    ]);
  });

  it("closes up the roadmap when a suggestion leaves it", async () => {
    const [a, b, c] = [await bucket("A"), await bucket("B"), await bucket("C")];
    for (const id of [a, b, c]) await updateSuggestion(getDb(), id, { status: "roadmap" });

    await updateSuggestion(getDb(), a, { status: "passed" });

    expect(await listRoadmap(getDb())).toMatchObject([
      { id: b, roadmapPosition: 1 },
      { id: c, roadmapPosition: 2 },
    ]);
    expect(await getSuggestion(getDb(), a)).toMatchObject({ status: "passed" });
  });

  it("answers missing for an unknown suggestion", async () => {
    expect(await updateSuggestion(getDb(), randomUUID(), { title: "X" })).toEqual({ outcome: "missing" });
  });
});

describe("roadmap and deletion", () => {
  it("closes up the roadmap when a merge deletes a roadmap suggestion", async () => {
    const [a, b, c] = [await bucket("A"), await bucket("B"), await bucket("C")];
    for (const id of [a, b, c]) await updateSuggestion(getDb(), id, { status: "roadmap" });
    await mention("ada@acme.test", a);

    await mergeSuggestion(getDb(), a, c);

    expect(await listRoadmap(getDb())).toMatchObject([
      { id: b, roadmapPosition: 1 },
      { id: c, roadmapPosition: 2 },
    ]);
  });
});

describe("setRoadmapOrder", () => {
  it("sets the whole order, and repeating changes nothing", async () => {
    const [a, b, c] = [await bucket("A"), await bucket("B"), await bucket("C")];
    for (const id of [a, b, c]) await updateSuggestion(getDb(), id, { status: "roadmap" });

    expect(await setRoadmapOrder(getDb(), [c, a, b])).toEqual({ outcome: "ordered" });
    expect(await setRoadmapOrder(getDb(), [c, a, b])).toEqual({ outcome: "ordered" });

    expect(await roadmapIds()).toEqual([c, a, b]);
  });

  it("refuses an order that isn't exactly the current roadmap", async () => {
    const [a, b, c] = [await bucket("A"), await bucket("B"), await bucket("C")];
    for (const id of [a, b]) await updateSuggestion(getDb(), id, { status: "roadmap" });

    expect(await setRoadmapOrder(getDb(), [b])).toEqual({ outcome: "mismatch" });
    expect(await setRoadmapOrder(getDb(), [b, a, c])).toEqual({ outcome: "mismatch" });
    expect(await setRoadmapOrder(getDb(), [b, b])).toEqual({ outcome: "mismatch" });
    expect(await roadmapIds()).toEqual([a, b]);
  });

  it("lists roadmap suggestions with rank counts", async () => {
    const a = await bucket("A");
    await mention("ada@acme.test", a);
    await updateSuggestion(getDb(), a, { status: "roadmap" });

    expect(await listRoadmap(getDb())).toMatchObject([{ id: a, title: "A", people: 1, orgs: 1, mentions: 1 }]);
  });
});

describe("markReviewed", () => {
  it("sets reviewed_at once and keeps the first time on repeat", async () => {
    const a = await bucket("A");

    expect(await markReviewed(getDb(), a)).toEqual({ outcome: "reviewed" });
    const first = (await getSuggestion(getDb(), a))?.reviewedAt;
    await markReviewed(getDb(), a);

    expect(first).toBeInstanceOf(Date);
    expect((await getSuggestion(getDb(), a))?.reviewedAt).toEqual(first);
    expect(await markReviewed(getDb(), randomUUID())).toEqual({ outcome: "missing" });
  });
});

describe("votes follow curation", () => {
  const vote = (suggestionId: string, email: string) =>
    castVote(getDb(), { suggestionId, customer: { email }, role: "sales" });

  it("moves votes on a merge, collapsing a customer who voted on both into one vote", async () => {
    const a = await bucket("A");
    const b = await bucket("B");
    await mention("ada@acme.test", a);
    await mention("bo@globex.test", b);
    await vote(a, "jo@initech.test");
    await vote(a, "kim@hooli.test");
    await vote(b, "jo@initech.test");

    await mergeSuggestion(getDb(), a, b);

    expect(await getSuggestion(getDb(), b)).toMatchObject({ people: 4, orgs: 4, mentions: 2, votes: 2 });
  });

  it("carries a suggestion's votes to the target of a move that empties it", async () => {
    const a = await bucket("A");
    const b = await bucket("B");
    const r = await mention("ada@acme.test", a);
    await vote(a, "jo@initech.test");
    await vote(a, "kim@hooli.test");
    await vote(b, "jo@initech.test");

    await moveRequests(getDb(), [r], b);

    expect(await getSuggestion(getDb(), a)).toBeUndefined();
    expect(await listVotes(getDb(), b)).toHaveLength(2);
  });

  it("carries votes into a new suggestion created from the only request", async () => {
    const a = await bucket("A");
    const r = await mention("ada@acme.test", a);
    await vote(a, "jo@initech.test");
    const id = randomUUID();

    await createSuggestionWithRequests(getDb(), { id, title: "New", requestIds: [r] });

    expect(await getSuggestion(getDb(), id)).toMatchObject({ people: 2, votes: 1 });
  });

  it("leaves votes where they are when a move doesn't empty the source", async () => {
    const a = await bucket("A");
    const b = await bucket("B");
    const r = await mention("ada@acme.test", a);
    await mention("bo@globex.test", a);
    await vote(a, "jo@initech.test");

    await moveRequests(getDb(), [r], b);

    expect(await getSuggestion(getDb(), a)).toMatchObject({ votes: 1 });
    expect(await getSuggestion(getDb(), b)).toMatchObject({ votes: 0 });
  });
});
