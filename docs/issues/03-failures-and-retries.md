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

## Outcome
_Filled in by /finish-issue._
