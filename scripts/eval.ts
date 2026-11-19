// pnpm eval [--dataset main|holdout] [--stage extract|match|all] [--runs N] [--extract-model M] [--match-model M]
//           [--effort E] [--extract-effort E] [--prompt extract.v1,match.v1] [--max-cost USD]
//           [--seed N] [--threshold X]
// Runs the pipeline over eval/dataset (main) or eval/holdout against inbox_eval with real API calls, and writes
// eval/results/<timestamp>.json.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";
import { createDb, databaseUrlFor } from "../src/db/client";
import { createClaudeClient } from "../src/pipeline/claude-client";
import { createClaudeMatcher, MATCH_MODEL, type MatchEffort } from "../src/pipeline/claude-matcher";
import { createBgeEmbedder } from "../src/pipeline/embedder";
import { createHaikuExtractor, EXTRACT_MODEL, type Effort } from "../src/pipeline/haiku-extractor";
import { DEFAULT_PROMPT, getPrompt } from "../src/pipeline/prompts";
import { loadDataset } from "../src/eval/dataset";
import { runEval, type EvalDatasetName, type EvalStage } from "../src/eval/run";
import { formatSummary } from "../src/eval/summary";
import { migrateDatabase } from "./migrate";

const EVAL_DB = "inbox_eval";
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

const { values: args } = parseArgs({
  options: {
    dataset: { type: "string", default: "main" },
    stage: { type: "string", default: "all" },
    runs: { type: "string", default: "1" },
    "extract-model": { type: "string", default: EXTRACT_MODEL },
    "match-model": { type: "string", default: MATCH_MODEL },
    effort: { type: "string", default: "medium" },
    "extract-effort": { type: "string", default: "low" },
    prompt: { type: "string", default: `${DEFAULT_PROMPT.extract},${DEFAULT_PROMPT.match}` },
    "max-cost": { type: "string", default: "5" },
    seed: { type: "string" },
    threshold: { type: "string" },
  },
});

function fail(message: string): never {
  console.error(`[eval] ${message}`);
  process.exit(1);
}

const stage = args.stage as EvalStage;
if (!["extract", "match", "all"].includes(stage)) fail(`--stage must be extract, match or all`);
const runs = Number(args.runs);
if (!Number.isInteger(runs) || runs < 1) fail("--runs must be a whole number of at least 1");
const maxCostUsd = Number(args["max-cost"]);
if (!(maxCostUsd > 0)) fail("--max-cost must be a positive number of dollars");
for (const e of [args.effort, args["extract-effort"]]) if (!EFFORTS.includes(e!)) fail(`effort must be one of ${EFFORTS.join(", ")}`);
const prompts = Object.fromEntries(args.prompt!.split(",").map((v) => [v.split(".")[0], v.trim()]));
const extractPrompt = getPrompt("extract", prompts.extract ?? DEFAULT_PROMPT.extract);
const matchPrompt = getPrompt("match", prompts.match ?? DEFAULT_PROMPT.match);
const seed = args.seed ? Number(args.seed) : Math.floor(Math.random() * 1_000_000);

const DATASET_DIRS: Record<EvalDatasetName, string> = { main: "eval/dataset", holdout: "eval/holdout" };
const datasetName = args.dataset as EvalDatasetName;
if (!(datasetName in DATASET_DIRS)) fail("--dataset must be main or holdout");
const dataset = loadDataset(path.resolve(DATASET_DIRS[datasetName]));
if (!dataset.signedOff) fail("The gold labels aren't signed off (gold.json signedOff is null). No scoring before sign-off.");

// The eval only ever writes to its own database: create it if needed, then migrate it.
const admin = new pg.Client({ connectionString: databaseUrlFor("postgres") });
await admin.connect();
const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [EVAL_DB]);
if (exists.rowCount === 0) await admin.query(`CREATE DATABASE ${EVAL_DB}`);
await admin.end();
const url = databaseUrlFor(EVAL_DB);
await migrateDatabase(url);
const { db, pool } = createDb(url);

const claude = createClaudeClient();
const extractor = createHaikuExtractor(claude.client, {
  model: args["extract-model"],
  effort: args["extract-effort"] as Effort,
  prompt: extractPrompt.version,
});
const matcher = createClaudeMatcher(claude.client, {
  model: args["match-model"],
  effort: args.effort as MatchEffort,
  prompt: matchPrompt.version,
});

console.log(`[eval] ${datasetName} set, stage ${stage}, ${runs} run(s), seed ${seed}, ceiling $${maxCostUsd}, credential ${claude.source}`);
const result = await runEval(
  { db, extractor, embedder: createBgeEmbedder(), matcher },
  dataset,
  { stage, dataset: datasetName, runs, maxCostUsd, seed, threshold: args.threshold ? Number(args.threshold) : undefined },
);
await pool.end();

const hash = (text: string) => crypto.createHash("sha256").update(text).digest("hex").slice(0, 12);
const output = {
  ...result,
  config: {
    ...result.config,
    extractEffort: stage === "match" ? null : args["extract-effort"],
    matchEffort: stage === "extract" ? null : args.effort,
    prompts: {
      ...(stage !== "match" ? { [extractPrompt.version]: hash(extractPrompt.system) } : {}),
      ...(stage !== "extract" ? { [matchPrompt.version]: hash(matchPrompt.system) } : {}),
    },
  },
};
fs.mkdirSync("eval/results", { recursive: true });
const file = path.join("eval/results", `${result.startedAt.replace(/[:.]/g, "-")}${datasetName === "holdout" ? "-holdout" : ""}-${stage}.json`);
fs.writeFileSync(file, JSON.stringify(output, null, 2) + "\n");
console.log(formatSummary(output, file));
process.exit(result.aborted ? 2 : 0);
