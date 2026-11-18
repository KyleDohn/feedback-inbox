# 03: Failures, retries and Needs attention

**Depends on:** 02. **PRD:** Failures, Message lifecycle, Idempotency.

## Goal
No message is ever stranded. Transient errors retry with backoff, permanent ones fail visibly, and the PM can see and retry failures.

## Scope
- Error classification into retryable (429, 5xx, network, timeout) and non-retryable (400, refusal, schema-invalid output twice). Each maps to a stable `error_code`.
- pg-boss retry configuration (3 attempts, exponential backoff). `attempts` is recorded on the message.
- A sweep on worker startup that re-enqueues messages stuck in a non-terminal state for longer than a threshold. Never re-enqueue `done`, `no_request` or `failed` messages. `runExtract` already skips a message past extraction (D-050), but a stuck `matching` message needs a `match` job, not `extract`. Queues are `exclusive` (D-027), so a re-enqueue while a job is still live is a no-op.
- `FAULT_INJECT=<stage>[:<error kind>]` to simulate failures.
- The Needs attention strip in the PM view, with a plain-language message per `error_code` and a Retry button (`POST /api/messages/:id/retry`, idempotent).
- Loading and error states for the PM and Customer views' API calls.

### From issue 02
- `ExtractionError` codes already exist: `model_refusal`, `truncated`, `schema_invalid` (D-041). Map them, plus the SDK's error classes (`AuthenticationError` → `auth`, `RateLimitError`, 5xx, connection), to `error_code` and to retryable or non-retryable.
- Today a failing extract job leaves the message at `extracting` after pg-boss's default attempts (seen in dogfood with an invalid key).
- `scripts/dogfood.ts` stops both children when either exits, so a "worker stopped" check needs web and worker run separately. Consider a `--no-worker` flag.

## Acceptance criteria
- With a fault injected as retryable, the message retries and then reaches `failed` with the right code. After the fault is cleared, Retry takes it to `done`.
- A non-retryable fault fails on the first attempt.
- Killing the worker mid-extraction and restarting it completes the message without duplicating anything.
- Retrying twice quickly enqueues one job.

## Open questions for grilling
- The stuck-message threshold.
- Whether the Customer view shows "failed" or a softer "delayed" to the customer.

## Plan

Agreed in grilling on 2026-11-17. Keep it demo-sized: one handler-side classification path, with a small dead-letter backup.

### Approach
- **Retry policy:** 3 attempts in total (`retryLimit: 2`), exponential backoff from 5s (5s, then 10s), capped at 60s. The test worker uses a 1s delay. *Why: matches the issue, and the PRD wording changes to "3 attempts".*
- **Who fails a message:** the stage handler classifies the error. A non-retryable error, or a retryable one on the last attempt, sets the message to `failed` with `error_code`, and the job completes normally. Otherwise the handler records `error_code` and rethrows, so pg-boss retries. *Why: the status column stays the source of truth.*
- **Backup:** both stage queues send to a `dead_letter` queue. Its handler sets a still in-flight message to `failed` with `stalled`. It only fires when the last attempt never reached the handler, for example when the worker died. *Why: no message is stranded, even if the worker dies on the last attempt.*
- **Dead worker:** `heartbeatSeconds: 10` on the stage queues, applied to existing queues through `updateQueue` in `ensureQueues`. *Why: a killed worker's job retries in about 10–20s instead of after the 15-minute default expiry.*
- **Error codes** (`src/pipeline/errors.ts`):

  | code | source | retryable |
  |---|---|---|
  | `rate_limited` | 429 | yes |
  | `model_unavailable` | 5xx, 529 | yes |
  | `network` | connection error | yes |
  | `timeout` | SDK timeout | yes |
  | `auth` | 401, 403 | no |
  | `bad_request` | other 4xx | no |
  | `model_refusal` | `ExtractionError` | no |
  | `truncated` | `ExtractionError` | no |
  | `schema_invalid` | `ExtractionError`, after the extractor's own second call | no |
  | `stalled` | dead-letter queue | no |
  | `internal` | anything else | yes |

  The Claude client uses `maxRetries: 0` and a 60s timeout. *Why: pg-boss is the only retry layer, so each attempt is one model call.*
- **Startup sweep:** re-enqueues `received` and `extracting` messages to `extract`, and `matching` messages to `match`, once their `updated_at` is more than 2 minutes old. It never touches `done`, `no_request` or `failed`. *Why: `exclusive` queues make a re-enqueue of a live job a no-op, so the threshold only keeps the log quiet.*
- **Retry** (`POST /api/messages/:id/retry`, PM only): in one transaction, sets a `failed` message to `matching` if it has requests, otherwise to `received`. It clears `error_code` and enqueues the matching stage. A message that isn't `failed` answers 200 with its status unchanged. `runExtract` no longer accepts a `failed` message that has requests. *Why: the failed stage is inferred from the data, with no schema change, and this closes the D-050 gap.*
- **`attempts`:** incremented on every stage run, extract and match alike. It's cumulative and never reset.
- **Customer view:** `/api/my/messages` maps `failed` to `delayed` and never returns `error_code`. *Why: a softer, more professional message for the customer.*
- **`FAULT_INJECT=<extract|embed|match>[:<code>]`:** the code defaults to `model_unavailable`. `main.ts` wraps the matching dependency, so the fault goes through real classification. Restarting the worker without it clears it. `pnpm dogfood --no-worker` runs web only.
- **Needs attention:** a PM-only `GET /api/messages/failed` returns the date, sender, org, channel, subject or the start of the cleaned body, attempts, `error_code` and a plain-language explanation. The strip sits above the suggestions table and is hidden when nothing has failed. Retry shows "Retrying…" and is disabled while the request is in flight. *Note: in production this would go to the dev team, not the PM.*

### Files
- `src/pipeline/errors.ts` (new): classification and plain-language text.
- `src/pipeline/fault-inject.ts` (new): parses `FAULT_INJECT` and wraps the dependency.
- `src/pipeline/stages.ts`: guard and `attempts`, plus `retryMessage` and `sweepStuck` (or `src/pipeline/recovery.ts`).
- `src/worker/worker.ts`, `src/worker/main.ts`, `src/queue/boss.ts`: queue options, dead-letter queue, failure handling, sweep at startup.
- `src/pipeline/claude-client.ts`, `src/pipeline/haiku-extractor.ts`: `maxRetries`, timeout, second call on `schema_invalid`.
- `src/queries/messages.ts`, `src/app/api/messages/failed/route.ts`, `src/app/api/messages/[id]/retry/route.ts`, `src/app/api/my/messages/route.ts`.
- `src/app/pm/page.tsx`: Needs attention strip.
- `scripts/dogfood.ts`: `--no-worker`.

## Dogfood

Web runs via `pnpm dogfood --no-worker`. The worker runs separately against `inbox_dogfood` so it can be killed and restarted, or given a fault.

- [x] **Happy:** with no fault, a customer submission reaches `done`, and the Needs attention strip stays hidden.
- [x] **Failure (retryable):** `FAULT_INJECT=extract` (`model_unavailable`). A submission takes 3 attempts, then the strip shows it with the "down or overloaded" text, 3 attempts and `model_unavailable`. The customer sees `delayed`.
- [x] **Happy (retry):** restart the worker without the fault and click Retry. The button shows "Retrying…", the row leaves the strip, and the message reaches `done`.
- [x] **Failure (non-retryable):** `FAULT_INJECT=extract:auth` fails after 1 attempt with the credentials text.
- [x] **Failure (match stage):** `FAULT_INJECT=match`. The message fails in matching. With the fault cleared, Retry goes back to matching, keeps the requests and reaches `done` without a second extraction.
- [x] **Failure (embed):** `FAULT_INJECT=embed:internal` retries 3 times, then fails as `internal`.
- [x] **Bad input:** `FAULT_INJECT=bogus` stops the worker at startup with a clear message.
- [x] **Bad input (double click):** two quick Retry clicks enqueue one job, with one row update and no error.
- [x] **Bad input (wrong role):** the strip and its API refuse Sales and Customer (403). Retry as Customer answers 403.
- [x] **Failure (kill):** `kill -9` the worker during extraction (with a slow fault-free run), then restart it. The message completes with one set of requests and one suggestion.
- [x] **Failure (web API down):** the strip's load error shows on `/pm` without breaking the suggestions table.

### Results (2026-11-17, real Haiku, GIF `issue-03-failures-and-retries.gif`)

| Item | Result |
|---|---|
| Happy | **pass**: `done` within a few seconds, and the strip stays hidden. |
| Retryable | **pass**: 3 attempts, then `failed`/`model_unavailable`. The strip shows the explanation, 3 attempts and the code. The customer API returns `delayed` with no code. |
| Retry | **pass**: "Retrying…" appears, the row leaves the strip, and the message reaches `done` with one suggestion. |
| Non-retryable | **pass**: `failed`/`auth` after 1 attempt. |
| Match stage | **pass** after a fix: it failed in matching with 1 extract and 3 match attempts. Retry went back to `matching` with the same request id, no second extraction, and reached `done`. Fix `5d988b0`: a run where the fault cleared mid-retry ended `done` with a stale `error_code`, so success now clears it. |
| Embed | **pass**: 3 attempts, then `failed`/`internal`. |
| Bogus fault | **pass**: the worker exits 1 with the allowed values. |
| Double click | **pass**: the button disables on the first click, so one request is sent. Two concurrent API Retries gave one `retried: true` and one no-op. |
| Wrong role | **pass**: Sales list, Customer Retry and no-role Retry all answer 403. |
| Kill | **fixed** (`22574ae`): `kill -9` during extraction, then a restart, completes with one set of requests and no duplicate suggestions. Recovery took about 74s at first, because pg-boss checks heartbeats on its 60s supervise loop. With 10s supervise and monitor intervals it takes about 23s, including the backoff. |
| API down | **fixed** (`3d8232b`): with stale data on screen, the strip hid the refresh error. It now shows "Couldn't refresh this list…" above the rows, and the suggestions table is unaffected. |

## Outcome

**Shipped:**
- Error classification into 11 stable codes (`src/pipeline/errors.ts`).
- pg-boss retries: 3 attempts, 5s exponential backoff, a 10s heartbeat with 10s checks, and a `dead_letter` queue that ends a message as `stalled`.
- Failures are recorded on the message by the stage handler.
- A startup sweep for stuck messages.
- PM Retry (`POST /api/messages/:id/retry`), which works out the stage from whether requests exist.
- `GET /api/messages/failed` and the Needs attention strip.
- `delayed` for customers.
- `FAULT_INJECT` and `pnpm dogfood --no-worker`.
- The extractor asks once more on a schema-invalid answer.
- The Claude client has `maxRetries: 0` and a 60s timeout.
- `attempts` counts match runs too.
- `pnpm check` passes with 130 tests. Dogfood: 11 of 11 items, 3 of them fixed during dogfood.

**Deviations from the plan:**
- The dead-letter queue is named `dead_letter`, not `failed`.
- The worker also sets pg-boss's supervise and monitor intervals to 10s (D-058). The heartbeat alone gave about 74s recovery.
- A succeeding stage clears `error_code` (D-063).
- The strip shows a refresh error above stale rows.

**Follow-ups:**
- Customer status labels and the strip's styling are filed in issue 07.
- Duplicate buckets from the pass-through matcher are already covered by issue 05.
- The worker not reading `.env` is already covered by issue 09.
- Not filed: in production, route Needs attention to the dev team or alerting rather than the PM (D-062).
