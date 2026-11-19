import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadDataset } from "./dataset";

const EML = (id: string, body: string) =>
  `From: "Ada" <ada@acme.example>\nTo: x@y.example\nSubject: Hi\nMessage-ID: <${id}@t>\nContent-Type: text/plain\n\n${body}\n`;

function fixture({ gold, forms = [], emails = {} }: { gold: object; forms?: object[]; emails?: Record<string, string> }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eval-ds-"));
  fs.mkdirSync(path.join(dir, "emails"));
  fs.writeFileSync(path.join(dir, "gold.json"), JSON.stringify(gold));
  fs.writeFileSync(path.join(dir, "forms.json"), JSON.stringify(forms));
  for (const [id, raw] of Object.entries(emails)) fs.writeFileSync(path.join(dir, "emails", `${id}.eml`), raw);
  return dir;
}

const req = (cluster: string, quote: string) => ({ cluster, title: "T", summary: "S", quote });
const clusters = { C01: { title: "Export to CSV", note: "" } };

describe("loadDataset", () => {
  it("loads emails and forms with their gold requests", () => {
    const dir = fixture({
      gold: {
        version: 1, signedOff: null, clusters,
        messages: {
          e1: { source: "email", daysAgo: 2, traps: [], signature: ["Ada Park"], requests: [req("C01", "add CSV")] },
          f1: { source: "form", daysAgo: 0, traps: [], requests: [] },
        },
      },
      forms: [{ id: "f1", name: "Bo", email: "bo@b.example", body: "Thanks!" }],
      emails: { e1: EML("e1", "Please add CSV export.") },
    });
    const ds = loadDataset(dir);
    expect(ds.messages.map((m) => [m.id, m.source, m.gold.length])).toEqual([["e1", "email", 1], ["f1", "form", 0]]);
    expect(ds.messages[0]).toMatchObject({ raw: expect.stringContaining("Please add CSV"), signature: ["Ada Park"], daysAgo: 2 });
    expect(ds.messages[1]).toMatchObject({ form: { name: "Bo", email: "bo@b.example", body: "Thanks!" } });
  });

  it("lists every problem at once", () => {
    const dir = fixture({
      gold: {
        version: 1, signedOff: null, clusters,
        messages: {
          e1: { source: "email", daysAgo: 1, traps: [], requests: [req("C99", "add CSV")] },
          e2: { source: "email", daysAgo: 1, traps: [], requests: [] },
          f1: { source: "form", daysAgo: 1, traps: [], requests: [req("C01", "words not in the body")] },
        },
      },
      forms: [{ id: "f1", name: "Bo", email: "bo@b.example", body: "Please add CSV." }, { id: "f2", name: "Cy", email: "cy@c.example", body: "Hi" }],
      emails: { e1: EML("e1", "Please add CSV export."), e3: EML("e3", "Hello") },
    });
    expect(() => loadDataset(dir)).toThrowError(
      expect.objectContaining({
        problems: expect.arrayContaining([
          "e1: request 1 names unknown cluster C99",
          "e2: no emails/e2.eml",
          "f1: request 1 quote isn't in the message",
          "f2: in forms.json but not in gold.json",
          "e3: emails/e3.eml has no entry in gold.json",
        ]),
      }),
    );
  });

  it("loads the signed-off eval dataset", () => {
    const ds = loadDataset(path.resolve("eval/dataset"));
    expect(ds.messages).toHaveLength(50);
    expect(ds.messages.filter((m) => m.gold.length === 0)).toHaveLength(20);
    expect(ds.signedOff).not.toBeNull();
  });
});

describe("the holdout set (eval/holdout)", () => {
  it("loads cleanly: every message has gold, every quote is in its message, every cluster exists", () => {
    const ds = loadDataset(path.resolve("eval/holdout"));
    expect(ds.messages).toHaveLength(15);
    const nonRequests = ds.messages.filter((m) => m.gold.length === 0).length;
    expect(nonRequests).toBe(6);
  });
});
