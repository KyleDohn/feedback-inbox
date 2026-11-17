# Handoff

Read this first every session, and update it at the end. `/finish-issue` does the update. Keep it current: delete lines that have gone stale rather than piling more on top.

## Next up

**Issue 01 is waiting for signoff.** After it merges, start **issue 02: Real extraction and embeddings** (`docs/issues/02-real-extraction.md`) with `/next-issue`.

## Issue status

The status table lives only here. Values are `todo`, `in-progress`, `in-review` (waiting for signoff) and `done`.

| # | Issue | Status | Branch |
|---|---|---|---|
| 01 | Walking skeleton | in-review | `issue/01-walking-skeleton` |
| 02 | Real extraction and embeddings | todo | |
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

Environment variables (see `.env.example`): `DATABASE_URL`, `ANTHROPIC_API_KEY` (issue 02), `FAULT_INJECT` (issue 03). Next.js reads `.env`, but `pnpm worker` and the `db:*` scripts don't yet (issue 09), so export `DATABASE_URL` for them.

## Gotchas

- `inbox` holds the seeded demo data. Tests use `inbox_test`, dogfooding uses `inbox_dogfood`, and the eval uses `inbox_eval`.
- The first embedding call downloads the `bge-small` model (about 130 MB) into the model cache volume.
- **Postgres is on host port 5433**, not 5432. A local Homebrew Postgres on 5432 answers instead and fails with `role "inbox" does not exist`. `.env.example` still says 5432 (an issue 01 follow-up).
- Don't run smoke tests against `inbox`. Use `inbox_dogfood` (`pnpm dogfood`) and leave `inbox` for the seed.
- pg-boss ignores `singletonKey` on `standard` queues. Stage queues must be created with `policy: "exclusive"` (`ensureQueues`, D-027).
- The project is pinned to ESLint 9 and TypeScript 6.0 (D-033). Don't bump them until `eslint-config-next` and `typescript-eslint` support the newer versions.
- `next build` and `next dev` rewrite `tsconfig.json` (formatting and type include paths). That's expected, so commit it.

## Last session

**2026-11-17, issue 01: walking skeleton** (branch `issue/01-walking-skeleton`, waiting for signoff).
- Grilled the open questions: an acting-as email in `x-person-email`, `fromDrizzle` for the ingest transaction, `exclusive` queues, and two pass-through stages (D-025 to D-031).
- Built the scaffold, compose, schema, atomic and idempotent form ingest, the worker, role-scoped read APIs and bare PM and Customer pages. There are 24 tests.
- Dogfood: 11 items, with 3 UI fixes (friendly validation errors, the Customer page gated by role, the form resetting per identity) and `FAULT_INJECT` deferred to 03.
- Smaller calls: host port 5433, pinned ESLint and TypeScript, no `AGENTS.md` from `next dev` (D-032 to D-035).
