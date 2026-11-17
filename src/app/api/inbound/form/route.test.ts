import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { POST } from "./route";

function post(body: unknown): Promise<Response> {
  return POST(
    new Request("http://test/api/inbound/form", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

const valid = () => ({
  name: "Ada Park",
  email: "ada@acme.test",
  company: "Acme",
  body: "Please add CSV export.",
  idempotency_key: randomUUID(),
});

describe("POST /api/inbound/form", () => {
  it("rejects invalid input with the failing fields", async () => {
    const res = await post({ ...valid(), email: "not-an-email", body: "   ", idempotency_key: "nope" });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("validation");
    expect(Object.keys(json.fields).sort()).toEqual(["body", "email", "idempotency_key"]);
  });

  it("rejects a body that isn't JSON", async () => {
    const res = await POST(new Request("http://test/api/inbound/form", { method: "POST", body: "{oops" }));
    expect(res.status).toBe(400);
  });

  it("answers 201 for a new message and 200 with the same id for a repeat", async () => {
    const input = valid();
    const first = await post(input);
    const repeat = await post(input);

    expect(first.status).toBe(201);
    const created = await first.json();
    expect(created).toEqual({ message_id: expect.any(String), status: "received" });
    expect(repeat.status).toBe(200);
    expect(await repeat.json()).toEqual(created);
  });
});
