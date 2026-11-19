import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { messages, requests, suggestions } from "@/db/schema";
import { ingestEmail } from "@/ingest/ingest-email";
import { ingestForm } from "@/ingest/ingest-form";
import type { JobQueue } from "@/queue/job-queue";
import type { Candidate } from "@/pipeline/candidates";
import { recordFailure } from "@/pipeline/recovery";
import { runExtract, runMatch, type StageDeps } from "@/pipeline/stages";
import type { Embedder, Extractor, Matcher, MatchRequest, TokenUsage } from "@/pipeline/types";
import { ALIGN_THRESHOLD, alignRequests, type Alignment } from "./align";
import { pairKey, pairwiseMetrics, predictedSamePairs, stability, type ClusterItem } from "./cluster-metrics";
import { costUsd, priceFor, PRICES, type Price } from "./cost";
import type { Dataset, DatasetMessage } from "./dataset";
import { extractionMetrics, quoteFidelity, signatureLeaks, type MessageExtraction } from "./extraction-metrics";

export type EvalStage = "extract" | "match" | "all";

/** Which set under `eval/` a run scores. Only `holdout` numbers are quoted, since the prompts were tuned on `main`. */
export type EvalDatasetName = "main" | "holdout";

export type EvalOptions = {
  stage: EvalStage;
  dataset?: EvalDatasetName;
  runs: number;
  maxCostUsd: number;
  /** Seeds the shuffle. Run i uses seed + i, so the same seed repeats the same orders. */
  seed: number;
  prices?: Record<string, Price>;
  threshold?: number;
  extractConcurrency?: number;
  now?: () => Date;
};

export type EvalDeps = { db: Db; extractor: Extractor; embedder: Embedder; matcher: Matcher };

/** The model id written on gold requests under `--stage match`. `snapshot:export` refuses them. */
export const GOLD_MODEL_ID = "gold";

class BudgetExceeded extends Error {}

/** Records tokens, cost and latency per stage, and stops the run once the ceiling is passed. */
class Meter {
  readonly stages = {
    extract: { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, ms: [] as number[] },
    match: { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, ms: [] as number[] },
  };
  constructor(private readonly maxCostUsd: number) {}
  get total() {
    return this.stages.extract.costUsd + this.stages.match.costUsd;
  }
  record(stage: "extract" | "match", usage: TokenUsage, price: Price, ms: number) {
    const s = this.stages[stage];
    s.calls++;
    s.inputTokens += usage.inputTokens;
    s.outputTokens += usage.outputTokens;
    s.costUsd += costUsd(usage, price);
    s.ms.push(ms);
    if (this.total > this.maxCostUsd) throw new BudgetExceeded();
  }
  check() {
    if (this.total > this.maxCostUsd) throw new BudgetExceeded();
  }
}

type MatchCall = {
  key: string | null;
  topSimilarity: number;
  decision: "existing" | "new";
  suggestionId: string | null;
  candidateIds: string[];
};

/** Nothing is queued: the eval drives the stages itself. */
const noQueue: JobQueue = { enqueue: async () => true };

/**
 * Runs the pipeline over the dataset `runs` times, each time from an empty database in a new
 * shuffled order, and scores it against gold (issue 06 plan). Writes only to the database it's
 * given. Stops early, keeping what it has, once spending passes `maxCostUsd`.
 */
export async function runEval(deps: EvalDeps, dataset: Dataset, opts: EvalOptions) {
  const prices = opts.prices ?? PRICES;
  const usesExtractor = opts.stage !== "match";
  const usesMatcher = opts.stage !== "extract";
  const extractPrice = usesExtractor ? priceFor(deps.extractor.modelId, prices) : null;
  const matchPrice = usesMatcher ? priceFor(deps.matcher.modelId, prices) : null;
  const now = opts.now ?? (() => new Date());
  const meter = new Meter(opts.maxCostUsd);
  const startedAt = now().toISOString();

  // Gold requests keyed `<message id>#<index>`, with embeddings of the same text the stage embeds.
  const goldList = dataset.messages.flatMap((m) => m.gold.map((r, i) => ({ key: `${m.id}#${i}`, messageId: m.id, ...r })));
  const goldEmbeddings = goldList.length ? await deps.embedder.embed(goldList.map((r) => `${r.title}\n${r.summary}`)) : [];
  const goldEmbedding = new Map(goldList.map((r, i) => [r.key, goldEmbeddings[i]]));
  const goldCluster = new Map(goldList.map((r) => [r.key, r.cluster]));

  type CompletedRun = Awaited<ReturnType<typeof runOnce>>;
  const runs: (CompletedRun | { run: number; order: string[]; aborted: "budget" })[] = [];
  let aborted: "budget" | null = null;
  for (let i = 0; i < opts.runs; i++) {
    const order = shuffle(dataset.messages, opts.seed + i);
    try {
      runs.push(await runOnce(i, order));
    } catch (err) {
      if (!(err instanceof BudgetExceeded)) throw err;
      // A half-finished run would score as if the rest had found nothing, so it keeps no scores.
      runs.push({ run: i + 1, order: order.map((m) => m.id), aborted: "budget" });
      aborted = "budget";
      break;
    }
  }
  const completed = runs.filter((r): r is CompletedRun => !("aborted" in r));

  async function runOnce(index: number, order: DatasetMessage[]) {
    await resetEvalData(deps.db);
    const rowIdByMessage = await ingest(order);
    const calls: MatchCall[] = [];
    const keyByRequest = new Map<string, string | null>(); // "<title>\0<quote>" → gold key

    const extractor: Extractor = {
      modelId: deps.extractor.modelId,
      async extract(body) {
        meter.check();
        const t = performance.now();
        const found = await deps.extractor.extract(body);
        meter.record("extract", found.usage, extractPrice!, performance.now() - t);
        return found;
      },
    };
    const matcher: Matcher = {
      modelId: deps.matcher.modelId,
      async match(request: MatchRequest, candidates: Candidate[]) {
        meter.check();
        const t = performance.now();
        const answer = await deps.matcher.match(request, candidates);
        calls.push({
          key: keyByRequest.get(`${request.title}\0${request.quote}`) ?? null,
          topSimilarity: candidates[0]?.similarity ?? 0,
          decision: answer.decision,
          suggestionId: answer.decision === "existing" ? answer.suggestionId : null,
          candidateIds: candidates.map((c) => c.suggestionId),
        });
        meter.record("match", answer.usage, matchPrice!, performance.now() - t);
        return answer;
      },
    };
    const stageDeps: StageDeps = { db: deps.db, queue: noQueue, extractor, embedder: deps.embedder, matcher };

    let extraction: Awaited<ReturnType<typeof scoreExtraction>> | undefined;
    // Which gold request each stored request stands for, once known.
    const goldKeyOfRequest = new Map<string, string>();

    if (usesExtractor) {
      await pool(order, opts.extractConcurrency ?? 4, (m) => attempt(rowIdByMessage.get(m.id)!, (id) => runExtract(stageDeps, id)));
      extraction = await scoreExtraction(order, rowIdByMessage, goldKeyOfRequest);
    } else {
      await insertGoldRequests(order, rowIdByMessage, goldKeyOfRequest);
    }

    let matching: Awaited<ReturnType<typeof scoreMatching>> | undefined;
    if (usesMatcher) {
      const rows = await deps.db
        .select({ id: requests.id, title: requests.title, quote: requests.quote })
        .from(requests);
      for (const r of rows) keyByRequest.set(`${r.title}\0${r.quote}`, goldKeyOfRequest.get(r.id) ?? null);
      for (const m of order) {
        const rowId = rowIdByMessage.get(m.id)!;
        const [msg] = await deps.db.select({ status: messages.status }).from(messages).where(eq(messages.id, rowId));
        if (msg.status === "matching") await attempt(rowId, (id) => runMatch(stageDeps, id));
      }
      matching = await scoreMatching(goldKeyOfRequest, calls);
    }

    return { run: index + 1, order: order.map((m) => m.id), extraction, matching };
  }

  /**
   * One stage call with no retries. A model failure marks the message failed, as the worker would
   * on its last attempt, and the run carries on: the message scores as finding nothing.
   */
  async function attempt(rowId: string, run: (id: string) => Promise<unknown>) {
    try {
      await run(rowId);
    } catch (err) {
      if (err instanceof BudgetExceeded) throw err;
      await recordFailure(deps.db, rowId, err, true);
    }
  }

  async function ingest(order: DatasetMessage[]) {
    const rowIdByMessage = new Map<string, string>();
    const ingestDeps = { db: deps.db, queue: noQueue };
    for (const m of order) {
      let messageId: string;
      if (m.source === "email") {
        const result = await ingestEmail(ingestDeps, m.raw);
        if (!result.ok) throw new Error(`${m.id}: ${result.detail}`);
        messageId = result.messageId;
      } else {
        ({ messageId } = await ingestForm(ingestDeps, { ...m.form, idempotencyKey: m.id }));
      }
      const receivedAt = new Date(now().getTime() - m.daysAgo * 86_400_000);
      await deps.db.update(messages).set({ receivedAt, updatedAt: receivedAt }).where(eq(messages.id, messageId));
      rowIdByMessage.set(m.id, messageId);
    }
    return rowIdByMessage;
  }

  async function insertGoldRequests(order: DatasetMessage[], rowIdByMessage: Map<string, string>, goldKeyOfRequest: Map<string, string>) {
    for (const m of order) {
      const rowId = rowIdByMessage.get(m.id)!;
      if (m.gold.length === 0) {
        await deps.db.update(messages).set({ status: "no_request", noRequestReason: "Gold: no request" }).where(eq(messages.id, rowId));
        continue;
      }
      const inserted = await deps.db
        .insert(requests)
        .values(m.gold.map((r, i) => ({
          messageId: rowId,
          title: r.title,
          summary: r.summary,
          quote: r.quote,
          embedding: goldEmbedding.get(`${m.id}#${i}`)!,
          modelId: GOLD_MODEL_ID,
        })))
        .returning({ id: requests.id });
      inserted.forEach((row, i) => goldKeyOfRequest.set(row.id, `${m.id}#${i}`));
      await deps.db.update(messages).set({ status: "matching" }).where(eq(messages.id, rowId));
    }
  }

  async function scoreExtraction(order: DatasetMessage[], rowIdByMessage: Map<string, string>, goldKeyOfRequest: Map<string, string>) {
    const perMessage = [];
    const forMetrics: MessageExtraction[] = [];
    const signatureChecks = [];
    const quotes = [];
    for (const m of order) {
      const rowId = rowIdByMessage.get(m.id)!;
      const [msg] = await deps.db
        .select({ status: messages.status, cleanBody: messages.cleanBody, errorCode: messages.errorCode })
        .from(messages)
        .where(eq(messages.id, rowId));
      const found = await deps.db
        .select({ id: requests.id, title: requests.title, summary: requests.summary, quote: requests.quote, embedding: requests.embedding })
        .from(requests)
        .where(eq(requests.messageId, rowId))
        .orderBy(requests.createdAt, requests.id);
      const alignment: Alignment = alignRequests(
        m.gold.map((_, i) => goldEmbedding.get(`${m.id}#${i}`)!),
        found.map((r) => r.embedding ?? []),
        { threshold: opts.threshold ?? ALIGN_THRESHOLD },
      );
      for (const p of alignment.pairs) goldKeyOfRequest.set(found[p.extracted].id, `${m.id}#${p.gold}`);
      forMetrics.push({ id: m.id, goldCount: m.gold.length, extractedCount: found.length, alignment });
      const cleanBody = msg.cleanBody ?? "";
      if (m.source === "email") {
        signatureChecks.push({ id: m.id, cleanBody, signature: m.signature, requestTexts: found.map((r) => `${r.title} ${r.summary} ${r.quote}`) });
      }
      for (const r of found) quotes.push({ messageId: m.id, quote: r.quote, cleanBody });
      perMessage.push({
        id: m.id,
        status: msg.status,
        errorCode: msg.errorCode,
        gold: m.gold.map((r) => ({ cluster: r.cluster, title: r.title })),
        extracted: found.map(({ title, summary, quote }) => ({ title, summary, quote })),
        alignment: { pairs: alignment.pairs, missedGold: alignment.missedGold, extraExtracted: alignment.extraExtracted, borderline: alignment.borderline },
      });
    }
    return {
      metrics: extractionMetrics(forMetrics),
      signatures: signatureLeaks(signatureChecks),
      quotes: quoteFidelity(quotes),
      requestCounts: Object.fromEntries(forMetrics.map((m) => [m.id, m.extractedCount])),
      perMessage,
    };
  }

  async function scoreMatching(goldKeyOfRequest: Map<string, string>, calls: MatchCall[]) {
    const placed = await deps.db
      .select({ id: requests.id, title: requests.title, suggestionId: requests.suggestionId, reason: requests.matchReason, bucket: suggestions.title })
      .from(requests)
      .leftJoin(suggestions, eq(suggestions.id, requests.suggestionId));
    const items: ClusterItem[] = [];
    const clustersOfBucket = new Map<string, string[]>();
    for (const r of placed) {
      const key = goldKeyOfRequest.get(r.id);
      if (!key || !r.suggestionId) continue;
      items.push({ key, gold: goldCluster.get(key)!, predicted: r.suggestionId });
      clustersOfBucket.set(r.suggestionId, [...(clustersOfBucket.get(r.suggestionId) ?? []), goldCluster.get(key)!]);
    }
    // A bucket stands for the gold cluster most of its members belong to, as the run ended.
    const majority = (bucket: string, without: string | null) => {
      const counts = new Map<string, number>();
      for (const c of clustersOfBucket.get(bucket) ?? []) counts.set(c, (counts.get(c) ?? 0) + 1);
      if (without) counts.set(without, (counts.get(without) ?? 0) - 1);
      return [...counts.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    };
    const scoredCalls = calls.map((c) => {
      const cluster = c.key ? goldCluster.get(c.key)! : null;
      let correct: boolean | null = null;
      if (cluster) {
        correct = c.decision === "existing"
          ? majority(c.suggestionId!, cluster) === cluster
          : !c.candidateIds.some((id) => majority(id, null) === cluster);
      }
      return { key: c.key, topSimilarity: round(c.topSimilarity), decision: c.decision, correct };
    });
    const buckets = new Map<string, { title: string; members: { key: string | null; title: string; reason: string | null }[] }>();
    for (const r of placed) {
      if (!r.suggestionId) continue;
      const b = buckets.get(r.suggestionId) ?? { title: r.bucket ?? "", members: [] };
      b.members.push({ key: goldKeyOfRequest.get(r.id) ?? null, title: r.title, reason: r.reason });
      buckets.set(r.suggestionId, b);
    }
    return {
      metrics: pairwiseMetrics(items),
      samePairs: predictedSamePairs(items),
      scoredKeys: items.map((i) => i.key),
      calls: scoredCalls,
      buckets: [...buckets.values()],
    };
  }

  // Stability: matching over gold pairs scored in every run, extraction over every message.
  const scoredInAll = completed.length
    ? completed.map((r) => new Set(r.matching?.scoredKeys ?? [])).reduce((a, b) => new Set([...a].filter((k) => b.has(k))))
    : new Set<string>();
  const keys = [...scoredInAll].sort();
  const pairUniverse: string[] = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) pairUniverse.push(pairKey(keys[i], keys[j]));
  const summary = stability(
    completed.map((r) => ({
      metrics: {
        ...(r.extraction ? pick(r.extraction.metrics, ["missedRequestRate", "falseRequestRate", "countAccuracy"]) : {}),
        ...(r.matching ? pick(r.matching.metrics, ["precision", "recall", "f1"]) : {}),
      },
      samePairs: r.matching?.samePairs,
      requestCounts: r.extraction?.requestCounts,
    })),
    { pairUniverse },
  );

  const usage = Object.fromEntries(
    (["extract", "match"] as const).map((stage) => {
      const { ms, ...rest } = meter.stages[stage];
      return [stage, { ...rest, costUsd: round(rest.costUsd), p50Ms: percentile(ms, 50), p95Ms: percentile(ms, 95) }];
    }),
  ) as Record<"extract" | "match", { calls: number; inputTokens: number; outputTokens: number; costUsd: number; p50Ms: number; p95Ms: number }>;

  return {
    startedAt,
    finishedAt: now().toISOString(),
    aborted,
    config: {
      stage: opts.stage,
      dataset: opts.dataset ?? "main",
      runs: opts.runs,
      seed: opts.seed,
      maxCostUsd: opts.maxCostUsd,
      alignThreshold: opts.threshold ?? ALIGN_THRESHOLD,
      extractor: usesExtractor ? deps.extractor.modelId : null,
      matcher: usesMatcher ? deps.matcher.modelId : null,
      datasetSignedOff: dataset.signedOff,
    },
    usage,
    costUsd: round(meter.total),
    summary,
    runs,
  };
}

export type EvalResult = Awaited<ReturnType<typeof runEval>>;

/** Empties the app tables. The eval only ever runs against its own database (or the test one). */
export async function resetEvalData(db: Db) {
  await db.execute(sql`TRUNCATE requests, suggestions, messages, people, organizations RESTART IDENTITY CASCADE`);
}

/** Seeded Fisher-Yates (mulberry32), so a seed always gives the same order. */
export function shuffle<T>(items: T[], seed: number): T[] {
  let s = seed >>> 0;
  const random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function pool<T>(items: T[], size: number, work: (item: T) => Promise<unknown>) {
  let next = 0;
  let failure: unknown = null;
  const worker = async () => {
    while (failure === null && next < items.length) {
      const item = items[next++];
      try {
        await work(item);
      } catch (err) {
        failure ??= err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  if (failure !== null) throw failure;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]);
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

function pick<T extends object, K extends keyof T>(o: T, keys: K[]): Record<string, number> {
  return Object.fromEntries(keys.map((k) => [k, o[k] as number]));
}

