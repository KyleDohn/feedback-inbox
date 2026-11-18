import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { cleanEmail } from "./clean-email";

const fixture = (name: string) => readFileSync(`fixtures/email/${name}.eml`, "utf8");

describe("cleanEmail", () => {
  it("keeps only the new text of a reply, without the quoted thread or the signature", async () => {
    expect(await cleanEmail(fixture("thread-with-signature"))).toBe(
      [
        "Two more things from our side:",
        "",
        "1. Dark mode for the dashboard. The team works late and it's very bright.",
        "2. Single sign-on with Okta, so we can stop managing passwords.",
      ].join("\n"),
    );
  });

  it("drops a signature that starts with a '-- ' line", async () => {
    expect(await cleanEmail(fixture("dash-signature"))).toBe("Please add two-way sync with Google Calendar.");
  });

  it("drops a short sign-off and the name after it", async () => {
    expect(await cleanEmail(fixture("single-ask"))).toBe(
      "Hi team,\n\nCould you add CSV export to the reports page? We copy the tables into\nspreadsheets by hand every Monday.",
    );
  });

  it("keeps an ask that follows 'Thanks,' on the same line", async () => {
    const raw = eml("Thanks, and could you also add an audit log?\n\nBest,\nJo\nCTO, Acme");
    expect(await cleanEmail(raw)).toBe("Thanks, and could you also add an audit log?");
  });

  it("masks emails and phone numbers left in the new text", async () => {
    const raw = eml("Loop in ops@acme.test or call 415 555 0101 about bulk invites.");
    expect(await cleanEmail(raw)).toBe("Loop in [email] or call [phone] about bulk invites.");
  });

  it("uses the text of an HTML-only email", async () => {
    expect(await cleanEmail(fixture("html-only"))).toBe(
      "Hello,\n\nWe need bulk edit for contacts, editing them one by one takes hours.",
    );
  });

  it("ignores attachments", async () => {
    expect(await cleanEmail(fixture("with-attachment"))).toBe(
      "Please let us filter reports by region. Screenshot attached.",
    );
  });

  describe("a signature with no sign-off line (D-068 follow-up)", () => {
    const from = (name: string, body: string) => eml(body).replace("From: Jo <jo@acme.test>", `From: "${name}" <x@acme.test>`);

    it("drops a final block that starts with the sender's full name", async () => {
      const raw = from("Dana Whitfield", "Please add CSV export.\n\nDana Whitfield\nHead of Operations | Northwind\n200 Dock Street");
      expect(await cleanEmail(raw)).toBe("Please add CSV export.");
    });

    it("drops one that starts with the sender's first name", async () => {
      const raw = from("Dana Whitfield", "Please add CSV export.\n\nDana\nOps lead");
      expect(await cleanEmail(raw)).toBe("Please add CSV export.");
    });

    it("keeps a final paragraph that only mentions the sender's name in a sentence", async () => {
      const raw = from("Dana Whitfield", "Hi team.\n\nDana Whitfield here: please add CSV export.");
      expect(await cleanEmail(raw)).toBe("Hi team.\n\nDana Whitfield here: please add CSV export.");
    });

    it("keeps a message that is only the name block", async () => {
      expect(await cleanEmail(from("Dana Whitfield", "Dana Whitfield\nHead of Operations"))).toBe("Dana Whitfield\nHead of Operations");
    });

    it("leaves the body alone when the sender has no display name", async () => {
      const raw = eml("Please add CSV export.\n\nDana Whitfield\nOps").replace("From: Jo <jo@acme.test>", "From: x@acme.test");
      expect(await cleanEmail(raw)).toBe("Please add CSV export.\n\nDana Whitfield\nOps");
    });
  });

  it("returns an empty string for a reply that is only quoted text", async () => {
    expect(await cleanEmail(fixture("quote-only"))).toBe("");
  });
});

function eml(body: string): string {
  return [
    "From: Jo <jo@acme.test>",
    "Subject: Hi",
    "Message-ID: <inline@acme.test>",
    "Content-Type: text/plain; charset=utf-8",
    "",
    body,
  ].join("\r\n");
}
