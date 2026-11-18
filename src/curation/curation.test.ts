import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { requests, suggestions } from "@/db/schema";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { listRequestsForSuggestion } from "@/queries/requests";
import { getSuggestion, listSuggestions } from "@/queries/suggestions";
import { mergeSuggestion } from "./curation";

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
