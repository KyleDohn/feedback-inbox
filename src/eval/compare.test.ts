import { describe, expect, it } from "vitest";
import { compareResults } from "./compare";

const result = (metrics: Record<string, number>, over: object = {}) => ({
  config: { stage: "match", matcher: "claude-sonnet-5-5/match.v1", extractor: null, runs: 3 },
  costUsd: 1.2,
  summary: {
    metrics: Object.fromEntries(Object.entries(metrics).map(([k, v]) => [k, { mean: v, min: v, max: v }])),
    matchAgreement: 0.9,
    extractionAgreement: null,
  },
  ...over,
});

describe("compareResults", () => {
  it("lists each metric's mean on both sides with the change", () => {
    const rows = compareResults(
      result({ f1: 0.9, precision: 0.95 }),
      result({ f1: 0.86, precision: 0.97, recall: 0.8 }, { costUsd: 0.06, config: { stage: "match", matcher: "claude-haiku-5-5/match.v1", extractor: null, runs: 3 } }),
    );
    expect(rows.metrics).toEqual([
      { name: "f1", a: 0.9, b: 0.86, delta: expect.closeTo(-0.04, 9) },
      { name: "precision", a: 0.95, b: 0.97, delta: expect.closeTo(0.02, 9) },
      { name: "recall", a: null, b: 0.8, delta: null },
      { name: "matchAgreement", a: 0.9, b: 0.9, delta: 0 },
      { name: "costUsd", a: 1.2, b: 0.06, delta: expect.closeTo(-1.14, 9) },
    ]);
    expect(rows.configChanges).toEqual([{ name: "matcher", a: "claude-sonnet-5-5/match.v1", b: "claude-haiku-5-5/match.v1" }]);
  });

  it("reads a results file from before --dataset existed as the main set", () => {
    const old = result({ f1: 0.99 });
    const holdout = result({ f1: 0.96 }, { config: { ...old.config, dataset: "holdout" } });
    expect(compareResults(old, holdout).configChanges).toEqual([{ name: "dataset", a: "main", b: "holdout" }]);
    const main = result({ f1: 0.98 }, { config: { ...old.config, dataset: "main" } });
    expect(compareResults(old, main).configChanges).toEqual([]);
  });
});
