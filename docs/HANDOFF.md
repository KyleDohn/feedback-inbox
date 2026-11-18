# Handoff

Read this first every session, and update it at the end. `/finish-issue` does the update. Keep it current: delete lines that have gone stale rather than piling more on top.

## Next up

**Issue 06: Eval harness and seed data** (`docs/issues/06-eval-and-seed.md`). Start it with `/next-issue`.

## Issue status

The status table lives only here. Values are `todo`, `in-progress`, `in-review` (waiting for signoff) and `done`.

| # | Issue | Status | Branch |
|---|---|---|---|
| 01 | Walking skeleton | done | `issue/01-walking-skeleton` |
| 02 | Real extraction and embeddings | done | `issue/02-real-extraction` |
| 03 | Failures, retries, Needs attention | done | `issue/03-failures-and-retries` |
| 04 | Email ingestion | done | `issue/04-email-ingestion` |
| 05 | Matching and ranking | done | `issue/05-matching` |
| 06 | Eval harness and seed data | in-progress | `issue/06-eval-and-seed` |
| 07 | Design system and theme | todo | |
| 08 | PM curation | todo | |
| 09 | Demo readiness | todo | |
| 10 | *Stretch:* Sales/support view | todo | |
| 11 | *Stretch:* Voting | todo | |

The must-haves are 01–06. If time runs short, cut voting first, then the sales view, then roadmap ordering.

## How to run

`package.json` is authoritative.

| Command | What it does |
|---|---|
| `docker compose up --build` | The full stack against `inbox`: db, a one-shot `migrate`, web on :3000, worker |
| `docker compose up -d db`, then `pnpm dev` and `pnpm worker` | Dev loop with hot reload (`DATABASE_URL` must point at `localhost:5433/inbox`) |
| `pnpm dogfood` | Migrates `inbox_dogfood`, then runs web on :3001 and the worker against it |
| `pnpm dogfood --no-worker` | Web only. Run the worker separately (`DATABASE_URL=postgres://inbox:inbox@localhost:5433/inbox_dogfood pnpm worker`) to restart it, kill it or give it a fault |
| `pnpm db:reset <inbox\|dogfood\|test\|eval>` | Drop, recreate and migrate one database (Drizzle schema plus pg-boss queues) |
| `pnpm db:migrate [db]` | Migrate `DATABASE_URL`, or the named database |
| `pnpm db:generate` | Generate a Drizzle migration from `src/db/schema.ts` |
| `pnpm test` | Vitest against `inbox_test` (global setup migrates it, and each test truncates it) |
| `pnpm check` | Typecheck, lint and test |
| `curl -H 'content-type: message/rfc822' --data-binary @fixtures/email/single-ask.eml localhost:3001/api/inbound/email` | Post a synthetic email to the webhook (dogfood port). The fixtures live in `fixtures/email/` |
| `pnpm eval` / `pnpm seed` | Issue 06 |

Environment variables (see `.env.example`):
- `DATABASE_URL`.
- A Claude credential, used in this order: `ANTHROPIC_API_KEY`, then `ANTHROPIC_AUTH_TOKEN` (an OAuth bearer token), then an `ant auth login` profile (D-046).
- `MODEL_CACHE_DIR` (default `.cache/models`).
- `FAULT_INJECT=<extract|embed|match>[:<error code>]` makes that stage fail. The code defaults to `model_unavailable`, a bad value stops the worker at startup, and you clear it by restarting the worker without it.
- `EMBED_REAL=1` runs the real-model embedder test.

Next.js reads `.env`, but `pnpm worker`, `pnpm dogfood` and the `db:*` scripts don't yet (issue 09). Export the variables, or run `set -a && . ./.env && set +a` before `pnpm dogfood`.

## Gotchas

- `inbox` holds the seeded demo data. Tests use `inbox_test`, dogfooding uses `inbox_dogfood`, and the eval uses `inbox_eval`.
- The first embedding call downloads the `bge-small` model (about 130 MB) into `MODEL_CACHE_DIR` (a docker volume in compose, `.cache/models` locally, which is gitignored).
- `pnpm worker` makes real Haiku calls for extraction and real Sonnet calls for matching. There are no pass-through stages any more (D-040, D-088). Without a credential, messages fail on the first attempt as `auth` and show in Needs attention.
- The first message into an empty inbox never calls the matcher (D-074), so `FAULT_INJECT=match` only takes effect once a suggestion exists.
- An `ANTHROPIC_AUTH_TOKEN` is short-lived and isn't refreshed. For long runs, use an API key or an `ant auth login` profile.
- Don't use a Claude subscription token (`claude setup-token`) for the app (D-046).
- `runExtract` skips messages past extraction, including a `failed` message that already has requests (D-050, D-053). To re-extract a message on purpose, delete its requests and set it back to `received`. To recover a failed message, use Retry (`POST /api/messages/:id/retry` as the PM).
- `scripts/dogfood.ts` stops web and worker together. Use `pnpm dogfood --no-worker` to manage the worker separately.
- **Postgres is on host port 5433**, not 5432. A local Homebrew Postgres on 5432 answers instead and fails with `role "inbox" does not exist`.
- Don't run smoke tests against `inbox`. Use `inbox_dogfood` (`pnpm dogfood`) and leave `inbox` for the seed.
- pg-boss ignores `singletonKey` on `standard` queues. Stage queues must be created with `policy: "exclusive"` (`ensureQueues`, D-027).
- `ensureQueues` rewrites the stage queues' retry policy every time a worker starts (D-064). The test worker sets a 1s delay on `inbox_test`, so don't copy the test options into `main.ts`.
- A killed worker's job retries about 20s after the worker restarts, once its heartbeat lapses (D-058). If the last attempt is the one that dies, the message ends `failed`/`stalled`.
- Retry backoff is 5–10s and then 10–20s. Restarting the worker while a job waits to retry swaps in the new worker's fault setting.
- The project is pinned to ESLint 9 and TypeScript 6.0 (D-033). Don't bump them until `eslint-config-next` and `typescript-eslint` support the newer versions.
- An email's `raw_body` is the whole `.eml`, with headers and the quoted thread. Show `subject` or `clean_body` to people, never `raw_body` (D-072).
- `mailparser` and `email-reply-parser` are pinned exactly (D-073). Bump them deliberately, to a version that's at least a week old.
- The sign-off heuristic (D-068) only catches signatures that start with a sign-off line such as "Thanks," or "Best,". A bare name and title block gets through. Issue 06 measures this.
- For a dynamic page (`[id]`), read `params` in a server `page.tsx` and pass them to a client view. A client page that calls `use(params)` made every `/pm` page reload in a loop under `next dev` (D-087).
- Prompts are versioned files (`extract.v1`, `match.v1`). Once an eval has run on one, wording changes go in a new version.
- To stop a worker started with `pnpm worker`, kill its PIDs. `pkill -f "tsx src/worker/main.ts"` doesn't match: the process runs as `node …/tsx/dist/cli.mjs src/worker/main.ts`.
- `next build` and `next dev` rewrite `tsconfig.json` (formatting and type include paths). That's expected, so commit it.

## Last session

**2026-11-18, issue 05: matching and ranking** (merged to `main`).
- Grilled 14 questions:
  - The search lives in the stage.
  - No threshold.
  - Free-mail counts as its own org.
  - A minimal detail page and sorting on the server.
  - Model and effort as options.
  - Every status is a candidate.
  - `S1`–`S5` labels.
  - The quote and nearest members go to the model.
  - An exact top-50 scan.
  - Unusable answers are `schema_invalid`.
  - The model titles new buckets.
  - Effort `medium`.
  - Mentions count distinct messages.

  These are D-074 to D-088.
- Built with 199 tests (41 new) and a sensitivity check on the duplicate-messages test (it fails at concurrency 2).
- Dogfood ran on real Sonnet: 18 items and 2 fixes (a reload loop on `/pm` pages, and `S1` labels in reasons). The recording is `issue-05-matching.gif`.
- The Sonnet refusal fallback (D-078) was added after the grilling and raised with the user.
- The `finish-issue` walkthrough now opens with a data-flow diagram and a step-by-step journey, and shows each file's imports among the changed files.
