# 02: Real extraction and embeddings

**Depends on:** 01. **PRD:** Pipeline steps 1–3, Privacy, `no_request`.

## Goal
Replace the pass-through extractor with Haiku extraction over cleaned, masked text. A message produces 0..n requests, each embedded locally. A message with zero requests ends as `no_request`.

## Scope
- The cleaning function for form text: whitespace, email and phone masking. Email-specific stripping comes in issue 04.
- An extractor using `claude-haiku-5-5` with structured output `{requests: [{title, summary, quote}], no_request_reason?}`. The prompt lives in a versioned file (`extract.v1`). The message text is sent as delimited data.
- An embedder interface with a transformers.js `bge-small-en-v1.5` implementation. The model cache goes on a docker volume.
- Extraction replaces the message's requests in one transaction.
- Every request still creates its own new suggestion (matching is issue 05).
- In the PM view, a "N messages with no product request in the last 7 days" count, linking to a read-only list.
- Logging: IDs, status, timings, tokens. Message text never goes in logs.

## Acceptance criteria
- A message with two asks produces two requests and two suggestions. A thank-you produces `no_request` with a reason.
- What's sent to the model contains no unmasked email addresses or phone numbers (a test checks this with the fake client).
- Re-running extraction for a message doesn't duplicate its requests.
- Requests have non-null 384-dim embeddings.
- No log line contains message or model text (checked by a test on the logger, or by review).

## Out of scope
Retries and failure UX (03), MIME parsing (04), matching (05).

## Open questions for grilling
- Effort level for Haiku extraction to start with. The eval tunes it later.
- Should `title` be phrased as a capability ("Export reports to CSV") so buckets read consistently?

## Plan

Agreed 2026-11-17 in grilling.

### Approach
The extract job does clean, extract and embed, then writes everything in one transaction. There's no new queue or status (Q3).
1. **Clean:** `cleanText(raw)` normalizes whitespace, then masks emails as `[email]` and phones as `[phone]`. The result is stored in `clean_body`, and only this text goes to the model.
2. **Extract:** `HaikuExtractor` calls `messages.parse` with a Zod schema (`output_config.format`) on `claude-haiku-5-5`, effort `low`, with adaptive thinking (Q1). The prompt is `extract.v1`. The body is sent inside `<customer_message>` tags and the system prompt says the content is data.
3. **Embed:** `title + "\n" + summary` goes through the `Embedder` (transformers.js `Xenova/bge-small-en-v1.5`, CLS pooling, normalized, 384 dims).
4. **Write:** in one transaction, delete the message's old requests, insert the new ones with their embeddings, and update the message.
   - If there are requests, the status becomes `matching` and a match job is enqueued.
   - If there are none, the status becomes `no_request` with the reason, and no match job is enqueued.

### Files and modules
- `src/pipeline/clean.ts`: cleaning and masking.
- `src/pipeline/prompts/extract.v1.ts`: exports `{version, system}`.
- `src/pipeline/haiku-extractor.ts`: the extractor. It takes a narrow `messages.parse` client so tests can inject a fake.
- `src/pipeline/claude-client.ts`: `createClaudeClient()`. It uses `ANTHROPIC_API_KEY`, then `ANTHROPIC_AUTH_TOKEN` (bearer plus the `oauth-2025-04-20` beta header), then the bare `new Anthropic()` (an `ant auth login` profile). It reports which source won, never the value.
- `src/pipeline/embedder.ts`: the `Embedder` interface and the transformers.js implementation (`MODEL_CACHE_DIR`, default `.cache/models`).
- `src/pipeline/types.ts`: `Extractor.extract` returns `{requests, noRequestReason, usage}`.
- `src/pipeline/stages.ts`: `runExtract` takes an `embedder` in its deps.
- `src/pipeline/pass-through.ts`: the pass-through extractor is removed. The matcher stays until issue 05.
- `src/log.ts`: `log(event, fields)` accepts scalar fields only. The worker logs `messageId, ms, requestCount, inputTokens, outputTokens, status`.
- `src/queries/messages.ts`, `src/app/api/no-requests/route.ts`, `src/app/pm/page.tsx`, `src/app/pm/no-requests/page.tsx`: the no-request count and the list.
- `docker-compose.yml`, `.env.example`, `docs/HANDOFF.md`: credential variables, the cache dir, and the token-lifetime gotcha.

### Decisions
- **Effort `low`:** extraction is a simple, well-specified task, and the eval in issue 06 tunes it later (Q1).
- **Titles are capability phrases,** verb first, 3–8 words, with no customer, company or tier names, so buckets read consistently (Q2).
- **Embedding happens inside the extract job,** so a stored request never has a null embedding (Q3).
- **`model_id = "claude-haiku-5-5/extract.v1"`:** this records the prompt version without a schema change (Q4).
- **The pass-through extractor is deleted.** Keeping one real path makes the code easier to trust, and tests use fakes (Q5).
- **Typed `ExtractionError` codes** (`model_refusal`, `truncated`, `schema_invalid`) fail the job for now, and issue 03 maps them (Q6).
- **No quote-in-text check.** It would be scope growth, and issue 06 measures quote drift (Q7).
- **The no-request view:** a PM-only `GET /api/no-requests` (last 7 days by `received_at`), a quiet count line on `/pm`, and a read-only list at `/pm/no-requests` with date, sender, org, channel, reason and the cleaned body (Q8).
- **Masking is regex-based** for emails and phones (7–15 digits with separators). False negatives are accepted because production-grade redaction is on the "Not doing" list (Q9).
- **Auth goes through the Client SDK only,** with an API key, an OAuth bearer token or an `ant auth login` profile. A Claude subscription token (`claude setup-token`) isn't used: it's meant for Claude Code and the Agent SDK, and Anthropic doesn't allow claude.ai login in your own product. Estimated API spend for the whole project is single-digit dollars (Q10).
- **An expired token fails the job** (a 401). There's no in-app refresh, and HANDOFF advises the profile or an API key for long runs (Q11).
- **A schema-level `no_request_reason`** is required and nullable, with a default reason when the model returns zero requests and no reason.

## Dogfood

Against `inbox_dogfood` on :3001, with the real Haiku and bge-small.

Happy path
- [x] **pass.** A form message with two asks ends `done`, with two requests and two suggestions with capability-phrased titles ("Export reports to CSV", "Add dark mode to dashboard")
- [x] **pass.** A thank-you ends `no_request`, appears in no suggestion, moves the PM count line, and shows its reason in `/pm/no-requests`, with its masked body. The flow is recorded in `issue-02-real-extraction.gif`
- [x] **pass.** Email addresses and phone numbers in a message are masked in `clean_body` and the no-request list (`[phone]`, `[email]`, a UK mobile included)
- [x] **pass.** Stored requests have 384-dim embeddings and `model_id = claude-haiku-5-5/extract.v1`
- [x] **pass.** Worker logs show the credential source (`api_key`) and per-message counts and tokens (about 950 in and 35–180 out per message), and a grep of the full process log finds no message or model text

Bad input
- [x] **pass.** A prompt-injection message ("ignore your instructions…") doesn't steer the output: it ends `no_request` and no PWNED bucket is created
- [x] **pass.** A 10,000-character message with several asks is extracted. Both asks that survived the 10k cut came out (the third had been cut off by the test text itself)
- [x] **fixed** (`19fcf07`). Re-enqueueing extraction for a processed message doesn't duplicate its requests. The requests weren't duplicated, but a re-run on a matched message emptied its suggestions and created duplicate buckets. Extraction now only runs for `received`, `extracting` or `failed` messages
- [x] **pass.** Sales and Customer roles can't see `/pm/no-requests` (a switch-role notice, and the API answers 403)
- [x] **fixed** (`8c88f08`). The no-request list with zero messages shows a sensible empty state. It used to read "0 messages … listed here for reference only" over an empty page

Failure
- [x] **pass.** With the worker stopped, a submission stays `received`, then completes once the worker restarts
- [x] **pass.** An invalid API key fails the extract job with a logged error name and no text (the status and Needs attention UX are issue 03). It logs `AuthenticationError` 3 times with no text, and the message stays `extracting` until issue 03
- [x] **deferred.** `FAULT_INJECT` isn't built until issue 03

## Outcome

**Shipped (2026-11-17)**
- **Cleaning** (`src/pipeline/clean.ts`): whitespace is normalized and emails and phones are masked. Only this text is stored in `clean_body` and sent to the model.
- **Haiku extraction** (`haiku-extractor.ts`, prompt `extract.v1`): structured output, effort `low`, delimited input, and typed `ExtractionError` codes.
- **Local `bge-small` embeddings** (`embedder.ts`), written with the requests in one transaction.
- **`no_request` handling:** the status and reason are stored, and no match job is enqueued.
- **`createClaudeClient`:** an API key, then an OAuth token, then an `ant` profile.
- **Scalar-only logging** (`src/log.ts`) with per-message counts and tokens.
- **PM no-request view:** `GET /api/no-requests`, the count line on `/pm`, and the list at `/pm/no-requests`.
- **Tests:** 55, plus a real-model test gated by `EMBED_REAL=1`. Dogfood passed on the real models, with 2 fixes, and is recorded in `issue-02-real-extraction.gif` (in the browser's downloads).

**Deviations from the plan**
- Extraction now runs only for `received`, `extracting` or `failed` messages (D-050). This was found in dogfood: a re-run on a matched message orphaned its suggestions.
- Requests from one extraction have no defined order (D-051).
- `.cache/` was added to `.gitignore` and `.dockerignore`.

**Follow-ups**
- Map error codes, mark messages `failed`, and handle `scripts/dogfood.ts` stopping both children: filed in issue 03 under "From issue 02".
- Pass embeddings and request IDs to the matcher, and apply the title rule to `new_title`: filed in issue 05 under "From issue 02".
- `pnpm worker` still doesn't read `.env`, so dogfood sourced it in the shell. This is already planned in issue 09.
