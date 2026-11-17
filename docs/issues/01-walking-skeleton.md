# 01: Walking skeleton

**Depends on:** nothing. **PRD:** Ingest, Message lifecycle, Data model, Stack.

## Goal
One form submission goes all the way through to the UI: form → `messages` row → worker job → a **pass-through extractor** (the whole message becomes one request) → a new suggestion → it appears in the PM list, and the Customer view shows its status changing. No LLM yet.

## Scope
- The pnpm project: Next.js (App Router), TypeScript, Drizzle, Vitest, ESLint.
- Docker Compose with `db` (`pgvector/pgvector`), `web` and `worker`, plus an init script that creates `inbox`, `inbox_dogfood`, `inbox_test` and `inbox_eval`, each with the `vector` extension.
- The full schema from the PRD (minus `votes`) as Drizzle migrations, including the `vector(384)` column. It stays null until issue 02.
- `POST /api/inbound/form`: validates, upserts the person and org, and inserts the message and its pg-boss job in one transaction. Keyed on idempotency.
- Worker entry point (`src/worker`) that runs the stage jobs through the status state machine. The extractor sits behind an interface, with a pass-through implementation for now.
- A bare PM page that lists suggestions with their mention count. A bare Customer page with the form and the person's submissions, polling every 2s.
- The role switcher setting `x-role`, with the API scoping the Customer endpoints to that person's own submissions.
- Scripts: `dev`, `worker`, `dogfood` (web on :3001 plus the worker, against `inbox_dogfood`), `db:migrate`, `db:reset <db>`, `test`, `check` (typecheck, lint and test).

## Acceptance criteria
- `docker compose up` gives a working app at http://localhost:3000.
- Submitting the form creates one message. Within a few seconds the PM list shows a new suggestion and the Customer view shows `done`.
- Submitting the same idempotency key twice creates one message.
- The message row and its job are inserted in one transaction. A test proves that a failure partway through leaves neither behind.
- `pnpm check` passes. Tests run against `inbox_test`.
- `/dogfood` works against `inbox_dogfood` on :3001.

## Out of scope
Real extraction, embeddings, matching, email, styling.

## Open questions for grilling
- How the customer's identity is established in the Customer view (a pick-a-person dropdown, or the email typed on the form?).
- How pg-boss shares the ingest transaction. Verify pg-boss's API for passing an existing connection before deciding.

## Outcome
_Filled in by /finish-issue._
