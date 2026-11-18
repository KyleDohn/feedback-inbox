import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { getDb } from "@/db/client";
import { getProducerBoss, QUEUES } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";
import { getMessageWithSender, listMessagesForPerson } from "@/queries/messages";
import { ingestEmail } from "./ingest-email";

const fixture = (name: string) => readFileSync(`fixtures/email/${name}.eml`, "utf8");

async function deps() {
  return { db: getDb(), queue: bossJobQueue(await getProducerBoss()) };
}

function eml(headers: Record<string, string>, body = "Please add an audit log."): string {
  const lines = Object.entries(headers).map(([k, v]) => `${k}: ${v}`);
  return [...lines, "Content-Type: text/plain; charset=utf-8", "", body].join("\r\n");
}

async function ingestOk(raw: string) {
  const result = await ingestEmail(await deps(), raw);
  if (!result.ok) throw new Error(`expected ok, got ${result.detail}`);
  return result;
}

describe("ingestEmail", () => {
  it("stores the whole email from the sender in the From header, with its subject", async () => {
    const raw = fixture("single-ask");
    const result = await ingestOk(raw);

    expect(result.isNew).toBe(true);
    const msg = await getMessageWithSender(getDb(), result.messageId);
    expect(msg).toMatchObject({
      source: "email",
      externalId: "<single-ask-001@acme.test>",
      subject: "CSV export?",
      status: "received",
      rawBody: raw,
      sender: { name: "Ada Park", email: "ada@acme.test" },
      org: { domain: "acme.test", name: "acme.test" },
    });
  });

  it("creates one message when the same email is posted twice", async () => {
    const first = await ingestOk(fixture("single-ask"));
    const repeat = await ingestOk(fixture("single-ask"));

    expect(repeat).toEqual({ ok: true, messageId: first.messageId, status: "received", isNew: false });
    expect(await listMessagesForPerson(getDb(), "ada@acme.test")).toHaveLength(1);
  });

  it("enqueues the extract job with the new message", async () => {
    const boss = await getProducerBoss();
    const result = await ingestOk(fixture("single-ask"));

    const jobs = await boss.findJobs<{ messageId: string }>(QUEUES.extract);
    expect(jobs.map((j) => j.data)).toEqual([{ messageId: result.messageId }]);
  });

  it("puts two senders at one company domain in one org, and gives free-mail senders none", async () => {
    const ada = await ingestOk(fixture("single-ask"));
    const ben = await ingestOk(fixture("thread-with-signature"));
    const sam = await ingestOk(fixture("thank-you"));
    const pat = await ingestOk(eml({ From: "Pat <pat@gmail.com>", "Message-ID": "<pat-1@gmail.com>" }));

    const [a, b, s, p] = await Promise.all(
      [ada, ben, sam, pat].map((r) => getMessageWithSender(getDb(), r.messageId)),
    );
    expect(a?.org?.id).toBeDefined();
    expect(b?.org?.id).toBe(a?.org?.id);
    expect(s?.org).toBeNull();
    expect(p?.org).toBeNull();
    expect(s?.personId).not.toBe(p?.personId);
  });

  it("names a sender without a display name after their address, without renaming a known sender", async () => {
    const kim = await ingestOk(fixture("dash-signature"));
    expect((await getMessageWithSender(getDb(), kim.messageId))?.sender.name).toBe("kim");

    await ingestOk(eml({ From: "Ada Park <ada@acme.test>", "Message-ID": "<n-1@acme.test>" }));
    const bare = await ingestOk(eml({ From: "ada@acme.test", "Message-ID": "<n-2@acme.test>" }));
    expect((await getMessageWithSender(getDb(), bare.messageId))?.sender.name).toBe("Ada Park");
  });

  it.each([
    ["no Message-ID", eml({ From: "Ada <ada@acme.test>" })],
    ["no From address", eml({ "Message-ID": "<x-1@acme.test>" })],
    ["an invalid From address", eml({ From: "Ada <not-an-address>", "Message-ID": "<x-2@acme.test>" })],
    ["an empty body", eml({ From: "ada@acme.test", "Message-ID": "<x-3@acme.test>" }, "   ")],
    ["text that isn't an email", "just some words with no headers"],
  ])("rejects an email with %s and stores nothing", async (_, raw) => {
    const result = await ingestEmail(await deps(), raw);

    expect(result).toMatchObject({ ok: false, detail: expect.any(String) });
    expect(await listMessagesForPerson(getDb(), "ada@acme.test")).toEqual([]);
    const boss = await getProducerBoss();
    expect(await boss.findJobs(QUEUES.extract)).toEqual([]);
  });

  it.each([
    ["", "The request body is empty. Send the raw email (.eml)."],
    ["just some words with no headers", "This doesn't look like an email: it has no From or Message-ID header."],
  ])("explains plainly when what arrived isn't an email (%j)", async (raw, detail) => {
    expect(await ingestEmail(await deps(), raw)).toEqual({ ok: false, detail });
  });
});
