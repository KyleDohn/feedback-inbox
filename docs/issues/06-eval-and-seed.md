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

## Outcome
_Filled in by /finish-issue._
