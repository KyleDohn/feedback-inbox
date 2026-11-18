import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { messages } from "@/db/schema";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss, QUEUES } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { GET as getFailed } from "./failed/route";
import { POST as postRetry } from "./[id]/retry/route";

const PM = { "x-role": "pm" };

async function failed(email: string, body: string, errorCode = "rate_limited") {
  const queue = bossJobQueue(await getProducerBoss());
  const { messageId } = await ingestForm({ db: getDb(), queue }, { name: "Ada Lovelace", email, body, idempotencyKey: randomUUID() });
  await getDb().update(messages).set({ status: "failed", errorCode, attempts: 3 }).where(eq(messages.id, messageId));
  await getDb().execute(sql`DELETE FROM pgboss.job`);
  return messageId;
}

const list = (headers: Record<string, string>) => getFailed(new Request("http://test/api/messages/failed", { headers }));
const retry = (id: string, headers: Record<string, string>) =>
  postRetry(new Request(`http://test/api/messages/${id}/retry`, { method: "POST", headers }), { params: Promise.resolve({ id }) });

describe("GET /api/messages/failed", () => {
  it.each([[{}], [{ "x-role": "sales" }], [{ "x-role": "customer", "x-person-email": "ada@acme.test" }]])(
    "refuses anyone but the PM (%o)",
    async (headers) => {
      expect((await list(headers)).status).toBe(403);
    },
  );

  it("lists failed messages with sender, org, attempts and a plain-language explanation", async () => {
    const id = await failed("ada@acme.test", "Please add CSV export to the reports page.");

    const res = await list(PM);

    expect(res.status).toBe(200);
    expect((await res.json()).messages).toMatchObject([
      {
        id,
        source: "form",
        preview: "Please add CSV export to the reports page.",
        errorCode: "rate_limited",
        explanation: expect.stringMatching(/busy/i),
        attempts: 3,
        sender: { name: "Ada Lovelace", email: "ada@acme.test" },
        org: { domain: "acme.test" },
      },
    ]);
  });

  it("leaves out messages that haven't failed", async () => {
    const queue = bossJobQueue(await getProducerBoss());
    await ingestForm({ db: getDb(), queue }, { name: "Bo", email: "bo@acme.test", body: "Hi", idempotencyKey: randomUUID() });

    expect((await (await list(PM)).json()).messages).toEqual([]);
  });
});

describe("POST /api/messages/:id/retry", () => {
  it.each([[{}], [{ "x-role": "sales" }], [{ "x-role": "customer", "x-person-email": "ada@acme.test" }]])(
    "refuses anyone but the PM (%o)",
    async (headers) => {
      const id = await failed("ada@acme.test", "Dark mode");
      expect((await retry(id, headers)).status).toBe(403);
    },
  );

  it("retries a failed message, and a second retry changes nothing", async () => {
    const id = await failed("ada@acme.test", "Dark mode");

    const first = await retry(id, PM);
    const second = await retry(id, PM);

    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ message_id: id, status: "received", retried: true });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ message_id: id, status: "received", retried: false });
    expect(await (await getProducerBoss()).findJobs(QUEUES.extract)).toHaveLength(1);
  });

  it.each(["not-a-uuid", randomUUID()])("answers 404 for an unknown message (%s)", async (id) => {
    expect((await retry(id, PM)).status).toBe(404);
  });
});
