import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { requests, suggestions } from "@/db/schema";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { getSuggestion } from "@/queries/suggestions";
import { POST as move } from "./requests/move/route";
import { POST as create } from "./suggestions/route";
import { PATCH as patch } from "./suggestions/[id]/route";
import { POST as merge } from "./suggestions/[id]/merge/route";
import { POST as review } from "./suggestions/[id]/review/route";
import { GET as getRoadmap, PUT as putRoadmap } from "./roadmap/route";

const PM = { "x-role": "pm" };

function call(method: string, path: string, body: unknown, headers: Record<string, string> = PM): Request {
  return new Request(`http://test${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function bucket(title: string) {
  const [s] = await getDb().insert(suggestions).values({ title, createdBy: "model" }).returning({ id: suggestions.id });
  return s.id;
}

async function mention(suggestionId: string) {
  const queue = bossJobQueue(await getProducerBoss());
  const { messageId } = await ingestForm(
    { db: getDb(), queue },
    { name: "Ada", email: "ada@acme.test", body: "an ask", idempotencyKey: randomUUID() },
  );
  const [r] = await getDb()
    .insert(requests)
    .values({ messageId, suggestionId, title: "t", summary: "s", quote: "q", assignedBy: "model" })
    .returning({ id: requests.id });
  return r.id;
}

type Endpoint = [string, (headers: Record<string, string>) => Promise<Response>];
const id = randomUUID();
const ENDPOINTS: Endpoint[] = [
  ["POST /api/requests/move", (h) => move(call("POST", "/api/requests/move", { request_ids: [id], suggestion_id: id }, h))],
  ["POST /api/suggestions", (h) => create(call("POST", "/api/suggestions", { id, title: "X", request_ids: [id] }, h))],
  ["PATCH /api/suggestions/:id", (h) => patch(call("PATCH", `/api/suggestions/${id}`, { title: "X" }, h), params(id))],
  ["POST /api/suggestions/:id/merge", (h) => merge(call("POST", `/api/suggestions/${id}/merge`, { into: id }, h), params(id))],
  ["POST /api/suggestions/:id/review", (h) => review(call("POST", `/api/suggestions/${id}/review`, undefined, h), params(id))],
  ["GET /api/roadmap", (h) => getRoadmap(call("GET", "/api/roadmap", undefined, h))],
  ["PUT /api/roadmap", (h) => putRoadmap(call("PUT", "/api/roadmap", { ids: [] }, h))],
];

describe("curation endpoints", () => {
  const callers: Record<string, string>[] = [{}, { "x-role": "sales" }, { "x-role": "customer", "x-person-email": "ada@acme.test" }];
  it.each(ENDPOINTS.flatMap(([name, fn]) => callers.map((h) => [name, h, fn] as const)))(
    "%s refuses %o with 403",
    async (_name, headers, fn) => {
      expect((await fn(headers)).status).toBe(403);
    },
  );
});

describe("POST /api/requests/move", () => {
  it("moves, reports emptied suggestions, and refuses bad input or unknown ids", async () => {
    const a = await bucket("A");
    const b = await bucket("B");
    const r = await mention(a);
    const send = (body: unknown) => move(call("POST", "/api/requests/move", body));

    const res = await send({ request_ids: [r], suggestion_id: b });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ moved: 1, deleted: [a] });

    expect((await send({ request_ids: [], suggestion_id: b })).status).toBe(400);
    expect((await send({ request_ids: [r], suggestion_id: "nope" })).status).toBe(400);
    expect((await send({ request_ids: [r], suggestion_id: randomUUID() })).status).toBe(404);
    expect((await send({ request_ids: [randomUUID()], suggestion_id: b })).status).toBe(404);
  });
});

describe("POST /api/suggestions", () => {
  it("creates with the client's id, answers 200 on a repeat, and validates the title", async () => {
    const a = await bucket("A");
    const r = await mention(a);
    const newId = randomUUID();
    const send = (body: unknown) => create(call("POST", "/api/suggestions", body));

    const res = await send({ id: newId, title: "  Webhooks  ", request_ids: [r] });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: newId, created: true, moved: 1, deleted: [a] });
    expect(await getSuggestion(getDb(), newId)).toMatchObject({ title: "Webhooks" });

    const again = await send({ id: newId, title: "Webhooks", request_ids: [r] });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ id: newId, created: false });

    expect((await send({ id: randomUUID(), title: " ", request_ids: [r] })).status).toBe(400);
    expect((await send({ id: randomUUID(), title: "x".repeat(201), request_ids: [r] })).status).toBe(400);
    expect((await send({ id: randomUUID(), title: "X", request_ids: [randomUUID()] })).status).toBe(404);
  });
});

describe("POST /api/suggestions/:id/merge", () => {
  it("merges, answers merged:false on a repeat, 404 for a missing target and 400 for itself", async () => {
    const a = await bucket("A");
    const b = await bucket("B");
    await mention(a);
    const send = (source: string, into: unknown) => merge(call("POST", `/api/suggestions/${source}/merge`, { into }), params(source));

    const res = await send(a, b);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ merged: true, moved: 1 });

    const again = await send(a, b);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ merged: false });

    expect((await send(b, randomUUID())).status).toBe(404);
    expect((await send(b, b)).status).toBe(400);
    expect((await send(b, "nope")).status).toBe(400);
  });
});

describe("PATCH /api/suggestions/:id", () => {
  it("renames and sets status, answering the updated suggestion, and validates input", async () => {
    const a = await bucket("A");
    const send = (target: string, body: unknown) => patch(call("PATCH", `/api/suggestions/${target}`, body), params(target));

    const res = await send(a, { title: "Webhooks", status: "roadmap" });
    expect(res.status).toBe(200);
    expect((await res.json()).suggestion).toMatchObject({ id: a, title: "Webhooks", status: "roadmap", roadmapPosition: 1 });

    expect((await send(a, {})).status).toBe(400);
    expect((await send(a, { status: "done" })).status).toBe(400);
    expect((await send(a, { title: "" })).status).toBe(400);
    expect((await send(randomUUID(), { title: "X" })).status).toBe(404);
  });
});

describe("POST /api/suggestions/:id/review", () => {
  it("marks the suggestion reviewed, and 404s an unknown one", async () => {
    const a = await bucket("A");
    const send = (target: string) => review(call("POST", `/api/suggestions/${target}/review`, undefined), params(target));

    expect((await send(a)).status).toBe(200);
    expect((await getSuggestion(getDb(), a))?.reviewedAt).toBeInstanceOf(Date);
    expect((await send(randomUUID())).status).toBe(404);
  });
});

describe("/api/roadmap", () => {
  it("lists the roadmap in order, reorders it, and answers 409 when the set has changed", async () => {
    const a = await bucket("A");
    const b = await bucket("B");
    for (const s of [a, b]) await patch(call("PATCH", `/api/suggestions/${s}`, { status: "roadmap" }), params(s));
    const order = async () => ((await (await getRoadmap(call("GET", "/api/roadmap", undefined))).json()).suggestions as { id: string }[]).map((s) => s.id);

    expect(await order()).toEqual([a, b]);
    expect((await putRoadmap(call("PUT", "/api/roadmap", { ids: [b, a] }))).status).toBe(200);
    expect(await order()).toEqual([b, a]);
    const stale = await putRoadmap(call("PUT", "/api/roadmap", { ids: [a] }));
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: "roadmap_changed" });
  });
});
