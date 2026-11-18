type Comparable = {
  config: Record<string, unknown>;
  costUsd: number;
  summary: {
    metrics: Record<string, { mean: number }>;
    matchAgreement: number | null;
    extractionAgreement: number | null;
  };
};

type Row = { name: string; a: number | null; b: number | null; delta: number | null };

/** Two eval results side by side (`pnpm eval:compare a b`): metric means, agreement, cost and what changed in the config. */
export function compareResults(a: Comparable, b: Comparable) {
  const row = (name: string, x: number | null | undefined, y: number | null | undefined): Row => ({
    name,
    a: x ?? null,
    b: y ?? null,
    delta: x == null || y == null ? null : y - x,
  });
  const names = [...new Set([...Object.keys(a.summary.metrics), ...Object.keys(b.summary.metrics)])];
  const metrics = names.map((n) => row(n, a.summary.metrics[n]?.mean, b.summary.metrics[n]?.mean));
  for (const n of ["matchAgreement", "extractionAgreement"] as const) {
    if (a.summary[n] != null || b.summary[n] != null) metrics.push(row(n, a.summary[n], b.summary[n]));
  }
  metrics.push(row("costUsd", a.costUsd, b.costUsd));

  const keys = [...new Set([...Object.keys(a.config), ...Object.keys(b.config)])];
  const configChanges = keys
    .filter((k) => JSON.stringify(a.config[k]) !== JSON.stringify(b.config[k]))
    .map((k) => ({ name: k, a: a.config[k], b: b.config[k] }));
  return { metrics, configChanges };
}
