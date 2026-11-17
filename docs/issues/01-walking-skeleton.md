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

## Plan

Agreed 2026-11-17.

### Approach
- **Ingest.** `POST /api/inbound/form` validates the body with zod: name 1–200 characters, a valid email, company ≤200 characters, body 1–10,000 characters after trimming, and `idempotency_key` a UUID. Then, in one Drizzle transaction, it:
  1. Upserts the org by email domain. Free-mail domains give no org, and `company` overrides the org name.
  2. Upserts the person by email, updating the name to the latest one.
  3. Inserts the message with `ON CONFLICT (source, external_id) DO NOTHING`.
  4. If the message is new, enqueues `extract`.

  Responses: `201 {message_id, status}` for a new message, `200` with the original id for a repeated key (the original isn't overwritten), and `400 {error: "validation", fields}` for bad input.
- **Queues.** `extract` and `match` are pg-boss queues with `exclusive` policy and `singletonKey = <stage>:<message_id>`.
- **Worker** (`src/worker`):
  - `extract` sets `extracting`, runs the Extractor, replaces the message's requests in one transaction, sets `matching` and enqueues `match`.
  - `match` runs at concurrency 1, skips requests that already have a `suggestion_id`, runs the Matcher and sets `done`.
  - Extractor and Matcher are interfaces. This issue ships pass-through versions: the body becomes one request with title = the first ~80 characters, and every request gets a new suggestion with `created_by = model`.
- **Schema.** The full PRD data model minus `votes`, as Drizzle migrations on the `pg` driver. `embedding vector(384)` is nullable.
- **Access.**
  - The role switcher keeps the role in localStorage (default `pm`).
  - A fetch wrapper sends `x-role`, plus `x-person-email` for the Customer role.
  - An API guard enforces the role per route: `GET /api/suggestions` is PM only, `GET /api/my/messages` is Customer only and scoped to that email, and ingest is open. A wrong or missing role gets 403.
- **UI** (unstyled):
  - PM page: suggestions with their mention counts, sorted by mentions and then newest.
  - Customer page: an acting-as email field, the form with its email field locked to the acting-as email, and the submissions list polling every 2s.
  - Sales: a placeholder until issue 10.
- **Infra.** Compose runs four services: `db` (`pgvector/pgvector`, with an init script that creates the four DBs and `vector`), a one-shot `migrate` against `inbox`, `web` (production build) and `worker`. `.env.example` is added.
- **Scripts.** `dev`, `worker`, `dogfood`, `db:migrate`, `db:reset <db>`, `test` and `check`. Tests run a global setup that migrates `inbox_test` and truncate the tables between tests.

### Files and modules
- `src/db/` (schema, client, migrations)
- `src/ingest/` (form ingest, org and person upsert)
- `src/pipeline/` (stages, `Extractor` and `Matcher` interfaces, pass-through implementations)
- `src/queue/` (pg-boss setup and queue names)
- `src/worker/` (entry point)
- `src/app/api/...` (routes and the role guard)
- `src/app/(pm|customer)/` (pages)
- `docker-compose.yml`, `docker/initdb/`, `Dockerfile`, `scripts/`

### Decisions
- Customer identity is an acting-as email sent as `x-person-email`. It needs no people list, and a token claim replaces it in production.
- The job is enqueued through `boss.send(..., { db: fromDrizzle(tx, sql) })`. The message and its job then commit or roll back together (D-014).
- Queues use `exclusive` policy, because pg-boss ignores `singletonKey` on `standard` queues.
- There are two queues and two interfaces now, so issues 02 and 05 only swap implementations.
- The form email is locked to the acting-as email. A submission can't then vanish from the sender's own list.
- A short hard-coded free-mail list means personal addresses don't collapse into one org and distort the orgs count.
- Masking (02), the stuck sweep and retries (03), email (04) and real matching (05) are out of scope.

## Dogfood

**Happy path**
- [x] D1 With the role switcher on Customer, set the acting-as email and submit the form. The submission appears and changes to `done` within a few seconds, without reloading. **pass**. Recorded in `issue-01-walking-skeleton.gif`.
- [x] D2 Switching to PM shows the new suggestion with 1 mention. **pass**
- [x] D3 Switching roles navigates to that role's page, and the choice survives a reload. **pass**
- [x] D4 The form's email field is read-only and always shows the acting-as email. **pass**

**Bad input**
- [x] D5 A body of only spaces gets a field error, and no message is stored. **fixed** (81e2732). The error showed zod's raw message, and now reads "Please write your feedback."
- [x] D6 A body over 10,000 characters is blocked. **pass**. The textarea caps input at 10,000 characters, and the API rejects 10,001 with a friendly message.
- [x] D7 A double click on Send stores one message. **pass**
- [x] D8 The wrong role: opening `/pm` as Customer, or `/customer` as PM, shows the "switch role" message, and the API answers 403. **fixed** (81e2732). The API returned 403, but the Customer form still showed for the PM role. The page now shows only the switch-role notice.
- [x] D9 Changing the acting-as email shows only that person's submissions. **fixed** (81e2732). The list was scoped correctly, but the name and the "thanks" notice carried over to the new identity. The form now resets.

**Failure**
- [x] D10 With the worker stopped, a submission stays `received`. Once the worker restarts, it reaches `done`. **pass**. The message stayed `received` and reached `done` once the worker started. The worker logs carried only IDs and timings.
- [x] D11 `FAULT_INJECT`: doesn't exist until issue 03. **deferred** to issue 03, which adds `FAULT_INJECT`.

## Outcome

**Shipped**
- The pnpm project (Next.js 16, TypeScript 6.0, Drizzle on `pg`, pg-boss 12, Vitest, ESLint 9), plus Docker Compose (`db`, `migrate`, `web`, `worker`) and an init script for the four databases.
- The full schema minus `votes`, as one Drizzle migration with a nullable `vector(384)`.
- `POST /api/inbound/form`. Ingest is atomic (message and job in one transaction) and idempotent (the same key gives the same message).
- A worker with `extract` and `match` queues (`exclusive` policy, match at concurrency 1), with pass-through `Extractor` and `Matcher`.
- `GET /api/suggestions` (PM only) and `GET /api/my/messages` (Customer only, scoped by `x-person-email`).
- Bare PM and Customer pages, the role switcher, 2s polling, and a Sales placeholder.
- Scripts: `dev`, `worker`, `dogfood`, `db:migrate`, `db:reset`, `db:generate`, `test`, `check`.
- 24 tests over seams S1–S5. Dogfood: 11 items, 3 fixed, 1 deferred.

**Deviations from the plan**
- The compose db is on host port 5433, not 5432 (D-032).
- ESLint and TypeScript are pinned (D-033).
- The form's error messages are plain language, and the Customer page is gated by role in the UI as well as the API. Both came from dogfooding (D-029, D-031).

**Follow-ups**
- `.env.example` still says `localhost:5432` and should say `5433`. It couldn't be edited this session because the repo's permission settings block `.env*` files.
- `pnpm worker` and the scripts don't load `.env`, so `DATABASE_URL` has to be exported. Filed in issue 09.
- If `runExtract` is re-run on a message that's already `done`, it resets the message to `extracting`. Issue 03's sweep has to re-enqueue only non-terminal messages (filed in issue 03).
- A message with zero requests going to `no_request` is already in issue 02's scope.
