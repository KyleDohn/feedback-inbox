# Feedback Inbox: PRD

Status: agreed 2026-11-16. Origin: `notes.md` (planning session). Every change from that plan, and the reason for it, is in `docs/decisions.md`.

## Problem

Product requests reach the company scattered across customer email and a feedback form. The same ask arrives many times in different words, from different people at the same customer, mixed in with support questions, invoices and thank-yous. A PM can't read all of it, so the requests that come up most often are invisible, and some get lost entirely.

## Users

| Role | Needs | Sees |
|---|---|---|
| **PM** (primary) | What customers are asking for, how often, and from whom, so they can decide what goes on the roadmap | Everything: suggestions, their requests and source messages, failures |
| **Sales / support** (stretch) | What's already been requested and its status, so they can answer customers and add a customer's voice | Suggestion titles, rank, votes, status. Never message bodies or contacts |
| **Customer** (demo only) | A way to send feedback and see that it was received | The status of their own submissions |

## Goals

1. Every product request in incoming customer messages ends up in exactly one suggestion bucket, deduplicated across wording, people and channels.
2. No request is silently lost. Each message reaches a terminal state that you can see, and the pipeline's misses are measured.
3. The PM can correct the model quickly (move, merge, rename), and the corrections stick.
4. Quality is measured with a repeatable eval, not judged by eye.

## How it works

### Ingest

- **Email:** `POST /api/inbound/email` receives raw RFC822 (`.eml`) text, the way an email provider's inbound webhook would deliver it. It's intended for all customer email, not a dedicated feedback address. It deduplicates on the `Message-ID` header. The body is the raw `.eml` (`message/rfc822` or `text/plain`, at most 1 MB). It answers `201 {message_id, status}` for a new email, `200` with the original id for a repeated Message-ID, and `400 {error: "malformed_email", detail}` when there's no Message-ID, no valid From, or no body (D-065, D-067).
- **Form:** `POST /api/inbound/form` receives `{name, email, company?, body, idempotency_key}`. The client generates the key. It answers `201 {message_id, status}` for a new message, `200` with the original id for a repeated key, and `400 {error: "validation", fields}` for bad input. The limits are name 1–200, company ≤200 and body 1–10,000 characters (D-031).
- Both endpoints write a row to `messages`, plus its first job, in one transaction. People are upserted by email. Organizations come from the email domain (free-mail domains map to the person alone), and the form's company field overrides it.

### Pipeline (worker, pg-boss)

1. **Clean:** parse the MIME. Strip headers, quoted replies, signatures and attachments. Mask email addresses and phone numbers in the text. The result is stored as `clean_body`.
2. **Extract** (`claude-haiku-5-5`, structured output): returns 0..n feature/improvement requests, each `{title, summary, quote}`, where `title` is a short capability phrase and `quote` is the customer's own words. Each request records the model and prompt version in `model_id` (D-039). Zero requests gives the message status `no_request` with a one-line reason.
3. **Embed** (local, transformers.js `bge-small-en-v1.5`, 384 dims): embeds each request's `title + summary` into pgvector.
4. **Match** (`claude-haiku-5-5` with the `match.v2` prompt, effort `medium`, structured output). Haiku tied Sonnet in the issue 06 eval at about 1/19 of the cost (D-099):
   - Find the nearest request embeddings, group the hits by bucket, and send the top 5 distinct buckets to the model, each with its title and 2–3 member summaries.
   - The model returns `{decision: existing|new, suggestion_id?, new_title?, reason}`.
   - Match jobs run one at a time, so two duplicates arriving together can't each create a bucket.

### Message lifecycle

`received → extracting → matching → done`, with branches to `no_request` and `failed`. The status column is the source of truth, and pg-boss is only the scheduler. When the worker starts, it re-enqueues messages that have been stuck in `received`, `extracting` or `matching` for more than 2 minutes.

### Failures

- **Retryable** (429, 5xx, network, timeout): 3 attempts in total, with exponential backoff (about 5s, then 10s). A job whose worker dies is retried after a 10s heartbeat lapses. If its last attempt dies too, a dead-letter queue fails the message as `stalled`.
- **Non-retryable** (400, model refusal, output that fails the schema twice): fails immediately.
- **What the PM sees:** a failed message gets an `error_code`. The PM view shows a **Needs attention** strip with a plain-language explanation for each code and a **Retry** button.
- **Retry** re-runs the stage the message failed in: matching if its requests were written, extraction otherwise.
- **Testing and demo:** `FAULT_INJECT=<extract|embed|match>[:<error code>]` simulates an outage.

### Idempotency

| Point | Key / rule |
|---|---|
| Email webhook | Unique `(source, external_id)`, where `external_id` is the `Message-ID` |
| Form | Unique `(source, external_id)`, where `external_id` is the client UUID |
| Job enqueue | pg-boss `singletonKey = <stage>:<message_id>` on `exclusive`-policy queues, which is the only way pg-boss enforces it (D-027) |
| Extraction write | Replaces that message's requests in one transaction. Runs only while the message is `received`, `extracting` or `failed`, so placed requests are never replaced (D-050) |
| Match | Skipped if `requests.suggestion_id` is already set |
| PM actions | Set-to-target operations ("move to B", "merge A into B", "this roadmap order"). Repeating one is a no-op. Create is keyed by a client-generated suggestion id |

## Data model

- `organizations(id, name, domain)`
- `people(id, email, name, org_id)`
- `messages(id, source: email|form, external_id, person_id, subject, raw_body, clean_body, status, no_request_reason, error_code, attempts, received_at, updated_at)`
- `requests(id, message_id, title, summary, quote, embedding vector(384), suggestion_id, assigned_by: model|pm, match_reason, model_id, created_at)`
- `suggestions(id, title, description, status: open|roadmap|passed, roadmap_position, created_by: model|pm, reviewed_at, created_at)`
- `votes(id, suggestion_id, person_id?, org_id?, cast_by_role: pm|sales, note?, created_at)`, from issue 11.
  - **Who a vote is for:** a person vote also stores that person's org (null for free-mail). An org vote has no person.
  - **Uniqueness:** one vote per person per suggestion, and one org vote per org per suggestion.
  - **Deletion:** the FKs restrict deletes, so curation moves votes before it deletes a suggestion.

Rank is computed by query, never stored. For each suggestion it counts:
- **people:** distinct senders, plus person voters.
- **orgs:** distinct organizations among senders and voters, where a free-mail customer counts as their own.
- **mentions:** distinct messages, so two requests from one message in a bucket count once. Votes never add to mentions.
- **votes:** shown alongside the other counts, so the PM can see where the demand came from.

A customer who both emailed and was voted for counts once. The default sort is people. Several people at one org each count, but one person repeating themselves counts once in the people number.

## PM view

- Suggestion list: title, people, orgs, mentions, +1s, status and a "New" badge (model-created and not yet reviewed). Sortable by each count and by newest. The PM can change a status straight from the list (D-133).
- Suggestion detail: its requests, each with the quote, sender, org, channel, date and the model's match reason. Sortable.
- Suggestion detail also lists its **+1s** ("+1 · Acme (via sales)", with the note), each removable, and a **+1 for a customer** button.
- Actions: **move** one or more requests to another suggestion or into a new one, **merge** A into B, **rename**, set status **open / roadmap / passed**, and **reorder** the roadmap.
  - **Creating:** a suggestion is created only by moving requests into it, so empty suggestions never exist (D-121).
  - **Move picker:** lists the nearest suggestions by embedding first, without scores, then a title search over all of them (D-119).
  - **Emptied suggestions:** when an action empties a suggestion, it's deleted automatically. Its votes move to that action's target, as they do in a merge. If the same customer voted on both, the two votes collapse into one.
  - **PM placements stick:** a request the PM has placed (`assigned_by = pm`) is never reassigned by the model.
  - **Review:** opening a suggestion marks it reviewed, which clears its "New" badge.
- **Roadmap** page (`/pm/roadmap`): roadmap suggestions in order, with up/down to reorder them.
- **Needs attention** strip for failed messages, with Retry.
- A quiet count of messages with no product request in the last 7 days, linking to a read-only list.
- A role switcher at the top (PM / Sales-support / Customer).

## Sales/support view

- `/sales`. **On the roadmap** lists the roadmap in the PM's order. **All requests** is every suggestion with its people, orgs, mentions, +1s and status, with a title search and a sort (people, orgs, mentions, newest). It polls like the PM list.
- Rows don't open: a suggestion's detail is customers' words and contacts.
- **+1 for a customer** (issue 11), for a customer who asked on a call or in a meeting. It's a button on each row, and the PM has the same one on the detail page.
  - **The drawer:** pick an organization from a search, or enter one person's exact email (with an optional name), plus an optional note. It lists who has already voted, as org name or "A customer".
  - **No contact list:** nobody else's contacts are ever listed.
  - **Undo:** the success toast offers Undo.
  - **Repeats:** a repeat for the same customer changes nothing.
- `GET /api/sales/suggestions` and `GET /api/sales/suggestions/:id/votes` return allowlists of fields only (D-148, D-149). The vote list is `{id, label, castByRole}`. Notes, names and emails are PM-only.

## Customer view (demo)

- An **Acting as** picker of sample seeded customers (or any email), a feedback form, and a **Send as email** panel that posts a realistic `.eml` (D-117).
- The list of their own submissions with live status (polling every 2s), in plain labels: Received, Being read, Read by the team, and Taking longer than usual for a failed (`delayed`) message. The customer never sees error codes, or whether their message had a product request (D-109).

## Access

The role switcher sends an `x-role` header, and the Customer role also sends `x-person-email` (its acting-as email, D-025). **The API enforces scope**, so a role only ever receives the data it's allowed. In production a bearer token's claims would replace the header at the same middleware.

## Privacy

- **To the model:** only the cleaned, masked body is sent. Names, emails and companies stay in our database.
- **Logs:** IDs, statuses, timings, token counts and error codes only. Message text and model output never go in logs.
- **Repository data:** every dataset in the repo (eval set, seed) is synthetic.
- **Prompt injection:** message text is passed to the model as delimited data, and outputs are schema-constrained, so a message can't steer bucket creation.
- **Retention policy** (production; documented, not built):
  - A nightly job deletes the bodies of `no_request` messages after 30 days and keeps their metadata.
  - It drops `raw_body` from processed messages after 90 days and keeps `clean_body` and the quotes.

## Quality: how "good" is defined

`pnpm eval` runs the pipeline over about 50 synthetic messages (email and form, about 40% non-requests) with gold labels reviewed by the PM. The set includes these traps: emails with several requests, paraphrased duplicates, near-misses that shouldn't merge (CSV vs. PDF export), and long threads with signatures.

| Metric | Measures | Starting target |
|---|---|---|
| Missed-request rate | Gold requests not extracted (lost suggestions) | ≤ 5% |
| False-request rate | Non-requests that produced a request | ≤ 10% |
| Request-count accuracy | Messages with the right number of requests | ≥ 90% |
| Clustering pairwise precision, recall and F1 | Whether two requests share a bucket, compared with gold | F1 ≥ 0.85 |
| Stability | Spread across 3 shuffled-order runs | Reported |

- **Running stages:** each stage can be run on its own. `--stage match` runs on the gold extracted requests, so extraction errors don't distort the matching score.
- **What can be tuned:** the run takes options for model, effort and prompt version, and prompts are versioned files.
- **Outputs:** each run writes `eval/results/<timestamp>.json` with its config, prompt hashes, metrics, tokens, cost and latency. `pnpm eval:compare a b` diffs two runs.
- **Targets:** these are starting points, revised once real numbers exist.
- **Holdout set:** `eval/holdout` holds 15 more PM-signed-off messages that the prompts were never tuned on (`pnpm eval --dataset holdout`). Quality numbers quoted outside the team come from it, never from the main set (D-141, D-142).

## Seed data

`pnpm snapshot:export` dumps the `inbox_eval` database after a real eval run, embeddings included, to `seed/snapshot.json`. `pnpm seed` resets `inbox` (or `inbox_dogfood` with `pnpm seed dogfood`) from it with no API calls, so live demo messages match against real seeded buckets.

## Stack

Next.js (App Router) for UI and API, styled with Tailwind v4 design tokens (D-104), a separate worker process, pg-boss, Drizzle, Postgres with pgvector, transformers.js, `@anthropic-ai/sdk`, Vitest, Docker Compose, pnpm. Four databases on one Postgres container: `inbox` (seeded demo), `inbox_dogfood`, `inbox_test`, `inbox_eval`.

## Demo flow

`docs/demo.md` (issue 09) holds the script:
1. The seeded dashboard.
2. A paraphrased duplicate joining an existing bucket.
3. An email with two asks plus a signature and quoted thread, which splits into two requests.
4. A thank-you that doesn't appear anywhere and only moves the count.
5. PM fixes: merge, move, roadmap.
6. The sales/support view: the roadmap the PM just set, with no quotes or contacts (issue 10), and a +1 for a customer that the PM then sees (issue 11).
7. Fault injection, then Needs attention, then Retry.
8. The eval summary.

## Delivery plan

Issues are in `docs/issues/`, and HANDOFF tracks their status.
- **Must-have** (a working, measured pipeline with seeded data): 01–06.
- **Then:** 07–09.
- **Stretch:** 10–11.
- **Cut order if time runs short:** voting, then the sales view, then roadmap ordering.

## Not doing

- **Real auth / SSO.** The role header simulates identity, and scope is still enforced in the API.
- **A real mailbox** (SMTP/IMAP) or provider-specific inbound integrations. Raw `.eml` over a webhook stands in for them.
- **Production-grade redaction.** Only email and phone masking is built. Fuller PII and confidential-data redaction is a production requirement.
- **The scheduled retention job.** The policy is documented above.
- **A triage UI for non-requests.** They're stored and counted, and measured by the eval.
- **Bug reports** as a tracked category. They count as non-requests.
- **Attachments, images, and non-English messages.** These aren't processed or evaluated.
- **The model merging or re-clustering existing buckets.** The model only places new requests, and merges are the PM's call.
- **Notifying customers** when a status changes.
- **A customer-facing public board** or customers voting themselves. Votes, if built, are cast by sales/support for a customer.
- **Trends and analytics over time.**
- **Real-time push.** The UI polls instead.
- **Multiple products or tenants, and hosting beyond Docker Compose.**
- **Broad UI test suites.** Dogfooding covers the UI.
