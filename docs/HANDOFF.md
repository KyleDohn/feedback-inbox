# Handoff

Read this first every session, and update it at the end. `/finish-issue` does the update. Keep it current: delete lines that have gone stale rather than piling more on top.

## Next up

**Issue 03: Failures, retries, Needs attention** (`docs/issues/03-failures-and-retries.md`), once issue 02 is merged. Start it with `/next-issue`.

## Issue status

The status table lives only here. Values are `todo`, `in-progress`, `in-review` (waiting for signoff) and `done`.

| # | Issue | Status | Branch |
|---|---|---|---|
| 01 | Walking skeleton | done | `issue/01-walking-skeleton` |
| 02 | Real extraction and embeddings | in-review | `issue/02-real-extraction` |
| 03 | Failures, retries, Needs attention | todo | |
| 04 | Email ingestion | todo | |
| 05 | Matching and ranking | todo | |
| 06 | Eval harness and seed data | todo | |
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
| `pnpm db:reset <inbox\|dogfood\|test\|eval>` | Drop, recreate and migrate one database (Drizzle schema plus pg-boss queues) |
| `pnpm db:migrate [db]` | Migrate `DATABASE_URL`, or the named database |
| `pnpm db:generate` | Generate a Drizzle migration from `src/db/schema.ts` |
| `pnpm test` | Vitest against `inbox_test` (global setup migrates it, and each test truncates it) |
| `pnpm check` | Typecheck, lint and test |
| `pnpm eval` / `pnpm seed` | Issue 06 |

Environment variables (see `.env.example`):
- `DATABASE_URL`.
- A Claude credential, used in this order: `ANTHROPIC_API_KEY`, then `ANTHROPIC_AUTH_TOKEN` (an OAuth bearer token), then an `ant auth login` profile (D-046).
- `MODEL_CACHE_DIR` (default `.cache/models`).
- `FAULT_INJECT` (issue 03).
- `EMBED_REAL=1` runs the real-model embedder test.

Next.js reads `.env`, but `pnpm worker`, `pnpm dogfood` and the `db:*` scripts don't yet (issue 09). Export the variables, or run `set -a && . ./.env && set +a` before `pnpm dogfood`.

## Gotchas

- `inbox` holds the seeded demo data. Tests use `inbox_test`, dogfooding uses `inbox_dogfood`, and the eval uses `inbox_eval`.
- The first embedding call downloads the `bge-small` model (about 130 MB) into `MODEL_CACHE_DIR` (a docker volume in compose, `.cache/models` locally, which is gitignored).
- `pnpm worker` makes real Haiku calls, and there's no pass-through extractor any more (D-040). Without a credential, extract jobs fail with `AuthenticationError`.
- An `ANTHROPIC_AUTH_TOKEN` is short-lived and isn't refreshed. For long runs, use an API key or an `ant auth login` profile.
- Don't use a Claude subscription token (`claude setup-token`) for the app (D-046).
- `runExtract` skips messages past extraction (D-050). To re-extract a message on purpose, set its status back to `received`.
- `scripts/dogfood.ts` stops web and worker together. To stop only the worker, run `next dev -p 3001` and `pnpm worker` separately against `inbox_dogfood`.
- **Postgres is on host port 5433**, not 5432. A local Homebrew Postgres on 5432 answers instead and fails with `role "inbox" does not exist`.
- Don't run smoke tests against `inbox`. Use `inbox_dogfood` (`pnpm dogfood`) and leave `inbox` for the seed.
- pg-boss ignores `singletonKey` on `standard` queues. Stage queues must be created with `policy: "exclusive"` (`ensureQueues`, D-027).
- The project is pinned to ESLint 9 and TypeScript 6.0 (D-033). Don't bump them until `eslint-config-next` and `typescript-eslint` support the newer versions.
- `next build` and `next dev` rewrite `tsconfig.json` (formatting and type include paths). That's expected, so commit it.

## Last session

**2026-11-17, issue 02: real extraction and embeddings** (in review on `issue/02-real-extraction`).
- Grilled 11 questions:
  - Haiku at effort `low`, with capability-phrase titles.
  - Embedding inside the extract job, and the prompt version in `model_id`.
  - The pass-through extractor dropped.
  - The Client SDK only, with an API key, OAuth token or `ant` profile. A subscription token isn't used (D-036 to D-049).
- Built cleaning and masking, Haiku extraction, the local bge-small embedder, `no_request`, scalar-only logs and the PM no-request view. There are 55 tests.
- Dogfood ran on the real models, with 2 fixes:
  - Re-extracting a matched message no longer orphans its suggestions (D-050).
  - The no-request list has a plain empty state.
- Cost: about 950 input and 35–180 output tokens per message on Haiku.
