export type ClusterItem = { key: string; gold: string; predicted: string };

/** The key of an unordered pair, so `a|b` and `b|a` are the same pair. */
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function samePairs(items: ClusterItem[], by: "gold" | "predicted"): Set<string> {
  const pairs = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (items[i][by] === items[j][by]) pairs.add(pairKey(items[i].key, items[j].key));
    }
  }
  return pairs;
}

/**
 * Pairwise clustering scores against gold (PRD Quality). Precision: of the request pairs put in
 * one bucket, how many belong together. Recall: of the pairs that belong together, how many
 * ended up in one bucket. With no pairs on a side there's nothing to get wrong, so it scores 1.
 */
export function pairwiseMetrics(items: ClusterItem[]) {
  const gold = samePairs(items, "gold");
  const predicted = samePairs(items, "predicted");
  const shared = [...predicted].filter((p) => gold.has(p)).length;
  const precision = predicted.size === 0 ? 1 : shared / predicted.size;
  const recall = gold.size === 0 ? 1 : shared / gold.size;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1, goldPairs: gold.size, predictedPairs: predicted.size, sharedPairs: shared };
}

/** Request pairs the run put in the same bucket, as pair keys. */
export function predictedSamePairs(items: ClusterItem[]): string[] {
  return [...samePairs(items, "predicted")];
}

export type RunForStability = {
  metrics: Record<string, number>;
  /** Pair keys the run bucketed together (matching runs). */
  samePairs?: string[];
  /** Request count per message id (extraction runs). */
  requestCounts?: Record<string, number>;
};

export type Spread = { mean: number; min: number; max: number };

/**
 * How much repeated, shuffled runs differ (Q7). Every metric as mean, min and max; match
 * agreement is the share of pairs in `pairUniverse` given the same verdict (together or apart)
 * in every run; extraction agreement is the share of messages with the same request count in
 * every run.
 */
export function stability(runs: RunForStability[], { pairUniverse = [] as string[] } = {}) {
  const names = [...new Set(runs.flatMap((r) => Object.keys(r.metrics)))];
  const metrics: Record<string, Spread> = {};
  for (const name of names) {
    const values = runs.map((r) => r.metrics[name]).filter((v) => typeof v === "number");
    metrics[name] = {
      mean: round(values.reduce((a, b) => a + b, 0) / values.length),
      min: Math.min(...values),
      max: Math.max(...values),
    };
  }

  let matchAgreement: number | null = null;
  if (runs.every((r) => r.samePairs) && pairUniverse.length > 0) {
    const sets = runs.map((r) => new Set(r.samePairs));
    const agreed = pairUniverse.filter((p) => new Set(sets.map((s) => s.has(p))).size === 1).length;
    matchAgreement = agreed / pairUniverse.length;
  }

  let extractionAgreement: number | null = null;
  if (runs.length > 0 && runs.every((r) => r.requestCounts)) {
    const ids = Object.keys(runs[0].requestCounts!);
    const agreed = ids.filter((id) => new Set(runs.map((r) => r.requestCounts![id])).size === 1).length;
    extractionAgreement = ids.length === 0 ? 1 : agreed / ids.length;
  }

  return { runs: runs.length, metrics, matchAgreement, extractionAgreement };
}

// Floating-point sums drift (0.8 + 0.9 + 1.0 = 2.7000000000000006); results files read better rounded.
const round = (n: number) => Math.round(n * 1e9) / 1e9;
