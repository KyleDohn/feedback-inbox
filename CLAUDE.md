# Feedback Inbox

Customer email and form messages arrive, an LLM extracts the product requests in them, each request is matched into a suggestion bucket (local embeddings narrow the candidates, then an LLM decides), and a PM curates the buckets in a dashboard.

## Start here

- **`docs/HANDOFF.md`**: read it first, every session. It holds issue status, what's next, how to run things and the gotchas.
- **`docs/prd.md`**: what we're building and why, including the "Not doing" list.
- **`docs/decisions.md`**: a running log of decisions with the reason for each. Append to it, and never rewrite past entries.
- **`docs/issues/NN-*.md`**: one thin end-to-end slice per issue.
- `notes.md` is the original plan, and `docs/brief.md` the project brief. Both are read-only sources.

## Workflow

Each issue runs `/next-issue` → `dogfood` → `finish-issue` (skills in `.claude/skills/`). Main receives work only through `finish-issue`, after the user signs off.

**Big decisions: ask, don't assume.** Mid-build, stop and ask the user, with a recommendation, when a choice:
- changes the data model or an API contract
- changes what leaves the machine or gets logged
- adds user-visible behavior the PRD and issue don't cover
- grows or cuts scope

For anything smaller, take the conventional option and record it for `docs/decisions.md`.

When the plan turns out wrong, agree the change with the user, then update the PRD, the affected issues and the decisions log to match.

## Stack

TypeScript, pnpm, Next.js (App Router: UI and API), Tailwind v4 (tokens in `src/app/globals.css`, base components in `src/ui/components`), a separate worker (`src/worker`, pg-boss), Drizzle, Postgres with pgvector, transformers.js (`bge-small-en-v1.5`, 384 dims), `@anthropic-ai/sdk`, Vitest, Docker Compose. Scripts are defined in `package.json`, and HANDOFF explains them.

There are four databases, each with its own job:
- `inbox`: seeded demo data. Nothing else writes to it.
- `inbox_test`: tests.
- `inbox_dogfood`: the `dogfood` skill, on :3001.
- `inbox_eval`: `pnpm eval`.

## Rules

- **Confidentiality.**
  - Only cleaned, masked message text goes to the model.
  - Logs carry IDs, statuses, timings, token counts and error codes, never message text or model output.
  - Every dataset in the repo is synthetic.
- **Model calls.** Load the `claude-api` skill before writing or changing one. Use `claude-haiku-5-5` for extraction and for matching (D-099), with structured output through `output_config.format`. Set effort explicitly. Prompts live in versioned files (`extract.v1`, `match.v2`); once an eval has run on one, changes go in a new version.
- **Tests.** Use the `tdd` skill for pipeline, matching, API and data logic. Claude and the embedder sit behind interfaces and are replaced by fakes in tests. The database is the real `inbox_test`. Keep UI tests light, since dogfooding covers the UI.
- **Idempotency.** Every write path is safe to repeat. The PRD's idempotency table lists the keys.
- **Docs.** Write all docs as product documentation for the team building and using this inbox.
