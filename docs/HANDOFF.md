# Handoff

Read this first every session, and update it at the end. `/finish-issue` does the update. Keep it current: delete lines that have gone stale rather than piling more on top.

## Next up

**Issue 01: Walking skeleton** (`docs/issues/01-walking-skeleton.md`). Start it with `/next-issue`.

## Issue status

The status table lives only here. Values are `todo`, `in-progress`, `in-review` (waiting for signoff) and `done`.

| # | Issue | Status | Branch |
|---|---|---|---|
| 01 | Walking skeleton | in-progress | `issue/01-walking-skeleton` |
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

No code exists yet. Issue 01 creates the project and these scripts, and `package.json` is authoritative once it exists.

| Command | What it does |
|---|---|
| `docker compose up` | Full stack (db, web on :3000, worker) against `inbox` |
| `docker compose up db` + `pnpm dev` + `pnpm worker` | Dev loop with hot reload |
| `pnpm dogfood` | Web on :3001 and the worker, against `inbox_dogfood` |
| `pnpm db:reset <inbox\|dogfood\|test\|eval>` | Drop, recreate and migrate one database |
| `pnpm check` | Typecheck, lint and test |
| `pnpm eval` / `pnpm seed` | Issue 06 |

Environment variables: `DATABASE_URL`, `ANTHROPIC_API_KEY`, `FAULT_INJECT` (issue 03). `.env.example` is created by issue 01.

## Gotchas

- `inbox` holds the seeded demo data. Tests use `inbox_test`, dogfooding uses `inbox_dogfood`, and the eval uses `inbox_eval`.
- The first embedding call downloads the `bge-small` model (about 130 MB) into the model cache volume.

## Last session

**2026-11-16, planning and workflow setup.**
- Grilled `notes.md` and agreed the PRD (`docs/prd.md`).
- Started `docs/decisions.md` (D-001 to D-024).
- Wrote issues 01–11.
- Set up the `/next-issue`, `/dogfood` and `/finish-issue` skills and `CLAUDE.md`.
- Rewrote the README.
