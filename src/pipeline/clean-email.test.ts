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
});
