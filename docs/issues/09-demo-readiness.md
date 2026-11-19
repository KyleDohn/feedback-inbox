# 09: Demo readiness

**Depends on:** 06, 08. **PRD:** Demo flow.

## Goal
A rehearsed, reliable live demo.

## Scope
- `docs/demo.md`: the step-by-step script from the PRD, with the exact messages and `.eml` templates to send, what to click, and what should appear. Plus a recovery plan if the API is slow or down (fault injection is part of the script, not an accident).
- A full rehearsal on a freshly seeded `inbox` via `docker compose up`. Everything it turns up gets fixed.
- A README check: a fresh clone gets to the demo with the documented commands.
- Load `.env` for the non-Next scripts (`pnpm worker`, `db:*`, `seed`, `eval`), for example with `tsx --env-file-if-exists=.env`, so the dev loop doesn't need `DATABASE_URL` exported by hand (issue 01 follow-up).

## Acceptance criteria
- A clean run-through of `docs/demo.md` from `docker compose down -v`, then up, then seed.
- Each demo step's expected result is observed.

## Follow-ups from earlier issues
- From 06: `match.v2` was tuned on the eval set (D-098), so its F1 of 1.0 is optimistic. Add a small holdout set (about 15 new synthetic messages, PM-reviewed) and run `pnpm eval` on it before quoting quality numbers in the demo.
- From 06: the Sonnet-vs-Haiku comparison is saturated (both scored 1.0, D-099). The holdout set is also where the two can be told apart.

- **From 08:** `pnpm seed` can only load into `inbox`. Dogfooding curation needs realistic buckets, so issue 08 loaded `seed/snapshot.json` into `inbox_dogfood` with a throwaway script. Add a target (`pnpm seed dogfood`) so `pnpm db:reset dogfood && pnpm seed dogfood` sets up a curation dogfood.
- **From 08:** demo step 5 (PM fixes) can use the seed's narrow titles. For example, rename "Send webhooks on shipment delivery", and merge "Export reports to spreadsheet format" with its near neighbours.

## Outcome
_Filled in by /finish-issue._
