import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { organizations, suggestions } from "@/db/schema";
import { POST as postVote } from "./suggestions/[id]/votes/route";
import { DELETE as deleteVote } from "./votes/[id]/route";
import { GET as getOrgs } from "./orgs/route";
import { GET as getSuggestion } from "./suggestions/[id]/route";

const sales = { "x-role": "sales" };
const pm = { "x-role": "pm" };
const customer = { "x-role": "customer", "x-person-email": "ada@acme.test" };

async function bucket(title = "Export to CSV") {
  const [s] = await getDb().insert(suggestions).values({ title, createdBy: "model" }).returning({ id: suggestions.id });
  return s.id;
}

async function org(name: string, domain: string) {
  const [o] = await getDb().insert(organizations).values({ name, domain }).returning({ id: organizations.id });
  return o.id;
}

const vote = (id: string, body: unknown, headers: Record<string, string> = sales) =>
  postVote(new Request(`http://test/api/suggestions/${id}/votes`, { method: "POST", headers, body: JSON.stringify(body) }), {
    params: Promise.resolve({ id }),
  });

const unvote = (id: string, headers: Record<string, string> = sales) =>
  deleteVote(new Request(`http://test/api/votes/${id}`, { method: "DELETE", headers }), { params: Promise.resolve({ id }) });

const orgs = (q: string, headers: Record<string, string> = sales) =>
  getOrgs(new Request(`http://test/api/orgs?q=${encodeURIComponent(q)}`, { headers }));

describe("POST /api/suggestions/:id/votes", () => {
  it("answers 201 with the vote, then 200 with the same vote on a repeat", async () => {
    const id = await bucket();
    const acme = await org("Acme", "acme.test");

    const first = await vote(id, { orgId: acme, note: "  on a call  " });
    const second = await vote(id, { orgId: acme }, pm);

    expect(first.status).toBe(201);
    const { vote: created } = await first.json();
    expect(created).toMatchObject({ suggestionId: id, orgId: acme, personId: null, castByRole: "sales", note: "on a call" });
    expect(second.status).toBe(200);
    expect((await second.json()).vote.id).toBe(created.id);
  });

  it("votes for a person by email, with the PM as caster", async () => {
    const id = await bucket();

    const res = await vote(id, { email: "jo@initech.test", name: "Jo" }, pm);

    expect(res.status).toBe(201);
    expect((await res.json()).vote).toMatchObject({ castByRole: "pm", personId: expect.any(String) });
  });

  it.each([[{}], [{ "x-role": "customer", "x-person-email": "a@b.test" }]])("refuses anyone but sales and the PM (%o)", async (headers) => {
    expect((await vote(await bucket(), { email: "jo@initech.test" }, headers)).status).toBe(403);
  });

  it("answers 404 for an unknown suggestion or org", async () => {
    const acme = await org("Acme", "acme.test");
    expect((await vote(randomUUID(), { orgId: acme })).status).toBe(404);
    expect((await vote("nope", { orgId: acme })).status).toBe(404);
    expect((await vote(await bucket(), { orgId: randomUUID() })).status).toBe(404);
  });

  it.each([
    [{}, "customer"],
    [{ orgId: "x" }, "orgId"],
    [{ email: "not an email" }, "email"],
    [{ email: "jo@initech.test", name: "n".repeat(201) }, "name"],
    [{ email: "jo@initech.test", note: "n".repeat(501) }, "note"],
    [{ email: "jo@initech.test", orgId: "6f1c1b9e-6c1f-4c56-9a39-0a2d7a1a0b11" }, "customer"],
  ])("answers 400 for %o, naming %s", async (body, field) => {
    const res = await vote(await bucket(), body);

    expect(res.status).toBe(400);
    expect((await res.json()).fields).toHaveProperty(field);
  });
});

describe("DELETE /api/votes/:id", () => {
  it("answers 204, and 204 again on a repeat", async () => {
    const id = await bucket();
    const { vote: v } = await (await vote(id, { email: "jo@initech.test" })).json();

    expect((await unvote(v.id)).status).toBe(204);
    expect((await unvote(v.id)).status).toBe(204);
    const detail = await getSuggestion(new Request(`http://test/api/suggestions/${id}`, { headers: pm }), { params: Promise.resolve({ id }) });
    expect((await detail.json()).votes).toEqual([]);
  });

  it("refuses a customer", async () => {
    expect((await unvote(randomUUID(), customer)).status).toBe(403);
  });
});

describe("GET /api/orgs", () => {
  it("matches name or domain ignoring case, by name, at most 10", async () => {
    await org("Acme", "acme.test");
    await org("Globex", "globex-acme.test");
    await org("Initech", "initech.test");
    for (let i = 0; i < 12; i++) await org(`Bulk ${String(i).padStart(2, "0")}`, `bulk${i}.test`);

    const res = await orgs("ACME");

    expect(res.status).toBe(200);
    expect((await res.json()).orgs).toEqual([
      { id: expect.any(String), name: "Acme", domain: "acme.test" },
      { id: expect.any(String), name: "Globex", domain: "globex-acme.test" },
    ]);
    expect((await (await orgs("bulk")).json()).orgs).toHaveLength(10);
  });

  it("refuses a customer and text over 200 characters", async () => {
    expect((await orgs("a", customer)).status).toBe(403);
    expect((await orgs("a".repeat(201))).status).toBe(400);
  });
});

describe("GET /api/suggestions/:id votes", () => {
  it("lists votes for the PM with person, org, role and note", async () => {
    const id = await bucket();
    await vote(id, { email: "jo@initech.test", name: "Jo Park", note: "QBR" });

    const res = await getSuggestion(new Request(`http://test/api/suggestions/${id}`, { headers: pm }), { params: Promise.resolve({ id }) });

    expect((await res.json()).votes).toMatchObject([
      { personName: "Jo Park", personEmail: "jo@initech.test", orgName: "initech.test", castByRole: "sales", note: "QBR" },
    ]);
  });
});
