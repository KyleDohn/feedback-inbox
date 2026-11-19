# Decisions

A running log, newest at the bottom, with one entry per decision. Each entry carries a **Why**. Entries marked **[change]** depart from `notes.md` (the original plan), and entries marked **[change: PRD]** depart from `docs/prd.md` once it exists. The `/finish-issue` skill appends to this file every session. A reversed decision gets a new entry that cites the old one, and the old entry stays as it was.

## 2026-11-16: Planning session

**D-001 [change] Ingest all customer email, not a dedicated feedback address.**
Why: Most product requests arrive inside ordinary customer email, so a dedicated address would miss most of the signal. As a result most messages contain no request, and extraction precision and recall become the main quality risk.

**D-002 [change] Non-requests are stored, not triaged.**
Messages with zero requests get status `no_request` and a one-line reason. They're kept out of the PM workflow, and the only UI is a 7-day count linking to a read-only list.
Why: With all customer email coming in, a triage tray would be too large for anyone to work through. The concern about losing suggestions is handled by measuring the missed-request rate in the eval instead (D-018).

**D-003 Email arrives as raw `.eml` on an inbound webhook.** A "Send as email" panel simulates it.
Why: Everything has to run locally, and a real mailbox adds setup without exercising anything interesting. The webhook has the same shape a provider's inbound hook would deliver.

**D-004 Confidentiality boundary.**
- Only the cleaned body, with emails and phone numbers masked, goes to the model.
- Logs carry IDs, statuses, timings, tokens and error codes only.
- All data in the repo is synthetic.
- Message text goes to the model as delimited data, with schema-constrained output.

Why: The feedback can be confidential, and session logs and the repo get shared. Redaction is lighter for the demo. Production needs stronger redaction (PRD "Not doing").

**D-005 Roles are simulated with an `x-role` header, and scope is enforced in the API.**
Why: Auth is out of scope, but a UI that only hides fields isn't access control. In production a bearer token's claims replace the header at the same middleware.

**D-006 Stack layout.** One Next.js app (UI and API) plus a separate worker process with pg-boss, Drizzle, and Postgres on the `pgvector/pgvector` image. Docker Compose runs db, web and worker, and the dev loop uses compose for the db only. There are four databases: `inbox`, `inbox_dogfood`, `inbox_test`, `inbox_eval`.
Why: This is the least machinery that keeps the slow LLM work off the request path and keeps demo, dogfood, test and eval data apart.

**D-007 Local embeddings use transformers.js with `bge-small-en-v1.5` (384 dims), in-process in the worker.**
Why: The plan already called for a local model, and this one runs on CPU, is small, and is good at short-text similarity. Ollama would add a container and is slow on CPU in Docker on a Mac.

**D-008 Extraction uses `claude-haiku-5-5`. Matching uses `claude-sonnet-5-5`, with Haiku evaluated as the matcher.**
Why: Matching is the judgment call that quality depends on, and at this volume the cost difference doesn't matter. If the eval shows Haiku matches as well, matching switches to Haiku and that gets logged here.

**D-009 [change] Matching searches individual request embeddings and groups the hits by bucket, instead of searching bucket embeddings.**
Why: The PM moves and merges requests. A bucket embedding would go stale or need constant recomputing, while searching member requests reflects those edits immediately and works with seeded data as-is.

**D-010 [change] `processed_messages` is renamed `requests`, and links are a foreign key (`requests.suggestion_id`), not an array on suggestions.**
Why: There's one row per extracted request, not per message. An array would make move and merge into multi-row array surgery with no referential integrity.

**D-011 [change] Rank is people, orgs and mentions, computed by query, with a default sort by people.**
Why: Ranking by linked message count lets one persistent sender dominate. A customer here usually means an organization, and several people at one org are real separate signals (the PM's call), so the people and org counts are kept separate and mentions stays visible.

**D-012 [change] There's no roadmap table.** The roadmap is `suggestions.status = roadmap` plus `roadmap_position`.
Why: That covers everything the plan asked of a roadmap table (priority order) with one column.

**D-013 [change] PM actions are move, merge, rename, create, set status and reorder the roadmap.**
- Emptied buckets are deleted automatically.
- `assigned_by = pm` requests are never reassigned by the model.
- Model-created buckets show "New" until reviewed.

Why: The most common correction will be two buckets for the same thing, and fixing that with move alone means one request at a time. PM corrections have to stick, and they also give us labels for later.

**D-014 `messages.status` is the source of truth, and pg-boss is only the scheduler.** The message and its job are inserted in one transaction, and the worker sweeps stuck messages when it starts.
Why: This is how we meet "don't accidentally lose a suggestion": a crash at any point leaves a status that can be recovered.

**D-015 Failures.**
- Retryable errors (429, 5xx, network) get 3 retries with exponential backoff.
- Non-retryable errors (400, refusal, schema failing twice) fail immediately.
- Failed messages show up in Needs attention with a Retry button.
- `FAULT_INJECT` simulates outages.

Why: The PM needs to see failures in plain language, and the demo needs a failure it can trigger on purpose.

**D-016 Idempotency keys are used at every point a hiccup could duplicate data** (the table in the PRD).
Why: Webhook retries, double submits, worker restarts and job retries are all normal events, and none of them should create duplicate messages, requests or buckets.

**D-017 Match jobs run one at a time (single-concurrency queue). Extraction runs in parallel.**
Why: Two duplicates matched at the same moment would each create a new bucket. Matching takes about 2s per request, so serial matching keeps up at this volume.

**D-018 Eval design.**
- Metrics: missed-request rate ≤ 5%, false-request rate ≤ 10%, count accuracy ≥ 90%, pairwise clustering F1 ≥ 0.85, and stability over 3 shuffled runs.
- Stage isolation: matching is scored on gold extracted requests.
- Tuning: prompts are versioned, and the model and effort are run options.
- Tooling: `eval:compare` diffs two runs.

Why: "Good" has to be measurable and repeatable, and scoring the stages separately makes prompt, effort and model tuning possible later. The targets are starting points.

**D-019 Testing.** Tests use Vitest, with the Claude and embedder calls behind interfaces and replaced by fakes. Pipeline, matching and API tests run against real Postgres with pgvector (`inbox_test`). UI tests are kept light because dogfooding covers the UI.
Why: Tests stay deterministic and free while still exercising the real SQL, which is where matching and idempotency bugs would hide.

**D-020 The seed is a snapshot of a real eval run** (`seed/snapshot.json`, embeddings included), and `pnpm seed` loads it with no API calls.
Why: The demo needs a populated dashboard, and real embeddings let live messages match seeded buckets.

**D-021 The retention policy is documented, not built.**
The policy: `no_request` bodies are deleted after 30 days, `raw_body` is dropped after 90 days, and it runs as a nightly job. The demo shows a 7-day windowed count.
Why: Without a policy, the raw table and the count grow without limit, and the stored raw email is itself a confidentiality risk. It doesn't change what the demo shows.

**D-022 Delivery order.**
- Issue 01 is a walking skeleton with a pass-through extractor.
- Real extraction (02), failures (03) and email (04) are separate issues.
- A design-system issue (07) comes before the heavy PM UI work (08).
- Voting and the sales view are stretch goals, cut in the order voting, sales view, roadmap ordering.

Why: The original first slice packed infrastructure and LLM risk into one session. Visual design waits until the flows are real.

**D-023 Workflow.**
- Three skills: `/next-issue` → `/dogfood` → `/finish-issue`, chained automatically.
- Issue status lives only in the HANDOFF table.
- Main gets merged and pushed only after the user signs off.
- Mid-build, the agent asks only about big decisions (the rule in CLAUDE.md).

Why: This gives a repeatable loop that moves from issue to issue with as few prompts as possible, and the human gates stay where judgment matters.

**D-024 Live status in the UI uses polling every 2s.**
Why: It's the simplest option that works for the demo, with no SSE or websocket plumbing.

## 2026-11-17: Issue 01, walking skeleton

**D-025 [change: PRD] The Customer identity is an "acting as" email, sent as `x-person-email` alongside `x-role: customer`.** The API returns only that person's messages and refuses Customer calls that don't carry the header.
Why: A pick-a-person dropdown is empty on a fresh database and would need a "list people" endpoint the Customer role shouldn't have. In production a token claim replaces this header at the same middleware (D-005).

**D-026 The ingest transaction shares its connection with pg-boss through `fromDrizzle(tx, sql)`, passed as `{ db }` to `boss.send`.** Drizzle runs on the `pg` (node-postgres) driver.
Why: The message, person, org and first job then commit or roll back together, which D-014 depends on. pg-boss v12 ships the Drizzle adapter, so no hand-written bridge is needed.

**D-027 [change: PRD] Stage queues use the pg-boss `exclusive` policy.**
Why: pg-boss only enforces `singletonKey` through unique indexes on non-`standard` policies. On the default policy, the PRD's `<stage>:<message_id>` key would have been only a label. `exclusive` allows one queued-or-active job per key, and the key frees up once the job finishes, so issue 03's Retry still works.

**D-028 There are two stage queues (`extract`, `match`) from the start, each behind an interface (`Extractor`, `Matcher`) with a pass-through implementation.**
- The pass-through extractor turns the whole body into one request, titled with the first line up to 80 characters.
- The pass-through matcher always creates a new suggestion.

Why: The status machine (`received → extracting → matching → done`) is then real from day one, and issues 02 and 05 only swap implementations.

**D-029 The Customer form's email is locked to the acting-as email, and the Customer page shows only a switch-role notice for other roles.** The form resets when the acting-as email changes.
Why: Typing a different email would file the submission under someone else, so it would never appear in the sender's list. Gating the page by role keeps the UI consistent with the API's 403.

**D-030 Orgs and people at ingest.**
- A hard-coded free-mail list (gmail, outlook, yahoo, icloud and others) means no org, even when a company is given.
- Otherwise the org is upserted by email domain, and a non-empty `company` sets its name. A later submission without a company keeps the existing name.
- A repeat sender's `name` is updated to the latest.

Why: Without the free-mail list, every personal-address sender would collapse into one "gmail.com" org and distort the orgs count (D-011). The list is about ten lines.

**D-031 [change: PRD] Contract for `POST /api/inbound/form`.**
- Limits: name 1–200, a valid email, company ≤200, body 1–10,000 after trimming, and `idempotency_key` a UUID.
- Responses: `201 {message_id, status}` when new, and `200` with the original id for a repeated key (the original isn't overwritten). Invalid input gets `400 {error: "validation", fields}` with plain-language messages.

Why: The client can tell a fresh submission from a replay, and the form can show field-level errors directly.

**D-032 The compose `db` is published on host port 5433 (5432 inside compose).**
Why: A local Homebrew Postgres commonly holds 5432 (it did on the dev machine), and the clash showed up as a confusing "role does not exist" error.

**D-033 ESLint is pinned to 9 and TypeScript to 6.0.**
Why: The plugins in `eslint-config-next` 16.4 don't support ESLint 10 yet, and `typescript-eslint` 8 supports TypeScript below 6.1. Revisit when those catch up.

**D-034 Compose builds one image for the `migrate`, `web` and `worker` services.** `web` runs a production build (`next build`, then `next start`), and a one-shot `migrate` service runs Drizzle and pg-boss migrations against `inbox` before the others start.
Why: This is the least Docker machinery that gives a production-like stack, and migrations run exactly once.

**D-035 `next dev` doesn't generate `AGENTS.md` (`agentRules: false`), and the dogfood dev server uses its own build dir (`.next-dogfood`).**
Why: CLAUDE.md is this repo's agent guide, so an auto-written second guide would drift from it. `pnpm dev` and `pnpm dogfood` can then run side by side without clobbering each other's build output.

## 2026-11-17: Issue 02, real extraction and embeddings

**D-036 Haiku extraction runs at effort `low` with adaptive thinking.**
Why: Extraction is a short, well-specified task. The eval in issue 06 decides whether it needs more.

**D-037 Request titles are capability phrases.** They're verb first, 3–8 words, and leave out customer, company and plan-tier names (e.g. "Export reports to CSV").
Why: Two customers asking for the same thing should get similar titles, so buckets read consistently. Issue 05's `new_title` follows the same rule.

**D-038 Embedding runs inside the extract job, before the write.** There's no `embed` queue or status.
Why: Requests and their embeddings land in one transaction, so a stored request never has a null embedding, and the status machine stays as it is.

**D-039 [change: PRD] The prompt version is recorded in `requests.model_id` (`claude-haiku-5-5/extract.v1`).** There's no `prompt_version` column.
Why: The eval needs to know which prompt produced a request, and this avoids a schema change. Issue 06 can split it into its own column if it needs to query on it.

**D-040 The pass-through extractor is deleted.** The worker always uses Haiku, and tests use fakes (`test/fakes.ts`). The pass-through matcher stays until issue 05.
Why: One real code path is easier to trust than a mode switch.

**D-041 Unusable model answers throw `ExtractionError` with a code: `model_refusal`, `truncated` or `schema_invalid`.** Today they fail the pg-boss job, and issue 03 maps them to `failed` and Needs attention.
Why: Issue 03 gets stable codes to build on without this issue taking on the retry and failure UX.

**D-042 There's no check that a quote appears in the cleaned text.**
Why: It would be scope growth here. The eval measures quote drift.

**D-043 Messages with no product request:** a PM-only `GET /api/no-requests` (last 7 days by `received_at`), a quiet count line on `/pm`, and a read-only list at `/pm/no-requests` with date, sender, org, channel, reason and the cleaned body.
Why: The PRD asks for the count and a read-only list. The cleaned body is enough for a PM to sanity-check the model.

**D-044 Masking is regex-based.** Emails become `[email]`. Runs of 7–15 digits joined by spaces, dots, dashes or parentheses become `[phone]`, except ISO dates. Whitespace is normalized first.
Why: This is enough for the demo. Production-grade redaction is on the "Not doing" list, so false negatives are accepted.

**D-045 Message text goes to the model inside `<customer_message>` tags.** Any such tag inside the text is defused, and the system prompt says the content is data.
Why: This is the PRD's prompt-injection rule. A dogfood injection attempt ended as `no_request` and created no bucket.

**D-046 Claude is called through `@anthropic-ai/sdk` only, never the Agent SDK.** Credentials are resolved in this order: `ANTHROPIC_API_KEY`, then an OAuth bearer `ANTHROPIC_AUTH_TOKEN` (sent with the `oauth-2025-04-20` beta header), then the SDK's own `ant auth login` profile. A Claude subscription token (`claude setup-token`) isn't used. The worker logs which source it used, never the value.
Why: One structured call per message doesn't need an agent harness. Subscription tokens are meant for Claude Code and the Agent SDK, and Anthropic doesn't allow claude.ai login in your own product. API spend for the whole project is estimated at single-digit dollars (dogfood: about 950 input and 35–180 output tokens per message on Haiku).

**D-047 There's no in-app token refresh.** An expired token fails the job (a 401, logged as `AuthenticationError`).
Why: Refresh logic is scope growth. The `ant auth login` profile refreshes itself, and so does an API key's lack of expiry.

**D-048 Logging goes through `src/log.ts`, whose fields are scalars only.** Errors are logged by class name and `code`, never their message.
Why: An error message can quote the input. Scalar-only fields make it hard to log a whole object that holds text by accident.

**D-049 The local embedder is transformers.js `Xenova/bge-small-en-v1.5` (fp32, CLS pooling, normalized)**, cached in `MODEL_CACHE_DIR` (default `.cache/models`, which is gitignored). Its real-model test runs only with `EMBED_REAL=1`.
Why: These are the model card's recommended settings, and `pnpm check` shouldn't download 130 MB.

**D-050 [change: PRD] Extraction runs only for messages in `received`, `extracting` or `failed`. For any other status, `runExtract` is a no-op that returns `skipped`.**
Why: Dogfood found that re-running extraction on a matched message replaced its placed requests, which left empty suggestions behind and created duplicates. That breaks PRD goal 1 and would wipe out PM placements. Replacing requests stays safe before matching.

**D-051 Requests from one extraction have no defined order.** They share `created_at`, and there's no position column.
Why: Nothing depends on the order yet. Adding a column would change the data model for no current need.

## 2026-11-17: Issue 03, failures, retries and Needs attention

**D-052 [change: PRD] Stage jobs get 3 attempts in total (`retryLimit: 2`), with exponential backoff from 5s (about 5s, then 10s), capped at 60s.** The PRD said "3 retries".
Why: The issue said 3 attempts, and that's enough for a demo-sized outage. The test worker uses a 1s fixed delay to stay fast.

**D-053 [change: PRD] Retry works out which stage to re-run from the data, with no `failed_stage` column.** A failed message with requests failed in matching, so it goes back to `matching` and keeps its requests. One without goes back to `received`. `runExtract` no longer accepts a `failed` message that has requests. `POST /api/messages/:id/retry` changes only a `failed` message, and a repeat answers 200 with `retried: false`.
Why: Extraction writes its requests in one transaction, so "has requests" means extraction finished. This avoids a schema change and closes the gap D-050 left: re-extracting a match-failed message would have replaced requests that might already be placed.

**D-054 The Claude client uses `maxRetries: 0` and a 60s timeout.**
Why: pg-boss is the only retry layer, so one attempt is one model call, `attempts` is honest, and a hung call fails as a retryable `timeout`.

**D-055 At startup the worker re-enqueues messages stuck in `received`, `extracting` or `matching` for more than 2 minutes.** It never touches `done`, `no_request` or `failed`.
Why: The queues are `exclusive`, so re-enqueuing a live job does nothing. The threshold only keeps the log quiet. The sweep runs at startup only, because the dead-letter queue (D-057) covers a worker that dies while running.

**D-056 [change: PRD] The Customer view shows a failed message as `delayed`.** `/api/my/messages` maps the status on the server and never returns `error_code`.
Why: "Delayed" is gentler and more professional for a customer, who can't act on a failure. The PM handles it.

**D-057 The stage handler classifies each failure. A dead-letter queue (`dead_letter`) is the backup.** A non-retryable error, or any error on the last attempt, sets the message to `failed` with its `error_code`, and the job completes. Otherwise the handler records the code and rethrows so pg-boss retries. A job whose last attempt never reached the handler (the worker died) lands in `dead_letter`, whose handler fails the message as `stalled` if it's still in flight.
Why: The status column stays the source of truth, and no message is left stuck. The backup is a few lines, which suits a demo.

**D-058 Stage queues have a 10s heartbeat, and the worker checks for lapsed heartbeats every 10s (`superviseIntervalSeconds` and `monitorIntervalSeconds`).**
Why: A killed worker's job otherwise waits for the 15-minute expiry. Dogfood found the heartbeat alone still took about 74s, because pg-boss checks on its 60s supervise loop. With 10s intervals, recovery takes about 23s, including the backoff.

**D-059 Error codes:** `rate_limited` (429), `model_unavailable` (5xx and 529), `network`, `timeout` and `internal` (anything unrecognized) are retryable. `auth` (401 and 403), `bad_request` (other 4xx), `model_refusal`, `truncated`, `schema_invalid` and `stalled` are not. `schema_invalid` is raised only after the extractor's own second call, which the PRD describes as "fails the schema twice". Token usage covers both calls.
Why: These are stable codes the PM view can explain in plain language. An unknown error retries, because that's the safe default, and it ends as `internal` if it keeps failing.

**D-060 `FAULT_INJECT=<extract|embed|match>[:<code>]`** (the code defaults to `model_unavailable`) wraps that stage's dependency to throw a real SDK or `ExtractionError` that classifies as the code. A bad value stops the worker at startup. `pnpm dogfood --no-worker` runs web only, so the worker can be restarted, faulted or killed on its own.
Why: Faults go through the real classification and retry path. Clearing a fault means restarting the worker without it, which is enough for the demo.

**D-061 `attempts` counts every stage run, extract and match alike.** It adds up across retries and is never reset.
Why: It's a simple measure of how much work a message took, and the PM sees it on Needs attention.

**D-062 Needs attention uses a PM-only `GET /api/messages/failed`.** Each row has the sender, org, channel, a preview (the subject, or the start of the cleaned text), attempts, the code and a plain-language explanation. The strip above the suggestions table is hidden when empty. If a refresh fails, it says so instead of quietly showing a stale list (found in dogfood).
Why: The PRD asks the PM to see failures and retry them. In production these failures would go to the dev team, since a PM would mostly pass them on (noted by the user in grilling).

**D-063 A stage that succeeds clears `error_code`.**
Why: Dogfood found a message that failed one match attempt and then succeeded, ending `done` with a stale `model_unavailable`.

**D-064 `ensureQueues` applies the retry policy, heartbeat and dead-letter queue with `updateQueue` every time it runs**, so queues created by an earlier version pick them up. The retry policy is a worker option.
Why: Existing dogfood and demo databases already have the queues. Tests pass a short delay this way.

## 2026-11-17: Issue 04, email ingestion

**D-065 [change: PRD] Contract for `POST /api/inbound/email`.** The request body is the raw `.eml`, sent as `message/rfc822` or `text/plain`. The responses:
- `201 {message_id, status}` for a new email, and `200` with the original id for a repeated Message-ID.
- `400 {error: "malformed_email", detail}`, with nothing stored.
- `413` over 1 MB.
- `415` for any other content type.

Why: This is the shape the PRD describes. Fixtures post unchanged with `curl --data-binary`, and there's no provider metadata that would need a JSON envelope. A real provider would get a small adapter in front of `ingestEmail`.

**D-066 Ingest parses only the headers. The pipeline cleans the body.** Ingest reads Message-ID, From and Subject with `mailparser` and stores the whole `.eml` in `raw_body`. The extract stage runs `cleanEmail` for an email and `cleanText` for a form.
Why: Ingest stays fast, `raw_body` stays truly raw for the retention policy, and all cleaning happens in PRD step 1.

**D-067 What counts as malformed:**
- the email doesn't parse
- there's no Message-ID (there's no hash fallback)
- there's no From address, or it's invalid
- the body is empty

An empty request body, or text with neither From nor Message-ID, gets a plain explanation (found in dogfood).
Why: This is the minimum needed to deduplicate and attribute a message. `mailparser` is lenient enough that it almost never throws on its own.

**D-068 Stripping runs in this order:**
1. `email-reply-parser` removes quoted replies and signatures that start with `-- `.
2. A sign-off heuristic runs over the last 10 lines. A line that is only a sign-off ("Thanks", "Best regards", "Cheers" and similar) is dropped, along with everything after it.
3. Masking runs last.

Attachments are ignored. An HTML-only email uses the text `mailparser` derives from the HTML.
Why: The library misses the common "Best,\nName\nTitle\nAddress" signature, and that's exactly where titles, addresses and phone numbers sit. "Thanks, and could you also add X" doesn't match, so the ask survives.

**D-069 An email that's empty after cleaning ends `no_request` without a model call.** The reason is "Nothing left after removing quoted text and signatures", and the outcome logs no tokens.
Why: There's nothing to read, so nothing is spent, and the acceptance criterion asks for exactly this.

**D-070 People and orgs from email.** The name is the From display name. Without one, a new person is named after the address's local part, and a known person keeps their name. Orgs follow D-030 (the domain, with free-mail meaning no org). The upserts moved to `src/ingest/upsert.ts` and are shared with the form.
Why: There's one rule for both channels, and a bare address shouldn't overwrite a name we already know.

**D-071 The Send as email panel (Customer view)** has three editable templates: single ask, several asks with a signature and quoted thread, and a thank-you.
- From is prefilled with the acting-as email.
- Each template load, or a click on "New Message-ID", gets a fresh Message-ID, so a re-send shows "Already received".
- A note warns when From isn't the acting-as email.

Why: It demos deduplication and stripping without a mailbox, and the note explains why such an email won't appear in your list.

**D-072 [change: API] `/api/my/messages` returns `preview` instead of `body`.** The preview is the subject, or the cleaned text. A form message falls back to its own text. An email never shows `raw_body`, and neither does the Needs attention preview.
Why: An email's `raw_body` holds headers and the quoted thread, which are noise to the customer and leak the thread.

**D-073 Email dependencies are pinned exactly to versions released at least a week ago:** `mailparser@3.14.3` (3.14.5 was a day old), `email-reply-parser@3.0.0` and `@types/mailparser@3.9.0`.
Why: It guards against the supply chain on the parsing path that handles untrusted input.

## 2026-11-18: Issue 05, matching and ranking

**D-074 The match stage runs the candidate search, and the matcher only makes the model call.** `findCandidates` (`src/pipeline/candidates.ts`) returns the candidates, and `Matcher.match(request, candidates)` decides. With no candidates, `runMatch` creates a suggestion from the request's own title and never calls the matcher. Its reason is "No similar suggestion yet, so this started a new one."
Why: The search SQL is tested against `inbox_test`, the fake matcher stays trivial, the eval can reuse the search, and an empty inbox spends no tokens.

**D-075 The candidate search is an exact cosine scan with no index.** It takes the 50 nearest placed requests that have an embedding, groups them by suggestion, ranks the suggestions by their nearest member and keeps 5, each with up to 3 members nearest first (title and summary). Every suggestion status counts, `roadmap` and `passed` included.
Why: At demo volume an exact scan takes milliseconds and always gives the same answer, while an HNSW index is approximate and has tuning knobs. Looking at 50 means one big bucket can't fill every slot. A request for a passed suggestion is still demand, not a new bucket.

**D-076 There's no minimum-similarity threshold.** Every request with at least one candidate goes to the model.
Why: There's no evidence yet that one is needed. Issue 06's eval decides.

**D-077 The matcher is `claude-sonnet-5-5` with the `match.v1` prompt, at effort `medium` with adaptive thinking.** The model and effort are options of `createClaudeMatcher(client, { model, effort })`, with no environment variable. `modelId` is `<model>/match.v1`.
Why: Matching is the judgment call quality depends on (D-008), and the eval will tune the model and effort.

**D-078 Sonnet matching enables the server-side refusal fallback** (`fallbacks: "default"` with the `server-side-fallback-2026-07-01` beta), through `client.beta.messages.parse`. A model without a server-side fallback (Haiku) is sent without it.
Why: It's the API's recommended default for Sonnet 5.5. A safety decline is retried on another Claude model instead of failing the message. I raised it with the user at the end of dogfood, and they didn't object. It's easy to turn off if they do.

**D-079 The model sees candidates as `S1`–`S5` labels inside data tags, never as suggestion ids.** The new request (title, summary and quote) sits in `<new_request>`, and each candidate (its title and its nearest members) sits in `<candidate label="Sn">`. Angle brackets in any of the text become ‹ ›, so no text can open or close a tag.
Why: Labels are harder to garble than UUIDs, cost fewer tokens and are trivial to validate. The quote is the strongest signal of what the customer meant. All of this text comes from cleaned, masked messages.

**D-080 Unusable match answers are `schema_invalid`.** That covers an unknown or missing label, `existing` without a label, `new` with an empty title, or the wrong shape. The model is asked once more and then the message fails without a retry. Refusal and truncation map as they do for extraction. `runMatch` also rejects a returned suggestion id that wasn't one of the candidates. `ExtractionError` is renamed `ModelAnswerError` and lives in `errors.ts`, since both stages throw it.
Why: It's the same failure path and the same Needs attention text as extraction (D-041). The stage check holds for any matcher, fakes included.

**D-081 A new bucket takes the model's `new_title`**, which follows the capability-phrase rule (D-037) and must be distinct from the candidates' titles.
Why: The model can see the neighbouring buckets, so it can name the new one clearly apart from them (CSV vs. PDF).

**D-082 Requests are placed one at a time, each committed before the next search.** So a message's second request can join the bucket its first just created. Within one message the order isn't defined (one insert, random ids).
Why: If extraction split one ask into two, joining them is right. D-084 stops it inflating demand.

**D-083 Match reasons name suggestions by title, never by label.** The matcher replaces any `Sn` in the reason with that candidate's quoted title, and `match.v1` tells the model to use titles. The edit to `match.v1` was made in place, because no eval had run on it yet.
Why: Dogfood showed "S1's requests…" on the detail page, and the PM never sees labels.

**D-084 [change: PRD] Rank counts:**
- **people:** distinct senders
- **orgs:** distinct `coalesce(org_id, person_id)`, so a free-mail sender counts as their own org
- **mentions:** distinct messages, so two requests from one message in one bucket count once

Why: The PRD says free-mail maps to the person alone, and a bucket requested only by gmail users shouldn't show orgs=0. One message asking twice is one mention.

**D-085 [change: API] `GET /api/suggestions` takes `?sort=people|orgs|mentions|newest`** (default people). Ties fall back to people, orgs, mentions, then newest. An unknown sort answers `400 {error: "validation", fields: {sort}}`. Each row now carries `people`, `orgs`, `mentions`, `createdBy` and `reviewedAt`.
Why: Sorting on the server keeps rank logic in one tested query.

**D-086 There's a minimal read-only suggestion page at `/pm/suggestions/[id]`, backed by `GET /api/suggestions/:id` (PM only, 404 for an unknown or malformed id).** It shows the rank counts and each request's title, quote, reason ("Placed by the PM" for PM placements) and date. Issue 08 adds sender, org, channel and the actions. The PM list links each title there and shows "New" when `created_by = model` and `reviewed_at` is null.
Why: The issue asks for `match_reason` on each request. Building the page now, rather than an expanding row, means issue 08 extends it instead of replacing it.

**D-087 A dynamic App Router page reads its `params` in a server `page.tsx` and passes them to a client view.** It doesn't unwrap them with `use()` in a client page.
Why: Dogfood found that a client page using `use(params)` at `/pm/suggestions/[id]` made every `/pm` page reload in a loop under `next dev` (Next 16.4.6): 117 loads in 6 seconds, against 1 with the server page. The exact mechanism wasn't proven.

**D-088 The pass-through matcher is deleted.** The worker uses the Claude matcher, and tests use `fakeMatcher` (`test/fakes.ts`). `FAULT_INJECT=match` only bites once a candidate exists, because the first message into an empty inbox never calls the matcher.
Why: D-040 kept the pass-through only until issue 05.

## 2026-11-18: Issue 06, eval harness and seed data

**D-089 The eval dataset is 50 synthetic messages (30 emails, 20 forms) with gold labels in `eval/dataset/gold.json`, signed off by the PM through a private review page.** Gold holds 13 clusters (10 shared, 3 one-offs), and each message's requests `{cluster, title, summary, quote}`, its `daysAgo` and, for emails, its signature strings. 20 messages are non-requests. Domains use the reserved `.example` TLD, except free-mail senders (gmail, outlook, yahoo), which must be real free-mail domains for the org rule (D-084) to apply.
Why: `--stage match` needs complete gold requests, and the signature check needs the strings. The PM asked to review on a page rather than in JSON. The data is synthetic, so a private artifact is fine.

**D-090 The eval runs in-process against `inbox_eval`, with no pg-boss worker.** Each run truncates the app tables, ingests every message with `ingestEmail`/`ingestForm` (keyed by message id), sets `received_at` from `daysAgo`, runs `runExtract` 4 at a time with a queue that does nothing, then `runMatch` one message at a time in a seeded shuffle (mulberry32). `--runs N` repeats with a new order each time.
Why: It's the same stage code the worker runs, and it's deterministic to drive and to replay from a seed.

**D-091 Extracted requests are aligned to gold one to one within each message, strongest first, by bge cosine similarity of `title\nsummary`, at threshold 0.75.** Pairs scoring 0.70–0.80 are listed for a check by eye, aligned or not. The threshold started at 0.80 and was lowered once after the first run, as the plan allowed: a correct pair scored 0.794, and no wrong pair scored above 0.75.
Why: Messages hold 1–3 requests, so the threshold is low-stakes, and the borderline list keeps it checkable.

**D-092 Metrics:**
- **Extraction:** missed-request rate, false-request rate and count accuracy.
- **Matching:** pairwise precision, recall and F1 over gold requests. Under `--stage all` it counts aligned requests only, and `--stage match` gives the headline.
- **Stability:** each metric as mean, min and max over the runs; match agreement (the share of gold pairs with the same verdict in every run); extraction agreement (the share of messages with the same request count in every run).
- **Also reported, with no target:** signature leaks, quotes not found in `clean_body`, and each matcher call's top similarity, decision and correctness.

Why: These are the PRD's metrics, plus the checks the follow-ups from issues 04 and 05 asked for.

**D-093 Each eval run has a cost ceiling, $5 by default (`--max-cost`).** Cost comes from a price table per model. When a run crosses the ceiling, it stops, writes partial results marked `aborted: "budget"` and exits with code 2. Stability counts completed runs only.
Why: Real API calls cost money, and a run under $5 is fine to start without asking.

**D-094 Results files hold model output (titles, summaries, quotes and reasons per item) along with the config, prompt hashes, metrics, tokens, cost and p50/p95 latency.** They're committed in `eval/results/`.
Why: Per-item detail is what makes a miss debuggable. It's allowed only because the eval data is synthetic. The app's logging rule (IDs, statuses, timings, no text) is unchanged.

**D-095 Prompts come from a registry (`src/pipeline/prompts/index.ts`), and the extractor takes `{model, effort, prompt}` options like the matcher.** `--prompt extract.v1,match.v2` picks versions, and `--extract-model`, `--match-model`, `--effort` and `--extract-effort` pick the rest. Defaults live in `DEFAULT_PROMPT` and the factories.
Why: The issue requires the options, and the worker's defaults stay in one place.

**D-096 `Candidate` gains `similarity` (1 − the nearest member's cosine distance).** The model never sees it. The eval records it for each matcher call.
Why: It's the evidence for D-076.

**D-097 [change] Bare signatures are stripped.** After the sign-off rule (D-068), the cleaner drops the final paragraph when its first line is the sender's display name (full or first name), the message has at least 2 paragraphs and the sender has a display name.
Why: The first eval run found signature text in the cleaned body of 5 of 27 emails, all bare name-and-title blocks. After the fix, 0 of 27. A signature that doesn't start with the sender's name still gets through.

**D-098 [change: PRD] `match.v2` is the default matching prompt.** It defines a suggestion as a capability. Scope details (which report or record, which field, which vendor, spreadsheet vs. Excel vs. CSV) don't split a group. It names the near misses that stay apart (CSV vs. PDF, SSO vs. SCIM, chat alerts vs. webhooks vs. email digest), asks for general titles for new suggestions, and drops v1's "prefer new when unsure" rule.
Why: With v1, Sonnet's F1 was 0.845 (`--stage match`, 3 runs). v1 split one capability by scope, and precision was already 1.0. With v2, F1 was 1.000 in every run. v2 was tuned on the eval set, so the score is optimistic until a holdout set confirms it.

**D-099 [change: PRD] The matcher is `claude-haiku-5-5` at effort `medium`, replacing Sonnet (D-077).** On `match.v2` over 3 runs, both scored F1 1.000 with 100% match agreement. Haiku cost $0.03 against Sonnet's $0.57, about 19× less. Haiku has no server-side refusal fallback, so D-078 now applies only if Sonnet is chosen again (`createClaudeMatcher(client, {model: "claude-sonnet-5-5"})` still sends it).
Why: The switch rule agreed in grilling was "mean F1 within 0.02 and agreement no worse", and Haiku met it. Caveats: the test is saturated (both perfect), so it can't separate the two models, and a safety decline on Haiku fails the message instead of being retried on another model.

**D-100 D-076 stands: there's still no minimum-similarity threshold.** In the comparison runs, correct joins happened at a top similarity as low as 0.65, and correct "new" decisions at one as high as 0.76.
Why: The ranges overlap, so any cut-off would wrongly skip the model on some requests. The model call is cheap on Haiku.

**D-101 Final full run (`--stage all --runs 3`, Haiku extraction `extract.v1`, Haiku matching `match.v2`, seed 212618):** 0% missed requests, 0% false requests, 99.3% count accuracy, F1 0.991 (min 0.972), 99.6% match agreement, 98.0% extraction agreement, no signature leaks and no unmatched quotes. It cost $0.055. Every PRD target was met.
Why: It's the acceptance run. The remaining variance is one message split into provision and deprovision requests in one run, and one webhook ask placed in its own bucket in another.

**D-102 `pnpm snapshot:export` writes `inbox_eval` to `seed/snapshot.json`, and `pnpm seed` loads it into `inbox` with no API calls.** Rows are Postgres's own JSON (`json_agg`), so timestamps keep their microseconds. Loading uses `json_populate_recordset` in foreign-key order inside one transaction, then moves every date forward by the time since export. Export refuses a database holding gold requests (`model_id = 'gold'`), so only a `--stage all` run becomes the seed. `pnpm seed` also clears pg-boss jobs.
Why: JavaScript dates drop microseconds. That made rows tie and reload in a different order, which broke the identical-dashboard check. Shifting the dates keeps the demo looking recent.

## 2026-11-18: Issue 07, design system and theme

**D-103 The look is "sorting office": the system's words are set in IBM Plex Sans with tabular numerals, and a customer's words are set in IBM Plex Serif.** Customer words are quotes, previews, message bodies and the feedback box. The palette is a cool paper background, blue-black ink, one postal-blue accent, amber for attention and green for roadmap, in light and dark. Layout is left-aligned, at most 960px wide, rows rather than cards, hairline dividers and a 4px radius. The PM signed it off on a six-board mockup canvas.
Why: The PM can always tell what a customer wrote from what the model or app wrote. That's the one bold choice, and the rest stays quiet.

**D-104 Styling is Tailwind v4, with the tokens as CSS variables in `src/app/globals.css` exposed through `@theme`.** Tailwind's default palette, type scale, radii and shadows are switched off, so only token-named utilities compile (`bg-surface`, `text-muted`, `border-rule`). Components are hand-rolled, with no shadcn or Radix.
Why: It's conventional, and about 10 small components didn't justify Radix. The PM would choose shadcn or a fuller library for a larger product.

**D-105 [change] Lint enforces "no one-off styles".** `react/forbid-dom-props` bans `style` in `src/**/*.tsx`, and `no-restricted-syntax` bans arbitrary class values holding a hex colour, `rgb`/`hsl` or a px size. Raw values live only in `globals.css`. Dynamic geometry, such as the people bar's width, uses SVG attributes.
Why: It keeps the acceptance criterion true after this issue.

**D-106 The theme follows the system setting, and a header toggle (System, Light, Dark) can override it.** The choice is stored in localStorage as `inbox.theme`. An inline `<head>` script sets `data-theme` on `<html>` before the page paints. The script is `applyStoredTheme` serialized with `toString()`, so the tested function is the one that runs. `<html>` has `suppressHydrationWarning`.
Why: There's no flash of the wrong theme, both themes are easy to dogfood, and blocked storage falls back to the system setting.

**D-107 Fonts come from `next/font/google` and are self-hosted at build time.** They are Plex Sans 400/600, and Plex Serif 400 plus italic.
Why: Browsers never call Google. The Docker build already has network access for `pnpm install`.

**D-108 The `src/ui` layout is `components/` (base components), `hooks/` (`use-poll`), `identity/` (role and acting-as), `theme/`, `pm/` and `customer/`.** `src/app` keeps only routes and layouts, and each `page.tsx` renders one view from `src/ui`.
Why: The PM asked at issue 01 signoff for `src/ui` not to become a kitchen sink.

**D-109 [change: PRD] Customer-facing status labels are mapped in the UI (`customerStatusLabel`), and the API is unchanged.** The mapping:
- `received` → Received
- `extracting` and `matching` → Being read
- `done` and `no_request` → Read by the team
- `delayed` → Taking longer than usual

An unknown status reads as Received, never the raw word.
Why: A customer never learns that their message "had no request", and never sees pipeline jargon.

**D-110 Toasts replace inline notices for "feedback sent", "email received", "already received" and "retry failed".** Success toasts clear after 5s. Error toasts stay until they're dismissed. Validation errors stay inline under their field. The drawer is built on a native modal `<dialog>` and has no user until issue 08.
Why: The issue asked for both components, and the existing notices gave the toast a real user.

**D-111 The customer page puts the form beside My submissions.** "Send as email instead" swaps the form for the `.eml` panel in the same place. Both panels stay mounted, so switching keeps each draft (found in dogfood).
Why: The old stacked page was long, and the PM preferred this to tabs.

**D-112 A suggestion's detail leads each request with the customer's quote in serif italic. The match reason is folded under "Why it's here".**
Why: The quote is what the PM reads first. The reason is there when they question whether a request belongs.

**D-113 The PM list shows a thin people bar before each people count, scaled to the largest people count in the list, under every sort.** The header shows "N suggestions from M requests", where M is the sum of mentions.
Why: The ranking reads before the numbers do.

**D-114 Polling errors are worded for people.** A 403 throws `ForbiddenError`. The page shows the role error once, and the Needs attention strip hides itself. A network failure (fetch's `TypeError`) reads "Can't reach the server. Trying again every few seconds, so what's shown may be out of date." Data that has already loaded stays on screen. Both were found in dogfood.
Why: The browser's "Failed to fetch" and a doubled role error looked unintentional.

**D-115 [change] Dropdowns are a hand-rolled `Listbox`, not the native `<select>` (PM feedback at signoff).** A button opens a `role="listbox"` popover. Arrow keys, Home and End move, Enter or Space picks, and Escape, Tab or a click outside closes it. The chevron sits beside the text, and `inline` sizes the button to its content. It's used for the role switcher, the acting-as picker and the email template. The native `Select` component is removed.
Why: The native control's chevron sat far from the text and looked out of place in both themes.

**D-116 [change] The theme switcher is one icon button (monitor, sun or moon for the current mode) that opens a small System/Light/Dark menu (PM feedback at signoff).** It replaces the three-button segmented control. It's the icon form of `Listbox`.
Why: The PM wanted it lower profile.

**D-117 [change: PRD] The customer page's "Acting as" is a dropdown of six seeded customers (`src/ui/customer/personas.ts`) plus "Other email…" (PM feedback at signoff).** A first visit starts as the first sample customer, so the form shows straight away. Picking a customer prefills Name and Company and shows their seeded submissions. "Other email…" shows a free-text address field.
Why: For a demo, nobody knew which address to type, and the form stayed hidden until they did. The list is hard-coded rather than served by a new API, so no API contract changes and no customer list is exposed to the Customer role. The people are synthetic and taken from the committed snapshot.

**D-118 `usePoll(key, load)` keeps an in-memory, per-tab cache of each key's last answer (stale-while-revalidate), and Loading fades in only after 300ms (PM feedback at signoff).** The key names the endpoint and everything the request depends on (role, sort, id, email). Returning to a page renders its cached data at once while the poll refreshes it. Only a first visit can show Loading, and only when the answer takes more than 300ms. Nothing is persisted, so a reload starts fresh.
Why: Clicking in and out of buckets flashed "Loading" and late-appearing strips each time. Measured after the fix: the first visit to a bucket renders Loading in the DOM (hidden for 300ms), and every later visit and every return to the list renders without it.

## 2026-11-18: Issue 08, PM curation

**D-119 The move picker lists "Suggested" first: the 5 suggestions nearest the average embedding of the selected requests, leaving out the ones they're already in.** Below it, a title search covers every suggestion, and "New suggestion…" comes last. While the PM types a search, Suggested and the rest merge into one "Matching suggestions" list (found in dogfood). `GET /api/suggestions/nearest?request_ids=…` returns `{id, title}` only.
Why: The nearest suggestions show off the embeddings in the demo, and search covers what they miss. The PM asked for no scores or justification, so it reads as the app simply knowing (grilling Q1, Q13, Q14).

**D-120 There's no undo.** Each action confirms with a toast, and merge, the one action that destroys a suggestion, has a confirm step naming both suggestions.
Why: Undoing a merge would need history we don't keep, and the demo doesn't need it (Q2).

**D-121 [change: PRD] A suggestion is created only by moving requests into it: `POST /api/suggestions {id, title, request_ids}`.** `id` is generated by the client, so a repeat answers `200 {created: false}` and changes nothing. The new suggestion is `created_by = pm` and already reviewed. Moves take `request_ids[]`, and the detail page has row checkboxes plus a per-row Move.
Why: An empty suggestion would contradict "an emptied suggestion is deleted", and splitting a broad bucket means moving several requests at once (Q3, Q4).

**D-122 Move and merge set `assigned_by = pm` and keep the model's `match_reason`.** "Why it's here" shows "Placed by the PM." Any suggestion a move empties is deleted in the same transaction, and the response lists it in `deleted`. Merging when the source is already gone answers `200 {merged: false}`, a missing target 404, and merging a suggestion into itself 400.
Why: Set-to-target actions are safe to repeat, and the model's reason stays as history (Q5).

**D-123 Opening a suggestion posts `POST /api/suggestions/:id/review`, which sets `reviewed_at = coalesce(reviewed_at, now())`.** Every curation action sets it the same way. `GET` stays free of side effects.
Why: Only the first review matters, since it clears the New badge (Q6).

**D-124 Rename changes only the title (`PATCH /api/suggestions/:id {title?, status?}`, 1–200 characters after trimming), and nothing is re-embedded.** `description` stays unused. The PATCH answers the updated suggestion with its rank counts.
Why: Embeddings belong to requests, and the matcher reads the title as text, so a clearer title helps the next match with no other work (Q7).

**D-125 Joining the roadmap appends to its end, and leaving it, or being deleted, closes up the gap so positions stay 1..n.** `PUT /api/roadmap {ids}` sets the whole order and answers `409 roadmap_changed` unless `ids` is exactly the current roadmap. `/pm/roadmap` reorders with up/down buttons and is linked as "Roadmap (N)" from the list header. Passed suggestions stay matchable and listed.
Why: Sending the full order is idempotent and can't interleave. Up/down is enough for a demo-sized roadmap (Q8, Q9).

**D-126 Each detail row shows sender · org (or "personal email") · channel under the quote, and the date is the message's `received_at`.** The rows sort on the client by newest, oldest, sender or org.
Why: These were follow-ups from issues 06 and 07. Seeded requests no longer all read as today (Q10).

**D-127 When a move or merge removes the suggestion on screen, the view goes to `/pm` (after a move) or to the target (after a merge), with a toast naming what happened.**
Why: The page it was on no longer exists (Q11).

**D-128 Curation actions lock in a fixed order: a transaction-scoped advisory lock for the roadmap first, then the suggestion rows `FOR UPDATE` in id order.** The matcher's write locks its chosen suggestion `FOR SHARE`. If a PM action deleted that suggestion in the meantime, the matcher rebuilds its candidates and asks the model once more, and a second miss throws a retryable error.
Why: Without this, a merge racing a match would fail the message with a foreign-key error. The plan said to catch that error, but checking the row under `FOR SHARE` waits for the PM's transaction and avoids the error entirely. One lock order everywhere means two actions can't deadlock (Q12).

**D-129 Curation logic lives in `src/curation/` as plain functions over an `Executor`, and routes are thin PM-only wrappers.** Shared route helpers (`isUuid`, `jsonBody`, `uuidList`, `validation`, `notFound`) are in `src/api/http.ts`. Curation logs carry only ids, counts and outcomes, never titles.
Why: The same pattern as the pipeline stages, and titles can echo customer wording.

**D-130 `usePoll` returns `refresh()`, which polls immediately.** Views call it after an action, so counts update at once rather than at the next 2s tick.
Why: "Rank counts update immediately" is an acceptance criterion.

**D-131 The detail page always shows a selection bar above the requests. With nothing ticked it reads "Tick requests to move several at once" (found in dogfood).** Rename sits in the header rather than inside the `<h1>`, and while editing, a form replaces the heading.
Why: The bar appearing on the first tick pushed the list down under the cursor, and the button inside the heading made screen readers read "…deliveryRename".

**D-132 Every button shows a pointer and sinks a pixel when pressed. This is set in `Button` and the `Listbox` trigger, and checkboxes and radios get a pointer too (PM dogfood).**
Why: The PM found most buttons gave no hover or press feedback, which made the app feel unfinished.

**D-133 [change: PRD] Status is a `StatusPicker` dropdown (border and chevron, Roadmap in green) on both the detail page and each list row. On the detail page it has a visible "Status" label (PM dogfood).** Sales and Customer still see the plain tag on the list. From `md` up, `Table` no longer clips its overflow, so a dropdown in the last row isn't cut off.
Why: The PM couldn't tell that "Open" was clickable, and wanted to triage without opening each suggestion. It reuses `PATCH /api/suggestions/:id`, so the API is unchanged.

**D-134 Each detail row's sender line has three parts, each with an icon and a screen-reader label: the sender's name in bold, the org (or "No org (personal email address)"), and "Sent by email" or "Sent through the web form" (PM dogfood).** This replaces D-126's "sender · org · channel" text.
Why: The PM couldn't tell the name, the org and the email channel apart. "Personal email" and the "Email" channel read as the same thing.

**D-135 The merge confirm is a centred `ConfirmDialog` over the drawer, not a second step inside it (PM dogfood).** The drawer picks the target, then "Merge…" opens the dialog. Cancel or Escape closes only the dialog. The dialog is a sibling of the drawer, so its close event never reaches the drawer.
Why: The PM expects a destructive, can't-undo action to ask in a dialog.

## 2026-11-19: Issue 09, demo readiness

**D-136 The demo runs on the Docker Compose stack (`localhost:3000`) against the seeded `inbox`, and every live message goes in through the customer page (the form, or "Send as email instead" with its templates).** `docs/demo.md` holds the script.
Why: It's the stack a fresh clone gets, and the audience only ever sees the app, never curl.

**D-137 [change] Step 5's merge uses a live SMS ask ("Text me when a shipment is running late."). The model starts its own bucket, and the PM merges it into "Post real-time alerts to chat channels" and renames that "Real-time shipment alerts (chat or SMS)".** If the model files the ask under chat alerts instead, the script falls back to Move into a new suggestion. Issue 09's idea of merging "Export reports to spreadsheet format" with its neighbours is dropped.
Why: The spreadsheet bucket's nearest neighbour is PDF export. Merging those would undo the CSV-vs-PDF trap the eval checks for. The seed has no true duplicate pair, since clustering scored F1 1.0.

**D-138 Step 6 injects the fault with `FAULT_INJECT=extract docker compose up -d worker` and clears it with `docker compose up -d worker`, then the PM clicks Retry.** In rehearsal the message reached Needs attention after about 26s and 3 attempts.
Why: The fault is part of the script, not an accident, and restarting the worker is the only way to change its fault setting (D-064).

**D-139 Recovery plan: steps 1, 5 and 7 need no API (apart from step 5's SMS message). If the API is slow, talk through "Why it's here" on seeded buckets. If it's down, step 6 explains the real failure. The rehearsal GIF (`issue-09-demo-rehearsal.gif`, not in the repo) is the backup for steps 2–4.**
Why: A live model call is the demo's one external dependency.

**D-140 Pre-demo setup sends one throwaway message on a fresh `models` volume, then re-seeds. The worker doesn't warm the embedder at startup.**
Why: In rehearsal the first message after `docker compose down -v` took 26s, 23s of it downloading `bge-small`. Later messages took under 10s. A setup step fixes the demo without changing worker startup.

**D-141 The holdout set is 15 synthetic messages in `eval/holdout/`: 9 emails and 6 forms, 6 non-requests and 12 requests. It adds two clusters to the main set's (H01 driver mobile app, H02 two-factor authentication, which is a near-miss for SSO). The PM signed off the labels once, with no edits.** `pnpm eval --dataset main|holdout` picks the set. The results config records `dataset`, holdout files are named `…-holdout-<stage>.json`, and `eval:compare` reads files from before this as `main`.
Why: `match.v2` was tuned on the main set (D-098), so quality numbers need data the prompts never saw. A results file has to say which set it scored.

**D-142 Holdout results: with Haiku on both stages (×3 runs), missed and false requests are 0%, the count is 100% right, precision is 1.00, recall is 0.93 (0.80–1.00) and F1 is 0.96 (0.89–1.00), for about $0.005 a run. All-Sonnet (×1) scored 1.00 at about 6× the cost and 1.4× the latency. Production stays on Haiku. The demo quotes only holdout numbers.**
Why: The one miss was a defensible granularity call (two driver-app asks kept apart in one shuffle order), and precision held at 1.00. One Sonnet run doesn't show a real difference, so D-099 stands.

**D-143 The `tsx` scripts (`worker`, `dogfood`, `db:*`, `seed`, `eval`, `snapshot:export`) run with `--env-file-if-exists=.env`. A variable already set in the shell wins.** Inside containers, which have no `.env`, Node prints ".env not found. Continuing without it.", which is harmless.
Why: It closes issue 01's follow-up. The dev loop no longer needs variables exported by hand.

**D-144 `pnpm seed [inbox|dogfood]` defaults to `inbox` and refuses every other name. A fresh clone seeds with `docker compose run --rm web pnpm seed`, so the host needs no Node. The README has a "Run the demo" section.**
Why: It closes issue 08's follow-up (`pnpm db:reset dogfood && pnpm seed dogfood`), and it keeps the test and eval databases out of reach.

**D-145 [change] The simulated identity (Viewing as, Acting as) is kept per tab in sessionStorage. A tab with none takes the last choice from localStorage and pins it on first read (found in rehearsal).**
Why: localStorage is shared by every tab. Switching the customer tab to Customer silently made the PM tab poll as Customer and get 403s, while its picker still read PM. The demo needs both tabs side by side.

**D-146 Demo step 2 is sent as Priya Natarajan, who isn't in the webhooks bucket yet (found in rehearsal).**
Why: Ranking counts people. A customer already in the bucket adds a request without moving the people count or the rank, which falls flat on stage.

**D-147 The demo also ships as a playbook page, the [Inbox Demo Playbook](https://claude.ai/artifact/Hfi4v2FTAFtayAKbadMZo9), with its source in `docs/demo-playbook.html` and links from `docs/demo.md`, the README and HANDOFF (PM request at signoff).** It has a pre-flight checklist, Do/Say/Expect per step, copy buttons, numbers to quote, recovery and likely questions, and a step-at-a-time Live mode. Checklist ticks and the live step are remembered per browser only.
Why: The PM wants something to study beforehand and to drive from on the day, reachable from the repo at any time.

## 2026-11-19: Issue 10, sales/support view

**D-148 Sales and support read suggestions from their own route, `GET /api/sales/suggestions`, backed by `listSalesSuggestions` (`src/queries/sales.ts`), which copies an explicit allowlist of fields onto each row. The route answers `sales` and `pm` and refuses everyone else. Every PM route stays PM-only.**
Why: if sales shared `/api/suggestions` with fields stripped by role, a column added to the PM list later would leak unless someone remembered to strip it. With an allowlist, a new field has to be added on purpose. The PM sees everything anyway.

**D-149 [change] A sales row is `id`, `title`, `status`, `roadmapPosition`, `people`, `orgs` and `mentions`. `description` is left out, `votes` waits for issue 11, and `createdBy` and `reviewedAt` aren't exposed.** The issue's scope line is amended to match.
Why: nothing writes `suggestions.description`, so it's null for every suggestion. `createdBy` and `reviewedAt` drive the PM's "New" badge, which is the PM's own review workflow.

**D-150 Sales sees all three statuses (open, roadmap and passed) with the PM's labels and the same `SuggestionStatus` tag.**
Why: "Passed" lets sales tell a customer something isn't planned. Using the PM's words keeps both views consistent.

**D-151 The sales route takes `?sort=people|orgs|mentions|newest` (default people, the same as the PM list) and `?q=`, a case-insensitive title search on the server. `q` is trimmed, limited to 200 characters (400 beyond that) and matched with `%` and `_` taken literally. It filters `suggestions` only. `roadmap` is always the whole roadmap in the PM's order.** `listSuggestions` gained an optional `titleContains`.
Why: the issue asks for the API to be searchable. The roadmap section is a fixed reference that a search shouldn't empty.

**D-152 `/sales` shows **On the roadmap** (in the PM's order) above **All requests** (a search box, a Sort by dropdown, and People, Orgs and Mentions sort headers). Rows aren't links. It polls with `usePoll`, keyed on sort, search and role, and keeps the last answer on screen while a new search loads. The search waits 250ms after the last keystroke.**
- **No Newest column:** "Newest" lives in the dropdown only. Showing it as a column would need `createdAt` in the allowlist. (This one was decided mid-build.)
- **The bar:** `PeopleBar` is now exported from `suggestion-list.tsx` and shared with the sales view.

Why: a suggestion's detail is customers' words and contacts, which sales must not see. Polling lets the demo show a PM change landing in the sales tab live.

**D-153 Demo step 6 is "What sales and support see".** The Customer tab switches to Sales / support, shows the roadmap order the PM just set, searches `alerts`, points out that there are no quotes, names or emails, and switches back to Customer.
- **Renumbering:** the failure step is now 7 and the eval step 8. The demo is about 17 minutes.
- **Playbook:** updated to match, with a new question, "What can sales and support see?", and republished to the same URL.

Why: the issue merges before the demo. Using the Customer tab keeps the PM tab undisturbed, since identity is per tab (D-145).

**D-154 [change] The PM rehearses the full demo on :3000 as a separate task (planned for the night after this session). It's no longer part of issue 10. This issue's dogfood walked the new step 6 on `pnpm seed dogfood` data on :3001, with step 5's PM actions made first.**
Why: it was the PM's call. The new step's script text is checked by dogfood, and the rehearsal covers the live parts.

**D-155 [change] While a Viewing as switch is navigating, the page being left keeps the old role. `beginRoleSwitch` records the path being left. On that path, `useRole` returns the previous role and `usePoll` skips its ticks, until the switcher sees the new pathname (`endRoleSwitch`). The switcher itself reads `useSelectedRole`, which always gives the new choice (found by the PM while dogfooding).**
Why: the role is saved before navigation, so the old page polled as the new role and briefly showed the orange "This role can't see this page" (or "This page is for the Customer role") before the new page loaded. Holding the old role also stops the PM list swapping its status pickers for tags mid-switch.


## 2026-11-19: Issue 11, voting

**D-156 A vote is for an existing organization (found by searching name or domain) or for one person by exact email, with an optional name. A new email creates the person, and their org from the domain, the way ingest does (none for free-mail). A person vote also stores the person's org. Sales and the PM use the same picker.**
Why: a search over people would list contacts, which sales must never see (PRD Users). Organizations are companies, so listing them is fine, and someone who knows a customer's email can still +1 that person.

**D-157 [change: PRD] Votes fold into rank. A person vote adds to **people**, and to **orgs** as `coalesce(org, person)`. An org vote adds to **orgs** only. **Mentions** stays distinct messages. Each suggestion also gets a `votes` count. The rank query unions placed requests and votes before counting distinct values.**
Why: a customer asking on a call is demand, the same as an email. Counting distinct values means a customer who also emailed counts once. The separate `votes` number shows the PM where the demand came from.

**D-158 One vote per person per suggestion, and one org vote (with no person) per org per suggestion, using partial unique indexes. A repeat answers 200 with the existing vote and leaves its note alone. A vote for a customer who already emailed is stored and listed, and the counts dedupe it. An org vote and a vote for a person at that org are two votes and one org.**
Why: this meets the "counts once" criterion, makes repeating a cast safe, and keeps who was +1'd visible even when it doesn't change the rank.

**D-159 Votes follow curation. A merge moves the source's votes to the target. When the same customer voted on both, the source's vote is dropped. An action that empties a suggestion (a move, or creating a suggestion from its last requests) moves its votes to that action's target, in the same way. A move that doesn't empty the source leaves votes where they are. The vote FKs are `on delete restrict`.**
Why: D-121 deletes emptied suggestions, which would otherwise silently drop sales' votes. Restrict makes a missed path fail loudly instead.

**D-160 Sales and the PM both cast and remove votes (`cast_by_role` records which). Removing one twice is a no-op. The toast after a +1 offers Undo, and the PM can remove any vote with × on the detail page. Sales removes only through Undo.**
Why: a mis-click needs an undo. Sales has no per-vote list to remove from, since rows don't open (D-152).

**D-161 Sales sees a `votes` count on each row, plus `GET /api/sales/suggestions/:id/votes`, which returns `{id, label, castByRole}` only. The label is the org name, or "A customer" for a free-mail person. Notes, names and emails are PM-only.**
Why: sales needs to see who has already voted so it doesn't vote twice, but a note can name a contact. This follows D-148's allowlist pattern.

**D-162 The seed has 4 hand-written votes in `seed/votes.json`, keyed by suggestion title plus an org domain or a person's email. `pnpm seed` applies them after the snapshot in one transaction, and an unresolved key throws.**
- **Placement:** they sit on suggestions whose counts `docs/demo.md` doesn't quote, or on a customer who already emailed (Raj on spreadsheet export, to show the dedupe). A test checks that the quoted counts don't change.
- **Votes on the seeded suggestions:**
  - an org vote on bulk edit (via sales)
  - a free-mail person vote on the audit log (via sales)
  - the dedupe example, Raj on spreadsheet export (via sales)
  - a Quillmart org vote with a note on currencies (via PM)

Why: `snapshot:export` regenerates the snapshot from the eval, which casts no votes, so votes added there by hand would be lost. Titles and domains survive a re-export, and ids don't.

**D-163 Demo step 6 gains a beat. Sales gives SSO a +1 for Cobalt Couriers with a note, and the PM tab shows "+1 · Cobalt Couriers (via sales)". The demo is now about 18 minutes, and the playbook is updated to match.**
Why: it shows the issue's goal (a customer's voice from a call) in the step that already uses the sales view.

**D-164 API: `POST /api/suggestions/:id/votes` (`{orgId} | {email, name?}`, `note?` up to 500 characters; 201, 200, 404 or 400), `DELETE /api/votes/:id` (always 204), and `GET /api/orgs?q=` (up to 10, by name). The PM's `GET /api/suggestions/:id` gains `votes`. All of them answer pm and sales. A vote doesn't change `reviewed_at`, and any status can be voted on.**
Why: these follow the existing route conventions. A sales vote isn't the PM reviewing the suggestion, so it shouldn't clear "New".

**D-165 UI:**
- **Sales:** the tables gain a "+1s" column (not sortable) and a "+1" button on each row.
- **PM list:** gains a "+1s" column.
- **PM detail:** gains "+1 for a customer" next to Merge, a "+1s from sales and the PM" section above the requests, and a count of +1s in the header line.
- **Shared:** one `VoteDrawer` (`src/ui/votes`). `Toast` gained an optional action.

Why: the drawer is the "small dialog" issue 10 asked for. One component keeps both roles identical.

**D-166 A vote for an email that's already known keeps that person's stored name and org. It doesn't apply ingest's "latest name wins" (found mid-build).**
Why: a name that sales types shouldn't rename a customer whose name came from their own email.

**D-167 A toast with an action (Undo) stays 10 seconds. Other toasts stay 5 (found in dogfood).**
Why: in dogfood, the first Undo click landed after the 5-second toast had already gone.

**D-168 `next.config.ts` pins `turbopack.root` to the repo (found in dogfood).**
Why: `next dev` reloaded in an endless loop, every time it started. The same code run from a folder outside the home directory didn't, and pinning the root stopped it. It also cleared Next's warning about the stray `~/pnpm-lock.yaml`. This is probably the "once" loop from issue 10's dogfood too.

**D-169 The README and docs link to `docs/demo-playbook.html`, not the claude.ai artifact (PM request before the review).** This replaces D-147's link.
Why: the artifact is private to the PM's account, so nobody else could open the link. The file opens in any browser from a clone. The PM may keep the artifact as a personal copy, but the file is the source.

**D-170 A missing Claude credential fails as `auth`, not retryable `internal` (found in a fresh-clone test).**
Why: with no key, token or profile, the SDK throws a plain `Error` before sending anything, so `classifyError` called it `internal` and retried it three times before Needs attention said "Something went wrong in the pipeline". Only the error's message identifies it, so `classifyError` matches that message as SDK 1.10.0 words it. If an SDK bump rewords it, a missing key goes back to `internal`, and the test row in `errors.test.ts` shows the expected wording.

**D-171 [change] The demo is cut from 8 steps (about 18 minutes) to 6 (about 9) for the review. The thank-you send folds into step 3 as a pointer to the no-request line. Only SSO goes on the roadmap, and sales doesn't search. Quality is quoted from the table, with the compare command (now run in the container) kept for questions. The failure-and-Retry step becomes a spare outside the main run (PM request).**
Why: the full script was too long for the review slot. The cuts keep each capability the review needs to see (paraphrase matching, email cleanup, PM curation, the sales view and the quality numbers), and drop repeats and waits. The failure path stays ready as the spare, since it's also the fallback if the API fails. The demo's quoted counts are unchanged, so `src/seed/votes.test.ts` still covers them.

**D-172 The worker checks for a Claude credential at startup. With none, it logs `claudeCredential: 'none'` and `[worker] no Claude credential` with the fix, and keeps running (PM choice).**
Why: in the fresh-clone test, a missing key was silent. Compose passes an empty value, and the worker logged `claudeCredential: 'profile'` because that only meant "let the SDK look". It now asks the SDK's own lookup (`defaultCredentials`, which sends no request). It keeps running rather than exiting, so each message still fails visibly in Needs attention as `auth` and Retry works once a key is set. An exited worker would leave messages in Processing with nothing in the app to say why.
