import { describe, expect, it } from "vitest";
import { cleanText } from "./clean";

describe("cleanText", () => {
  it.each([
    ["Write to jane.doe+ops@acme-corp.co.uk today", "Write to [email] today"],
    ["Contact: BOB@EXAMPLE.COM.", "Contact: [email]."],
  ])("masks email addresses (%s)", (raw, clean) => {
    expect(cleanText(raw)).toBe(clean);
  });

  it.each([
    ["Call me on +1 (415) 555-0132 any time", "Call me on [phone] any time"],
    ["mobile 07700 900123", "mobile [phone]"],
    ["tel: 415.555.0132", "tel: [phone]"],
    ["+44 20 7946 0958 is the office", "[phone] is the office"],
    ["ring 4155550132", "ring [phone]"],
  ])("masks phone numbers (%s)", (raw, clean) => {
    expect(cleanText(raw)).toBe(clean);
  });

  it.each([
    "We're on version 2.14.3 of the app",
    "It broke on 2026-11-03 at 14:05",
    "Order #48213 never arrived",
    "Exports cap at 10,000 rows",
  ])("leaves things that aren't phone numbers alone (%s)", (raw) => {
    expect(cleanText(raw)).toBe(raw);
  });

  it("normalizes line endings, runs of spaces and blank lines, and trims", () => {
    expect(cleanText("  Hi team,\r\n\r\n\r\n\r\nPlease  add \t dark mode.\r\n\r\nThanks  \n")).toBe(
      "Hi team,\n\nPlease add dark mode.\n\nThanks",
    );
  });
});
