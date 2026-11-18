import { describe, expect, it } from "vitest";
import { pairwiseMetrics, stability } from "./cluster-metrics";

describe("pairwiseMetrics", () => {
  it("scores a hand-worked clustering", () => {
    // Gold:      A = {1,2,3}, B = {4,5}, C = {6}    → gold pairs 12 13 23 45 (4)
    // Predicted: X = {1,2},   Y = {3,4,5}, Z = {6}  → predicted pairs 12 34 35 45 (4)
    // Shared: 12, 45 (2). Precision 2/4, recall 2/4, F1 0.5.
    const items = [
      { key: "1", gold: "A", predicted: "X" },
      { key: "2", gold: "A", predicted: "X" },
      { key: "3", gold: "A", predicted: "Y" },
      { key: "4", gold: "B", predicted: "Y" },
      { key: "5", gold: "B", predicted: "Y" },
      { key: "6", gold: "C", predicted: "Z" },
    ];
    expect(pairwiseMetrics(items)).toEqual({ precision: 0.5, recall: 0.5, f1: 0.5, goldPairs: 4, predictedPairs: 4, sharedPairs: 2 });
  });

  it("separates a wrong merge (precision) from a wrong split (recall)", () => {
    // Gold A = {1,2}, B = {3}. All three predicted together: pairs 12 13 23, only 12 right.
    const merged = pairwiseMetrics([
      { key: "1", gold: "A", predicted: "X" },
      { key: "2", gold: "A", predicted: "X" },
      { key: "3", gold: "B", predicted: "X" },
    ]);
    expect(merged.precision).toBeCloseTo(1 / 3, 6);
    expect(merged.recall).toBe(1);
    // Gold A = {1,2} predicted apart: no predicted pairs, the one gold pair missed.
    const split = pairwiseMetrics([
      { key: "1", gold: "A", predicted: "X" },
      { key: "2", gold: "A", predicted: "Y" },
    ]);
    expect(split).toMatchObject({ precision: 1, recall: 0, f1: 0 });
  });

  it("scores all-singletons that agree as perfect", () => {
    expect(pairwiseMetrics([
      { key: "1", gold: "A", predicted: "X" },
      { key: "2", gold: "B", predicted: "Y" },
    ])).toMatchObject({ precision: 1, recall: 1, f1: 1 });
  });
});

describe("stability", () => {
  it("summarizes each metric across runs and how often runs agreed", () => {
    const runs = [
      { metrics: { f1: 0.8, missedRequestRate: 0.1 }, samePairs: ["1|2", "3|4"], requestCounts: { a: 1, b: 2, c: 0 } },
      { metrics: { f1: 0.9, missedRequestRate: 0.0 }, samePairs: ["1|2"], requestCounts: { a: 1, b: 1, c: 0 } },
      { metrics: { f1: 1.0, missedRequestRate: 0.05 }, samePairs: ["1|2", "3|4"], requestCounts: { a: 1, b: 2, c: 0 } },
    ];
    // Gold pairs of 4 requests: 6. Verdicts on 1|2 agree (same, same, same), 3|4 disagree,
    // the other 4 pairs agree (different every time) → 5/6. Request counts: a and c agree, b doesn't → 2/3.
    const result = stability(runs, { pairUniverse: ["1|2", "1|3", "1|4", "2|3", "2|4", "3|4"] });
    expect(result.metrics.f1).toEqual({ mean: 0.9, min: 0.8, max: 1.0 });
    expect(result.metrics.missedRequestRate.mean).toBeCloseTo(0.05, 6);
    expect(result.matchAgreement).toBeCloseTo(5 / 6, 6);
    expect(result.extractionAgreement).toBeCloseTo(2 / 3, 6);
  });
});
