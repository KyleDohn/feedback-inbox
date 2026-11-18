import type { EvalResult } from "./run";

const pct = (n: number | null | undefined) => (n == null ? "–" : `${(n * 100).toFixed(1)}%`);
const num = (n: number | null | undefined) => (n == null ? "–" : n.toFixed(3));

// The PRD's starting targets (Quality). Shown beside each metric; missing one is written up in decisions.
const TARGETS: Record<string, { at: number; better: "lower" | "higher"; fmt: (n: number) => string }> = {
  missedRequestRate: { at: 0.05, better: "lower", fmt: pct },
  falseRequestRate: { at: 0.1, better: "lower", fmt: pct },
  countAccuracy: { at: 0.9, better: "higher", fmt: pct },
  precision: { at: 0, better: "higher", fmt: num },
  recall: { at: 0, better: "higher", fmt: num },
  f1: { at: 0.85, better: "higher", fmt: num },
};

/** The terminal summary: metrics against targets, spread across runs, cost and the messages to look at. No message text. */
export function formatSummary(result: EvalResult, file: string): string {
  const lines: string[] = [];
  const c = result.config;
  lines.push(`eval --stage ${c.stage} · ${c.runs} run(s) · seed ${c.seed}`);
  if (c.extractor) lines.push(`  extractor  ${c.extractor}`);
  if (c.matcher) lines.push(`  matcher    ${c.matcher}`);
  if (result.aborted) lines.push(`  ABORTED: spending passed the $${c.maxCostUsd} ceiling. Completed runs only.`);
  lines.push("");
  lines.push("  metric               mean      min       max       target");
  for (const [name, s] of Object.entries(result.summary.metrics)) {
    const t = TARGETS[name];
    const fmt = t?.fmt ?? num;
    const target = t && t.at > 0 ? `${t.better === "lower" ? "≤" : "≥"} ${fmt(t.at)}` : "";
    const miss = t && t.at > 0 && (t.better === "lower" ? s.mean > t.at : s.mean < t.at) ? "  ✗ missed" : "";
    lines.push(`  ${name.padEnd(20)} ${fmt(s.mean).padEnd(9)} ${fmt(s.min).padEnd(9)} ${fmt(s.max).padEnd(9)} ${target}${miss}`);
  }
  if (result.summary.matchAgreement != null) lines.push(`  match agreement      ${pct(result.summary.matchAgreement)} of gold pairs judged the same in every run`);
  if (result.summary.extractionAgreement != null) lines.push(`  extract agreement    ${pct(result.summary.extractionAgreement)} of messages got the same count in every run`);

  const last = [...result.runs].reverse().find((r) => !("aborted" in r));
  if (last && !("aborted" in last) && last.extraction) {
    const e = last.extraction;
    lines.push("");
    lines.push(`  last run: messages with a missed or extra request: ${e.metrics.messagesWithMisses.join(", ") || "none"}`);
    lines.push(`  signature text left in cleaned email: ${e.signatures.cleanBodyLeaks.length}/${e.signatures.emailsWithSignature} (${e.signatures.cleanBodyLeaks.join(", ") || "none"}); in requests: ${e.signatures.requestLeaks.length}`);
    lines.push(`  quotes not found in the cleaned text: ${e.quotes.notFound.length}/${e.quotes.quotes}`);
    const borderline = e.perMessage.flatMap((m) => m.alignment.borderline.map(() => m.id));
    lines.push(`  borderline alignments (0.75–0.85) to check by eye: ${borderline.length ? borderline.join(", ") : "none"}`);
  }

  lines.push("");
  for (const stage of ["extract", "match"] as const) {
    const u = result.usage[stage];
    if (u.calls === 0) continue;
    lines.push(`  ${stage.padEnd(8)} ${u.calls} calls · ${u.inputTokens} in / ${u.outputTokens} out tokens · $${u.costUsd.toFixed(4)} · p50 ${u.p50Ms} ms · p95 ${u.p95Ms} ms`);
  }
  lines.push(`  total cost $${result.costUsd.toFixed(4)} (ceiling $${c.maxCostUsd})`);
  lines.push(`  results: ${file}`);
  return lines.join("\n");
}
