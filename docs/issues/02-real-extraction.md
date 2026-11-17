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

## Outcome
_Filled in by /finish-issue._
