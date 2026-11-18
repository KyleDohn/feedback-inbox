import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { getDb } from "@/db/client";
import { listMessagesForPerson } from "@/queries/messages";
import { POST } from "./route";

const single = () => readFileSync("fixtures/email/single-ask.eml", "utf8");

function post(body: string, contentType = "message/rfc822"): Promise<Response> {
  return POST(
    new Request("http://test/api/inbound/email", { method: "POST", headers: { "content-type": contentType }, body }),
  );
}

describe("POST /api/inbound/email", () => {
  it("answers 201 for a new email and 200 with the same id when it arrives again", async () => {
    const first = await post(single());
    const repeat = await post(single());

    expect(first.status).toBe(201);
    const created = await first.json();
    expect(created).toEqual({ message_id: expect.any(String), status: "received" });
    expect(repeat.status).toBe(200);
    expect(await repeat.json()).toEqual(created);
  });

  it("accepts the email as text/plain too", async () => {
    expect((await post(single(), "text/plain; charset=utf-8")).status).toBe(201);
  });

  it("rejects other content types", async () => {
    expect((await post(single(), "application/json")).status).toBe(415);
  });

  it("rejects malformed email with a clear error and stores nothing", async () => {
    const res = await post(single().replace(/^Message-ID:.*\n/m, ""));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "malformed_email", detail: "The email has no Message-ID header." });
    expect(await listMessagesForPerson(getDb(), "ada@acme.test")).toEqual([]);
  });

  it("rejects an email over 1 MB", async () => {
    const res = await post(single() + "x".repeat(1024 * 1024));

    expect(res.status).toBe(413);
    expect(await listMessagesForPerson(getDb(), "ada@acme.test")).toEqual([]);
  });
});
