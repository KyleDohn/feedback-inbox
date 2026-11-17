# 09: Demo readiness

**Depends on:** 06, 08. **PRD:** Demo flow.

## Goal
A rehearsed, reliable live demo.

## Scope
- `docs/demo.md`: the step-by-step script from the PRD, with the exact messages and `.eml` templates to send, what to click, and what should appear. Plus a recovery plan if the API is slow or down (fault injection is part of the script, not an accident).
- A full rehearsal on a freshly seeded `inbox` via `docker compose up`. Everything it turns up gets fixed.
- A README check: a fresh clone gets to the demo with the documented commands.

## Acceptance criteria
- A clean run-through of `docs/demo.md` from `docker compose down -v`, then up, then seed.
- Each demo step's expected result is observed.

## Outcome
_Filled in by /finish-issue._
