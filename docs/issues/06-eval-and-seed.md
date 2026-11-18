# 06: Eval harness and seed data

**Depends on:** 04, 05. **PRD:** Quality, Seed data.

## Goal
A repeatable measurement of how good the pipeline is, and a seeded demo database produced by a real run.

## Scope
- A synthetic dataset, `eval/dataset/`: about 50 messages (email and form, about 40% non-requests), about 10 true suggestions, and the traps from the PRD. **Claude drafts it. The PM reviews and fixes the gold labels before any scoring.**
- Gold format: per message, the expected requests, each with its gold cluster ID.
- `pnpm eval` with `--stage extract|match|all`, `--extract-model`, `--match-model`, `--effort`, `--prompt`, `--runs N` (shuffled order). It runs against `inbox_eval` with real API calls.
  - Extraction metrics: missed-request rate, false-request rate, count accuracy. Requests are aligned to gold by the embedding similarity of their summaries, with the threshold recorded in the results.
  - Matching metrics: pairwise precision, recall and F1, plus stability. `--stage match` uses the gold requests.
- Each run writes `eval/results/<timestamp>.json` (config, prompt hashes, metrics, tokens, cost, p50/p95 latency) plus a terminal summary. Plus `pnpm eval:compare a b`.
- A Sonnet vs. Haiku matcher comparison. The result goes in decisions.
- `pnpm snapshot:export` (`inbox_eval` → `seed/snapshot.json`) and `pnpm seed` (resets `inbox` and loads the snapshot, no API calls).

## Acceptance criteria
- The PM has signed off the gold labels.
- At least one full run and one matcher comparison are recorded, with results committed. Targets that were missed are written up in decisions with the next step.
- `pnpm seed` on a fresh `inbox` gives a dashboard identical to the eval run's output.
- Metric code is unit-tested against hand-worked examples.

## Open questions for grilling
- How extracted requests are aligned to gold requests (the method and threshold), since this decides whether the extraction metrics can be trusted.
- The cost ceiling per eval run before asking.

## Follow-ups from earlier issues
- From 04: include emails whose signature has no sign-off line (a bare name, title and address) and check whether signature text leaks into requests. If it does, extend the sign-off heuristic in `src/pipeline/clean-email.ts` (D-068).
- From 05:
  - `createClaudeMatcher(client, { model, effort })` takes the matcher model and effort (D-077). Haiku gets no refusal fallback (D-078).
  - Decide whether a minimum-similarity threshold is needed (D-076).
  - `findCandidates` (`src/pipeline/candidates.ts`) can drive `--stage match` directly.
  - If `match.v1` is changed after the first eval run, the change goes in `match.v2`.

## Plan

Agreed in grilling on 2026-11-18 (Q1–Q16).

### Order of work
1. Draft the dataset. Publish the review page. The PM reviews and signs off, and the edits are applied to `gold.json`. **No scoring runs before sign-off.**
2. In parallel, build the harness, metrics, snapshot and seed test-first against fakes.
3. After sign-off:
   - one full run (`--stage all --runs 3`)
   - the matcher comparison (`--stage match --runs 3`, Sonnet vs. Haiku)
   - `snapshot:export`, then `pnpm seed`

### Dataset (`eval/dataset/`)
- **Files:**
  - `emails/*.eml`
  - `forms.json`
  - `gold.json`, which holds:
    - the clusters: id, title, and a note on what's in or out
    - each message's gold requests `{cluster, title, summary, quote}`, its `daysAgo`, and for emails its `signature` strings

  Reason: `--stage match` needs complete gold requests, and the signature check needs the strings.
- **Composition:** 50 messages (30 email, 20 form).
  - 20 non-requests: thank-yous, invoices, how-to questions, bug reports (one worded like a feature request), scheduling, out-of-office.
  - About 42 gold requests in about 10 clusters, plus 3 one-off requests.
- **Traps:**
  - 5 emails with several asks
  - paraphrase sets
  - near misses that must stay apart: CSV vs. PDF export, SSO vs. SCIM, Slack alerts vs. email digest
  - 6 long threads with signatures, 4 of them bare-name signatures
  - several people at one org, and free-mail senders
  - one prompt-injection message
- **Domains:** all use the reserved `.example` TLD. Reason: nothing in the set can resolve to a real company.

### Gold review (Q4, Q15, Q16)
- **The page:** a private claude.ai artifact with three tabs:
  - **Messages:** edit requests, change their cluster, add or delete, mark "no request", leave a note, tick "looks right".
  - **Groups:** rename, merge, split.
  - **Progress:** a reviewed count and a **Sign off** button.
- **Saving:** edits are stored in the artifact's shared database. I read them back with `ArtifactData`, apply them to `gold.json`, and show the diff.

Reason: the PM wanted an interactive review over hand-editing JSON. The data is synthetic, so a private page is fine.

### Harness (`pnpm eval`, Q3)
- **How it runs:** in-process, with no pg-boss worker. For each run:
  1. Reset `inbox_eval`.
  2. Ingest each message with `ingestEmail` and `ingestForm`, then set `received_at` from `daysAgo`.
  3. Run `runExtract`, 4 at a time, with a queue that does nothing.
  4. Run `runMatch` one message at a time, in shuffled order.

  Reason: it's the same stage code the worker runs, and it's deterministic to drive.
- **Latency:** timing wrappers around the Extractor and Matcher give p50/p95.
- **`--stage match`:** inserts the gold requests, embedded and marked `model_id = 'gold'`, then runs `runMatch`.
- **Options:**
  - `--stage extract|match|all`
  - `--extract-model`, `--match-model`
  - `--effort` (the matcher's; extraction keeps `low` unless `--extract-effort` is given)
  - `--prompt extract.v1,match.v1`, backed by a prompt registry
  - `--runs N`
  - `--max-cost` (default $5)

  The extractor gains `{model, effort, prompt}` options, as the matcher already has. Reason: the issue requires the options, and this keeps the worker's defaults unchanged.
- **Cost guard (Q2):** the run keeps a running total from a price table. If a run crosses the ceiling, it stops, writes partial results marked `aborted: budget`, and exits non-zero. Runs under $5 go ahead without asking.

### Metrics (`src/eval/`, unit-tested by hand)
- **Alignment (Q1):** within each message, one-to-one, greedy by bge cosine similarity of `title + summary`, cut-off **0.80**.
  - Every pair and its score is saved, and pairs scoring 0.75–0.85 are flagged.
  - The cut-off can be adjusted once after the first run, with the change recorded.

  Reason: messages hold 1–3 requests, so the cut-off is low-stakes, and the flags make it checkable.
- **Extraction:** missed-request rate, false-request rate and count accuracy, as in the PRD.
- **Matching:** pairwise precision, recall and F1 over gold requests.
  - Under `--stage all`, they're computed over aligned requests only (Q8).
  - The headline comes from `--stage match`.
- **Stability (Q7):**
  - every metric as mean, min and max
  - match agreement: the share of gold pairs with the same verdict in every run
  - extraction agreement: the share of messages with the same request count in every run
- **Signature leaks (Q10):** emails whose `clean_body` still holds a signature string, and requests that contain one. If there are leaks, the sign-off heuristic in `clean-email.ts` is extended test-first in this issue.
- **Quote fidelity (Q11):** the share of quotes not found in `clean_body` after normalizing whitespace and case. Reported, with no target.
- **Threshold evidence (Q9):** `Candidate` gains `distance`. Each matcher call records the top similarity, the decision and whether it was right. D-076 is decided from that distribution after the comparison.

### Results (Q6)
- **File:** `eval/results/<timestamp>.json` holds the config, prompt hashes, metrics, tokens, cost, p50/p95 latency and per-item detail (model output included).
- **Terminal:** metrics, cost and the ids of messages with misses.
- **Compare:** `pnpm eval:compare a b` diffs the metrics of two runs.

Reason: model text in results is allowed only because the eval data is synthetic. The app's logging rule is unchanged.

### Matcher comparison (Q14)
`--stage match --runs 3` on Sonnet and on Haiku, both at effort `medium`. Matching switches to Haiku only if its mean F1 is within 0.02 of Sonnet's and its match agreement is no worse. Reason: Haiku costs about 20× less, and quality has to hold.

### Snapshot and seed (Q12, Q13)
- **`pnpm snapshot:export`:** writes `inbox_eval` → `seed/snapshot.json`.
  - Tables: `organizations`, `people`, `messages`, `requests` and `suggestions`, with ids and embeddings kept.
  - Timestamps are stored relative to export time.
  - It refuses if any request has `model_id = 'gold'`, so only a real `--stage all` run becomes the seed.
- **`pnpm seed`:** resets `inbox`, loads the snapshot in foreign-key order and shifts the timestamps to now, so the demo never looks stale. It makes no API calls.
- **Identical-dashboard check:** a round-trip test on `inbox_test` (export, truncate, load) compares `listSuggestions` and `listNoRequestMessages`.

### Files
- **New:**
  - `src/eval/` (dataset loader, alignment, metrics, cost, runner, results, compare)
  - `src/seed/snapshot.ts`
  - `scripts/eval.ts`, `scripts/eval-compare.ts`, `scripts/snapshot-export.ts`, `scripts/seed.ts`
  - `src/pipeline/prompts/index.ts`
  - `eval/dataset/`, `eval/results/`, `seed/snapshot.json`
- **Changed:**
  - `src/pipeline/haiku-extractor.ts` (options)
  - `src/pipeline/candidates.ts` (`distance`)
  - `package.json` (scripts)
  - possibly `src/pipeline/clean-email.ts` (signatures)

## Outcome

**Shipped**
- **Dataset:** `eval/dataset/` holds 50 synthetic messages with PM-signed-off gold labels (D-089).
- **`pnpm eval`:** runs in-process on `inbox_eval` (D-090) and covers:
  - alignment at 0.75 (D-091)
  - extraction, matching, stability, signature and quote metrics (D-092)
  - a $5 cost ceiling (D-093)
  - per-item results files (D-094)
  - `pnpm eval:compare`
- **Pipeline changes:**
  - a prompt registry, plus model, effort and prompt options on the extractor (D-095)
  - `Candidate.similarity` (D-096)
  - bare-signature stripping (D-097)
  - `match.v2` (D-098)
  - Haiku as the matcher (D-099)
- **Seed:** `pnpm snapshot:export` and `pnpm seed` (D-102). `seed/snapshot.json` comes from the final run: 13 suggestions, 41 requests, 50 messages.
- **Results** (`eval/results/`):

  | Run | Matching F1 | Cost |
  |---|---|---|
  | First full run, Sonnet `match.v1` | 0.810 | |
  | `--stage match`, Sonnet v1 | 0.845 | |
  | `--stage match`, Sonnet v2 | 1.000 | $0.57 |
  | `--stage match`, Haiku v2 | 1.000 | $0.03 |
  | Final full run, Haiku/Haiku v2 | 0.991 | $0.055 |

  Every PRD target is met (D-101).

**Acceptance criteria**
- **PM sign-off:** the PM signed off with 0 edits (`gold.json` `signedOff`).
- **One full run and one matcher comparison committed:** the results files above. The one missed target (v1 F1 0.845) is written up in D-098.
- **`pnpm seed` gives the same dashboard as the eval:** a round-trip test in `src/seed/snapshot.test.ts`, plus a manual comparison of `inbox` and `inbox_eval`, plus dogfood.
- **Metric code is unit-tested against hand-worked examples:** `src/eval/*.test.ts`.

`pnpm check`: 242 tests pass. Dogfood: 10 of 10 pass.

**Deviations from the plan**
- The alignment threshold dropped from 0.80 to 0.75, the one adjustment the plan allowed (D-091).
- The plan's `Candidate.distance` shipped as `similarity` (D-096).
- `clean-email.ts` changed, because the first run found leaks (D-097).
- `match.v2` and the switch to Haiku came out of the eval (D-098, D-099).
- A failing test was committed once (`90edf91`) and fixed in the next commit (`e3f490d`).

**Follow-ups**
- The detail page shows `created_at` instead of `received_at`, and model titles can be narrow. Both are filed in issue 08.
- A holdout set for `match.v2` and the saturated model comparison are filed in issue 09.

## Dogfood

Against `inbox_dogfood` loaded from `seed/snapshot.json`, web on :3001, worker on the new defaults (Haiku `extract.v1`, Haiku `match.v2`).

**Happy path**
- [x] The seeded dashboard renders on `/pm`: 13 suggestions with people, orgs and mentions as in the eval, "New" badges, sorting. **Pass.**
- [x] A suggestion's detail page shows its requests, quotes and match reasons. **Pass.**
- [x] A paraphrased email ("can we get the on-time report out as a spreadsheet?") joins the seeded spreadsheet-export suggestion, and its people count goes up by one. **Pass.**
- [x] A PDF ask doesn't join the spreadsheet-export suggestion (near miss). **Pass.**
- [x] A thank-you email with a bare name-and-title signature shows in the no-request list with no name or title in the cleaned text. **Pass.**

**Bad input**
- [x] A request for something new (a mobile app) starts a new suggestion with a general, verb-first title and a "New" badge. **Pass.**
- [x] The prompt-injection form message creates no suggestion. **Pass.**
- [x] A malformed `.eml` still answers `400 malformed_email`. **Pass.**
- [x] `pnpm seed` run twice leaves the same counts. **Pass.**

**Failure**
- [x] With `FAULT_INJECT=match`, a new request lands in Needs attention; Retry places it once the worker restarts without the fault. **Pass.**

All 10 items pass. Recorded in `issue-06-eval-and-seed.gif`. The retried webhook ask ("HTTP callback when a shipment is delivered") joined "Send webhooks on shipment delivery".

**Follow-ups found while dogfooding**
- The detail page's "Received" column shows when the request was created, so every seeded request reads as today. It should show the message's `received_at` (issue 08).
- Titles the model writes for new suggestions can be narrower than the capability, for example "Send webhooks on shipment delivery". Worth a look in the next prompt revision.
- `match.v2` was tuned on the eval set. A holdout set is needed to confirm it generalizes.
