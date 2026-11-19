import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { fakeEmbedder, fakeMatcher, wholeBodyExtractor } from "../../../../test/fakes";
import { runExtract, runMatch } from "@/pipeline/stages";
import { and, eq, ne } from "drizzle-orm";
import { requests, suggestions } from "@/db/schema";
import { GET as getSales } from "./suggestions/route";
import { GET as getSalesVoters } from "./suggestions/[id]/votes/route";
import { castVote } from "@/votes/votes";

function req(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://test${path}`, { headers });
}

const sales = { "x-role": "sales" };

// Every request starts its own suggestion, so each processed message is its own row.
const alwaysNew = fakeMatcher((r) => ({ decision: "new", newTitle: r.title, reason: "a new ask" })).matcher;

async function processed(email: string, body: string, name = "Someone") {
  const deps = { db: getDb(), queue: bossJobQueue(await getProducerBoss()), extractor: wholeBodyExtractor, embedder: fakeEmbedder, matcher: alwaysNew };
  const { messageId } = await ingestForm(deps, { name, email, body, idempotencyKey: randomUUID() });
  await runExtract(deps, messageId);
  await runMatch(deps, messageId);
  return messageId;
}

describe("GET /api/sales/suggestions access", () => {
  it.each([[{}], [{ "x-role": "customer", "x-person-email": "ada@acme.test" }], [{ "x-role": "admin" }]])(
    "refuses anyone but sales and the PM (%o)",
    async (headers) => {
      expect((await getSales(req("/api/sales/suggestions", headers))).status).toBe(403);
    },
  );

  it.each([[{ "x-role": "sales" }], [{ "x-role": "pm" }]])("answers sales and the PM (%o)", async (headers) => {
    const res = await getSales(req("/api/sales/suggestions", headers));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestions: [], roadmap: [] });
  });
});

describe("GET /api/sales/suggestions counts and sort", () => {
  it("counts people, orgs and mentions the same way as the PM list", async () => {
    const first = await processed("ada@acme.test", "Dark mode, please.");
    const { suggestionId } = (await getDb().select().from(requests).where(eq(requests.messageId, first)))[0];
    for (const [email, text] of [["bo@acme.test", "Dark theme?"], ["cy@gmail.com", "Night mode"], ["cy@gmail.com", "Night mode again"]]) {
      const id = await processed(email, text);
      await getDb().update(requests).set({ suggestionId }).where(eq(requests.messageId, id));
    }
    await getDb().delete(suggestions).where(ne(suggestions.id, suggestionId!));

    const { suggestions: rows } = await (await getSales(req("/api/sales/suggestions", sales))).json();

    expect(rows).toMatchObject([{ title: "Dark mode, please.", people: 3, orgs: 2, mentions: 4, status: "open" }]);
  });

  it("sorts by the requested order, people by default", async () => {
    const solo = await processed("ada@acme.test", "Dark mode, please.");
    await processed("bo@globex.test", "Export to CSV.");
    const extra = await processed("cy@initech.test", "CSV again");
    const csv = (await getDb().select().from(requests).where(eq(requests.messageId, extra)))[0].suggestionId!;
    const [dark] = await getDb().select().from(requests).where(eq(requests.messageId, solo));
    await getDb().update(requests).set({ suggestionId: csv }).where(ne(requests.messageId, solo));
    await getDb().delete(suggestions).where(and(ne(suggestions.id, csv), ne(suggestions.id, dark.suggestionId!)));
    const titles = async (q: string) =>
      (await (await getSales(req(`/api/sales/suggestions${q}`, sales))).json()).suggestions.map((s: { title: string }) => s.title);

    expect(await titles("")).toEqual(["CSV again", "Dark mode, please."]);
    expect(await titles("?sort=newest")).toEqual(["CSV again", "Dark mode, please."]);
    await getDb().update(suggestions).set({ createdAt: new Date("2020-01-01") }).where(eq(suggestions.id, csv));
    expect(await titles("?sort=newest")).toEqual(["Dark mode, please.", "CSV again"]);
    expect(await titles("?sort=people")).toEqual(["CSV again", "Dark mode, please."]);
  });

  it("refuses an unknown sort", async () => {
    const res = await getSales(req("/api/sales/suggestions?sort=votes", sales));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "validation", fields: { sort: "must be one of people, orgs, mentions, newest" } });
  });
});

describe("GET /api/sales/suggestions search", () => {
  const titles = async (q: string) =>
    (await (await getSales(req(`/api/sales/suggestions?q=${encodeURIComponent(q)}`, sales))).json()).suggestions
      .map((s: { title: string }) => s.title)
      .sort();

  it("finds titles containing the text, ignoring case and surrounding spaces", async () => {
    await processed("ada@acme.test", "Dark mode, please.");
    await processed("bo@globex.test", "Export to CSV.");

    expect(await titles("  DARK ")).toEqual(["Dark mode, please."]);
    expect(await titles("csv")).toEqual(["Export to CSV."]);
    expect(await titles("nothing like it")).toEqual([]);
  });

  it("lists everything for blank text", async () => {
    await processed("ada@acme.test", "Dark mode, please.");
    await processed("bo@globex.test", "Export to CSV.");

    expect(await titles("   ")).toEqual(["Dark mode, please.", "Export to CSV."]);
  });

  it("takes % and _ literally", async () => {
    await processed("ada@acme.test", "Show 100% of costs");
    await processed("bo@globex.test", "Rename user_id field");
    await processed("cy@initech.test", "Dark mode");

    expect(await titles("%")).toEqual(["Show 100% of costs"]);
    expect(await titles("_")).toEqual(["Rename user_id field"]);
  });

  it("refuses text over 200 characters", async () => {
    const res = await getSales(req(`/api/sales/suggestions?q=${"a".repeat(201)}`, sales));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "validation", fields: { q: "at most 200 characters" } });
  });

  it("leaves the roadmap unfiltered", async () => {
    await processed("ada@acme.test", "Dark mode, please.");
    await getDb().update(suggestions).set({ status: "roadmap", roadmapPosition: 1 });

    const json = await (await getSales(req("/api/sales/suggestions?q=csv", sales))).json();

    expect(json.suggestions).toEqual([]);
    expect(json.roadmap).toMatchObject([{ title: "Dark mode, please." }]);
  });
});

describe("GET /api/sales/suggestions roadmap", () => {
  it("lists only roadmap items, in the PM's order, and follows a status change on the next read", async () => {
    const ids: Record<string, string> = {};
    for (const [email, text] of [["ada@acme.test", "Webhooks"], ["bo@globex.test", "SSO"], ["cy@initech.test", "Dark mode"]]) {
      const m = await processed(email, text);
      ids[text] = (await getDb().select().from(requests).where(eq(requests.messageId, m)))[0].suggestionId!;
    }
    await getDb().update(suggestions).set({ status: "roadmap", roadmapPosition: 1 }).where(eq(suggestions.id, ids.Webhooks));
    await getDb().update(suggestions).set({ status: "roadmap", roadmapPosition: 2 }).where(eq(suggestions.id, ids.SSO));
    const roadmap = async () =>
      (await (await getSales(req("/api/sales/suggestions", sales))).json()).roadmap.map((s: { title: string }) => s.title);

    // Newest first would put SSO ahead, so this order can only come from roadmap_position.
    expect(await roadmap()).toEqual(["Webhooks", "SSO"]);
    await getDb().update(suggestions).set({ status: "passed", roadmapPosition: null }).where(eq(suggestions.id, ids.Webhooks));
    expect(await roadmap()).toEqual(["SSO"]);
  });
});

describe("GET /api/sales/suggestions shape", () => {
  const ALLOWED = ["id", "mentions", "orgs", "people", "roadmapPosition", "status", "title", "votes"];

  it("gives each row only the allowed fields, and no name, email, org, quote or body anywhere", async () => {
    const body = "Dark mode, please.\nWe read the dashboard late at night. Call me on 555-0100.";
    await processed("grace.hopper@acme.test", body, "Grace Hopper");
    const [s] = (await (await getSales(req("/api/sales/suggestions", { "x-role": "pm" }))).json()).suggestions;
    await (await import("./../suggestions/[id]/route")).PATCH(
      new Request(`http://test/api/suggestions/${s.id}`, { method: "PATCH", headers: { "x-role": "pm" }, body: JSON.stringify({ status: "roadmap" }) }),
      { params: Promise.resolve({ id: s.id }) },
    );

    const json = await (await getSales(req("/api/sales/suggestions", sales))).json();

    expect(json.suggestions).toHaveLength(1);
    expect(json.roadmap).toHaveLength(1);
    for (const row of [...json.suggestions, ...json.roadmap]) expect(Object.keys(row).sort()).toEqual(ALLOWED);
    const text = JSON.stringify(json);
    for (const secret of ["Grace", "Hopper", "grace.hopper", "acme", "late at night", "555-0100"]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("GET /api/sales/suggestions/:id/votes", () => {
  const voters = (id: string, headers: Record<string, string> = sales) =>
    getSalesVoters(req(`/api/sales/suggestions/${id}/votes`, headers), { params: Promise.resolve({ id }) });

  it("gives only each vote's id, label and who cast it, never a name, email or note", async () => {
    const m = await processed("ada@acme.test", "Dark mode, please.");
    const { suggestionId } = (await getDb().select().from(requests).where(eq(requests.messageId, m)))[0];
    await castVote(getDb(), { suggestionId: suggestionId!, customer: { email: "jo.park@initech.test", name: "Jo Park" }, role: "pm", note: "Jo said on the QBR" });
    await castVote(getDb(), { suggestionId: suggestionId!, customer: { email: "sam.lee@gmail.com", name: "Sam Lee" }, role: "sales" });

    const res = await voters(suggestionId!);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.votes.map((v: object) => Object.keys(v).sort())).toEqual([["castByRole", "id", "label"], ["castByRole", "id", "label"]]);
    expect(json.votes.map((v: { label: string }) => v.label)).toEqual(["initech.test", "A customer"]);
    const text = JSON.stringify(json);
    for (const secret of ["Jo", "Park", "jo.park", "QBR", "Sam", "sam.lee", "gmail"]) expect(text).not.toContain(secret);
  });

  it("answers the PM, refuses a customer, and 404s an unknown suggestion", async () => {
    const id = randomUUID();
    expect((await voters(id, { "x-role": "customer", "x-person-email": "a@b.test" })).status).toBe(403);
    expect((await voters(id, { "x-role": "pm" })).status).toBe(404);
    expect((await voters("nope")).status).toBe(404);
  });
});
