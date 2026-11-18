import { describe, expect, it } from "vitest";
import { extractionMetrics, quoteFidelity, signatureLeaks } from "./extraction-metrics";

const aligned = (pairs: number, missed: number, extra: number) => ({
  pairs: Array.from({ length: pairs }, (_, i) => ({ gold: i, extracted: i, similarity: 0.9 })),
  missedGold: Array.from({ length: missed }, (_, i) => pairs + i),
  extraExtracted: Array.from({ length: extra }, (_, i) => pairs + i),
  borderline: [],
});

describe("extractionMetrics", () => {
  // Worked example, 5 messages:
  //   a: 2 gold, both found                     → count right
  //   b: 3 gold, 2 found, 1 missed              → count wrong
  //   c: 1 gold, found, plus 1 extra             → count wrong
  //   d: no request, nothing extracted          → count right
  //   e: no request, 1 extracted (false)        → count wrong
  // Gold requests 6, missed 1 → missed rate 1/6. Non-requests 2, one produced a request → 1/2.
  // Count right 2 of 5 → 0.4. Extra requests in total: c's 1 + e's 1 = 2.
  const messages = [
    { id: "a", goldCount: 2, extractedCount: 2, alignment: aligned(2, 0, 0) },
    { id: "b", goldCount: 3, extractedCount: 2, alignment: aligned(2, 1, 0) },
    { id: "c", goldCount: 1, extractedCount: 2, alignment: aligned(1, 0, 1) },
    { id: "d", goldCount: 0, extractedCount: 0, alignment: aligned(0, 0, 0) },
    { id: "e", goldCount: 0, extractedCount: 1, alignment: aligned(0, 0, 1) },
  ];

  it("computes the PRD's three extraction metrics", () => {
    const m = extractionMetrics(messages);
    expect(m.missedRequestRate).toBeCloseTo(1 / 6, 6);
    expect(m.falseRequestRate).toBeCloseTo(0.5, 6);
    expect(m.countAccuracy).toBeCloseTo(0.4, 6);
  });

  it("reports the raw counts behind them and which messages missed", () => {
    expect(extractionMetrics(messages)).toMatchObject({
      goldRequests: 6,
      missedRequests: 1,
      extraRequests: 2,
      nonRequestMessages: 2,
      falseRequestMessages: 1,
      messagesWithMisses: ["b", "c", "e"],
    });
  });

  it("gives zero rates, not NaN, when there's nothing to divide by", () => {
    const m = extractionMetrics([{ id: "d", goldCount: 0, extractedCount: 0, alignment: aligned(0, 0, 0) }]);
    expect(m.missedRequestRate).toBe(0);
    expect(m.falseRequestRate).toBe(0);
    expect(m.countAccuracy).toBe(1);
  });
});

describe("signatureLeaks", () => {
  const emails = [
    { id: "kept", cleanBody: "Please add CSV.\n\nDana Whitfield\nHead of Operations", signature: ["Dana Whitfield", "Head of Operations"], requestTexts: ["Export to CSV"] },
    { id: "clean", cleanBody: "Please add CSV.", signature: ["Ben Ortiz"], requestTexts: ["Export to CSV"] },
    { id: "inRequest", cleanBody: "dark mode\nben ortiz", signature: ["Ben Ortiz"], requestTexts: ["Dark mode for Ben Ortiz"] },
    { id: "noSignature", cleanBody: "Thanks!", signature: [], requestTexts: [] },
  ];

  it("counts emails whose cleaned text or requests still hold signature text, ignoring case", () => {
    expect(signatureLeaks(emails)).toEqual({
      emailsWithSignature: 3,
      cleanBodyLeaks: ["kept", "inRequest"],
      requestLeaks: ["inRequest"],
      cleanBodyLeakRate: 2 / 3,
    });
  });
});

describe("quoteFidelity", () => {
  it("counts quotes not found in the cleaned text, ignoring case and whitespace differences", () => {
    const result = quoteFidelity([
      { messageId: "a", quote: "Could you add  CSV export?", cleanBody: "Hi.\ncould you add\nCSV export? Thanks" },
      { messageId: "b", quote: "add dark mode", cleanBody: "Please add a dark mode." },
    ]);
    expect(result).toEqual({ quotes: 2, notFound: [{ messageId: "b", quote: "add dark mode" }], notFoundRate: 0.5 });
  });
});
