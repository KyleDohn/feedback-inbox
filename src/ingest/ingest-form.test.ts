import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { getProducerBoss, QUEUES } from "@/queue/boss";
import { bossJobQueue, type JobQueue } from "@/queue/job-queue";
import { getMessageWithSender, listMessagesForPerson } from "@/queries/messages";
import { ingestForm, type FormInput } from "./ingest-form";

async function deps() {
  return { db: getDb(), queue: bossJobQueue(await getProducerBoss()) };
}

function form(overrides: Partial<FormInput> = {}): FormInput {
  return {
    name: "Ada Park",
    email: "ada@acme.test",
    body: "Please add CSV export to the reports page.",
    idempotencyKey: randomUUID(),
    ...overrides,
  };
}

describe("ingestForm", () => {
  it("stores a new message from a person at the org of their email domain", async () => {
    const result = await ingestForm(await deps(), form());

    expect(result.isNew).toBe(true);
    const msg = await getMessageWithSender(getDb(), result.messageId);
    expect(msg).toMatchObject({
      source: "form",
      status: "received",
      rawBody: "Please add CSV export to the reports page.",
      sender: { name: "Ada Park", email: "ada@acme.test" },
      org: { domain: "acme.test", name: "acme.test" },
    });
  });

  it("gives a free-mail sender no org", async () => {
    const result = await ingestForm(await deps(), form({ email: "sam@Gmail.com" }));

    const msg = await getMessageWithSender(getDb(), result.messageId);
    expect(msg?.org).toBeNull();
  });

  it("names the org from the company field, and keeps the sender's latest name", async () => {
    await ingestForm(await deps(), form({ name: "Ada", company: "Acme Corp" }));
    const second = await ingestForm(await deps(), form({ name: "Ada Park" }));

    const msg = await getMessageWithSender(getDb(), second.messageId);
    expect(msg?.sender.name).toBe("Ada Park");
    expect(msg?.org?.name).toBe("Acme Corp");
  });

  it("returns the original message for a repeated idempotency key, without overwriting it", async () => {
    const key = randomUUID();
    const first = await ingestForm(await deps(), form({ idempotencyKey: key }));
    const repeat = await ingestForm(await deps(), form({ idempotencyKey: key, body: "Something else" }));

    expect(repeat).toEqual({ messageId: first.messageId, status: "received", isNew: false });
    const msg = await getMessageWithSender(getDb(), first.messageId);
    expect(msg?.rawBody).toBe("Please add CSV export to the reports page.");
  });

  it("enqueues the extract job with the new message", async () => {
    const boss = await getProducerBoss();
    const result = await ingestForm(await deps(), form());

    const jobs = await boss.findJobs<{ messageId: string }>(QUEUES.extract);
    expect(jobs.map((j) => j.data)).toEqual([{ messageId: result.messageId }]);
  });

  it("leaves neither the message nor its job behind when the enqueue fails", async () => {
    const boss = await getProducerBoss();
    const real = bossJobQueue(boss);
    const failing: JobQueue = {
      async enqueue(tx, stage, job) {
        await real.enqueue(tx, stage, job); // the job row is written, then the step fails
        throw new Error("enqueue failed");
      },
    };

    await expect(ingestForm({ db: getDb(), queue: failing }, form())).rejects.toThrow("enqueue failed");

    expect(await listMessagesForPerson(getDb(), "ada@acme.test")).toEqual([]);
    expect(await boss.findJobs(QUEUES.extract)).toEqual([]);
  });
});
