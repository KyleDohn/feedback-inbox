import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Candidate } from "@/pipeline/candidates";
import type { Extractor, MatchDecision, MatchRequest } from "@/pipeline/types";
import { fakeEmbedder, fakeMatcher, joinNearest } from "../../test/fakes";
import type { Dataset, GoldRequest } from "./dataset";
import { runEval, type EvalOptions, type EvalResult } from "./run";

/** The nth run, which these tests expect to have finished. */
const done = (result: EvalResult, n = 0) => {
  const run = result.runs[n];
  if ("aborted" in run) throw new Error("run was aborted");
  return run;
};

// Each request title starts with its gold cluster, so the oracle matcher below can sort them
// perfectly and the expected scores are known in advance.
const g = (cluster: string, n: number): GoldRequest => ({
  cluster,
  title: `${cluster} ask ${n}`,
  summary: `${cluster} summary ${n}`,
  quote: `quote ${cluster} ${n}`,
});

const EMAIL = (id: string, body: string) =>
  `From: "Ada Park" <ada@acme.example>\nTo: feedback@routewise.example\nSubject: Ideas\nMessage-ID: <${id}@eval>\nContent-Type: text/plain\n\n${body}\n`;

const form = (id: string, gold: GoldRequest[], daysAgo = 1) => ({
  id,
  source: "form" as const,
  daysAgo,
  traps: [],
  gold,
  form: { name: `Person ${id}`, email: `${id}@bluepeak.example`, body: `[${id}] ${gold.map((r) => r.quote).join(". ") || "Thanks!"}` },
});

const DATASET: Dataset = {
  clusters: { CSV: { title: "Export to CSV", note: "" }, SSO: { title: "Single sign-on", note: "" } },
  signedOff: { by: "PM", at: "2026-11-18T00:00:00Z" },
  messages: [
    {
      id: "m1",
      source: "email",
      daysAgo: 3,
      traps: [],
      gold: [g("CSV", 1), g("SSO", 1)],
      // A bare signature that neither starts with a sign-off nor with the sender's name as the
      // From header gives it, so the cleaner keeps it and the check should catch it.
      raw: EMAIL("m1", "[m1] quote CSV 1. quote SSO 1.\n\nA. Park\nCTO, Acme"),
      signature: ["A. Park", "CTO, Acme"],
    },
    form("m2", [g("CSV", 2)]),
    form("m3", [g("SSO", 2)]),
    form("m4", []),
    form("m5", [], 10),
  ],
};

/** Returns each message's gold requests, found by the `[id]` tag in its body. */
function goldExtractor({ miss = [] as string[], falseOn = [] as string[] } = {}): Extractor & { calls: number } {
  const ex = {
    modelId: "test/gold-extractor",
    calls: 0,
    async extract(cleanBody: string) {
      ex.calls++;
      const msg = DATASET.messages.find((m) => cleanBody.includes(`[${m.id}]`))!;
      let requests = msg.gold.map(({ title, summary, quote }) => ({ title, summary, quote }));
      if (miss.includes(msg.id)) requests = requests.slice(1);
      if (falseOn.includes(msg.id)) requests = [{ title: "made up", summary: "made up", quote: "Thanks!" }];
      return { requests, noRequestReason: requests.length ? null : "none", usage: { inputTokens: 1000, outputTokens: 100 } };
    },
  };
  return ex;
}

/** Joins the candidate whose title shares the request's cluster prefix, else starts a new one. */
const oracle = (request: MatchRequest, candidates: Candidate[]): MatchDecision => {
  const cluster = request.title.split(" ")[0];
  const hit = candidates.find((c) => c.title.startsWith(cluster));
  return hit
    ? { decision: "existing", suggestionId: hit.suggestionId, reason: "same" }
    : { decision: "new", newTitle: `${cluster} bucket`, reason: "new" };
};

const PRICES = { "test/gold-extractor": { input: 1, output: 5 }, "test/fake-matcher": { input: 2, output: 10 } };
const NOW = new Date("2026-11-18T12:00:00Z");

function options(over: Partial<EvalOptions> = {}): EvalOptions {
  return { stage: "all", runs: 1, maxCostUsd: 5, seed: 7, prices: PRICES, now: () => NOW, ...over };
}

function deps(extractor: Extractor = goldExtractor(), decide = oracle) {
  return { db: getDb(), extractor, embedder: fakeEmbedder, matcher: fakeMatcher(decide).matcher };
}

describe("runEval --stage all", () => {
  it("scores a perfect pipeline as perfect", async () => {
    const result = await runEval(deps(), DATASET, options());
    const run = done(result);

    expect(run.extraction!.metrics).toMatchObject({ missedRequestRate: 0, falseRequestRate: 0, countAccuracy: 1, goldRequests: 4 });
    expect(run.matching!.metrics).toMatchObject({ precision: 1, recall: 1, f1: 1 });
    expect(result.aborted).toBeNull();
  });

  it("counts a missed request and a request made up from a non-request", async () => {
    const result = await runEval(deps(goldExtractor({ miss: ["m1"], falseOn: ["m4"] })), DATASET, options());
    const m = done(result).extraction!.metrics;

    expect(m.missedRequestRate).toBeCloseTo(1 / 4, 6);
    expect(m.falseRequestRate).toBeCloseTo(1 / 2, 6);
    expect(m.countAccuracy).toBeCloseTo(3 / 5, 6);
    expect(m.messagesWithMisses.sort()).toEqual(["m1", "m4"]);
  });

  it("sets each message's received date from daysAgo", async () => {
    await runEval(deps(), DATASET, options());
    const rows = await getDb().execute<{ external_id: string; received_at: Date }>(
      sql`SELECT external_id, received_at FROM messages ORDER BY external_id`,
    );
    const daysAgo = Object.fromEntries(rows.rows.map((r) => [r.external_id, (NOW.getTime() - new Date(r.received_at).getTime()) / 86_400_000]));
    expect(daysAgo).toMatchObject({ "<m1@eval>": 3, m2: 1, m5: 10 });
  });

  it("finds the bare signature left in the cleaned email", async () => {
    const result = await runEval(deps(), DATASET, options());
    expect(done(result).extraction!.signatures.cleanBodyLeaks).toEqual(["m1"]);
    expect(done(result).extraction!.quotes.notFound).toEqual([]);
  });

  it("records each matcher call's top similarity, decision and whether it was right", async () => {
    const result = await runEval(deps(goldExtractor(), joinNearest), DATASET, options());
    const calls = done(result).matching!.calls;

    // joinNearest puts everything after the first request into one bucket, so the SSO requests
    // joining a CSV bucket (or the reverse) are wrong.
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.decision === "existing" && typeof c.topSimilarity === "number")).toBe(true);
    expect(calls.some((c) => c.correct === false)).toBe(true);
    expect(done(result).matching!.metrics.precision).toBeLessThan(1);
  });

  it("adds up tokens and cost per stage from the price table", async () => {
    const result = await runEval(deps(), DATASET, options());
    // 5 extraction calls × (1000 in at $1/M + 100 out at $5/M) = 5 × $0.0015.
    expect(result.usage.extract).toMatchObject({ calls: 5, inputTokens: 5000, outputTokens: 500 });
    expect(result.usage.extract.costUsd).toBeCloseTo(0.0075, 9);
    expect(result.costUsd).toBeCloseTo(result.usage.extract.costUsd + result.usage.match.costUsd, 9);
    expect(result.usage.extract.p50Ms).toBeGreaterThanOrEqual(0);
  });
});

describe("runEval results config", () => {
  it("names the dataset it ran on, so a holdout result can't pass for a main-set one", async () => {
    const holdout = await runEval(deps(), DATASET, options({ stage: "extract", dataset: "holdout" }));
    expect(holdout.config.dataset).toBe("holdout");
    const main = await runEval(deps(), DATASET, options({ stage: "extract" }));
    expect(main.config.dataset).toBe("main");
  });
});

describe("runEval --stage match", () => {
  it("places the gold requests, marked as gold, without calling the extractor", async () => {
    const extractor = goldExtractor();
    const result = await runEval(deps(extractor), DATASET, options({ stage: "match" }));

    expect(extractor.calls).toBe(0);
    expect(done(result).extraction).toBeUndefined();
    expect(done(result).matching!.metrics).toMatchObject({ f1: 1, goldPairs: 2 });
    const ids = await getDb().execute<{ model_id: string }>(sql`SELECT DISTINCT model_id FROM requests`);
    expect(ids.rows).toEqual([{ model_id: "gold" }]);
  });
});

describe("runEval across runs", () => {
  it("resets between runs, shuffles the order differently each run, and reports stability", async () => {
    const result = await runEval(deps(), DATASET, options({ runs: 3 }));

    const count = await getDb().execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM messages`);
    expect(count.rows[0].n).toBe(DATASET.messages.length);
    const orders = result.runs.map((r) => r.order.join(","));
    expect(new Set(orders).size).toBeGreaterThan(1);
    expect(result.summary.metrics.f1).toEqual({ mean: 1, min: 1, max: 1 });
    expect(result.summary.matchAgreement).toBe(1);
    expect(result.summary.extractionAgreement).toBe(1);
  });

  it("gives the same order for the same seed", async () => {
    const a = await runEval(deps(), DATASET, options({ runs: 2, seed: 42 }));
    const b = await runEval(deps(), DATASET, options({ runs: 2, seed: 42 }));
    expect(b.runs.map((r) => r.order)).toEqual(a.runs.map((r) => r.order));
  });
});

describe("runEval cost ceiling", () => {
  it("stops once spending passes the ceiling and keeps the partial results", async () => {
    // Each extraction call costs $0.0015, so a $0.004 ceiling is passed on the third call.
    const extractor = goldExtractor();
    const result = await runEval(deps(extractor), DATASET, options({ runs: 2, maxCostUsd: 0.004 }));

    expect(result.aborted).toBe("budget");
    expect(extractor.calls).toBeLessThanOrEqual(3 + 3); // in-flight calls at most the concurrency
    expect(result.costUsd).toBeGreaterThan(0.004);
    expect(result.runs).toEqual([{ run: 1, order: expect.any(Array), aborted: "budget" }]);
  });

  it("refuses to start when a model has no price", async () => {
    await expect(runEval(deps(), DATASET, options({ prices: {} }))).rejects.toThrow(/No price for test\/gold-extractor/);
  });
});
