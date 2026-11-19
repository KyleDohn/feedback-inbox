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
- **From 09 (dogfood):** check the identity fallback with site storage blocked (private mode, or cookies blocked for localhost). It can't be automated in Chrome.
- **From 08:** demo step 5 (PM fixes) can use the seed's narrow titles. For example, rename "Send webhooks on shipment delivery", and merge "Export reports to spreadsheet format" with its near neighbours.

## Plan

Agreed in grilling on 2026-11-18.

**Demo (`docs/demo.md`)**
- It runs from `docker compose up` on :3000 against `inbox`. Every live message goes in through the customer page (the form, or "Send as email instead" with its templates), never curl, so the audience only sees the app.
- Step 2 types a paraphrased webhook ask in the form: *"Could your system call a URL on our side whenever a delivery is completed? We want our ERP to update itself."* It should join "Send webhooks on shipment delivery" without sharing that bucket's wording.
- Step 3 uses the "Several asks, signature and quoted thread" template (dark mode plus Okta SSO). Step 4 uses the "Thank-you" template, which only moves the no-request count.
- Step 5 sends *"Text me when a shipment is running late."* The model should start a new SMS bucket. The PM merges it into "Post real-time alerts to chat channels", renames that bucket "Real-time shipment alerts (chat or SMS)", then adds Webhooks and SSO to the roadmap and reorders them. Fallback: if the model puts the SMS ask into the chat bucket, open "Why it's here" and move the request out instead. The issue's own idea, merging spreadsheet export with its neighbours, would merge CSV with PDF, which is a deliberate eval trap.
- Step 6 runs `FAULT_INJECT=extract docker compose up -d worker`, sends a message, and watches it reach Needs attention. Then `docker compose up -d worker` clears the fault and the PM clicks Retry.
- Step 7 runs `pnpm eval:compare` on two results files made beforehand, the main set against the holdout. It quotes only the holdout numbers, because the prompts were tuned on the main set. Nothing in the eval runs live.
- Recovery: steps 1, 5 and 7 need no API (apart from step 5's SMS message). If the API is slow, talk through "Why it's here" on the seeded buckets while it polls. If it's down, failures land in Needs attention, so step 6 explains them. The rehearsal GIF of steps 2–4 is the backup.

**Holdout set.** 15 new synthetic messages in `eval/holdout/`, in the same format and with the same signoff gate as `eval/dataset`:
- about 9 emails and 6 forms
- about 40% non-requests
- paraphrases of existing clusters, plus 2 new clusters
- traps

`pnpm eval --dataset holdout` picks the set. The PM reviews the gold labels once through an artifact before any scoring, and never during the demo. Runs: all-Haiku ×3 and all-Sonnet ×1, each capped at `--max-cost 5`. The holdout results also settle D-099's saturated comparison.

**Scripts**
- `worker`, `dogfood`, `db:*`, `seed`, `eval` and `snapshot:export` run under `tsx --env-file-if-exists=.env`. Variables already set in the shell still win. The "export first" gotchas go.
- `pnpm seed [inbox|dogfood]` defaults to `inbox` and rejects any other name, so it can't touch test or eval.

**Fresh clone.** The README gets a "Run the demo" section:
1. `cp .env.example .env` and add a key.
2. `docker compose up --build -d`.
3. `docker compose run --rm web pnpm seed`. The image already has tsx and the snapshot, so the host needs no Node.
4. Open `:3000/pm` and follow `docs/demo.md`.

**Rehearsal.** Claude runs the full script in Chrome from `docker compose down -v`, wiping the model volume too so the first-download delay shows up. Claude fixes what breaks, records the GIF and re-seeds `inbox`. The PM then does their own run-through at signoff.

## Dogfood

The UI change in this issue is that the simulated identity (Viewing as and Acting as) is now kept per tab. The full demo rehearsal (steps 1–7) ran separately against `inbox` on :3000.

- [x] **Pass.** Happy: a PM tab and a Customer tab side by side. Switching the second tab to Customer leaves the first polling as PM. Its API calls all return 200. Before the fix, the rehearsal hit this as a bug (commit "fix: keep the simulated identity per tab").
- [x] **Pass.** Happy: a new tab starts with the role chosen most recently in any tab. Checked with a tab opened by cmd-click. A tab created by the automation tool used separate site storage, so it wasn't a valid test.
- [x] **Pass.** Happy: reloading a tab keeps that tab's own role, even after another tab changed role.
- [x] **Pass.** Happy: two Customer tabs acting as different customers each send as their own customer and list their own submissions. The database shows the right sender.
- [x] **Pass.** Bad input: a Customer tab opening `/pm` shows the role message and no data.
- [x] **Deferred.** Bad input: storage unavailable (private mode). The identity falls back to memory for the page. Chrome automation can't block site storage. The new sessionStorage calls sit inside the same try/catch and in-memory fallback as before. Added to the follow-ups.
- [x] **Pass.** Failure: with the worker stopped, a customer's message stays Received in their tab while the PM tab keeps working. After a restart it finishes in about 9s.

The recording is `issue-09-per-tab-identity.gif`.

## Outcome

**Shipped**
- **`docs/demo.md`:** the 7-step script, with exact messages, personas and expected counts, a pre-demo setup, the fault-injection commands and a recovery table. Rehearsed from `docker compose down -v`, then up, then seed: steps 1–6 were observed as written, and step 7 ran on the holdout results.
- **Holdout set:** `eval/holdout` (15 messages, signed off by the PM with no edits) and `pnpm eval --dataset holdout`. Haiku ×3 scored F1 0.96 (0.89–1.00) with precision 1.00 and perfect extraction. Sonnet ×1 scored 1.00 at about 6× the cost, so Haiku stays (D-142).
- **Scripts:** the `tsx` scripts read `.env`, `pnpm seed [inbox|dogfood]` added a dogfood target, and seeding works inside compose (`docker compose run --rm web pnpm seed`).
- **README:** a "Run the demo" section that needs only Docker and an API key.
- **Demo playbook** (https://claude.ai/artifact/Hfi4v2FTAFtayAKbadMZo9): the script as a study and live page, requested by the PM at signoff. Its source is `docs/demo-playbook.html` (D-147).
- **Fix from the rehearsal:** the simulated identity is kept per tab, so the PM and Customer tabs can sit side by side (D-145).
- **Tests:** 315 pass. New: the holdout load check, the results `dataset`, `eval:compare` reading old files as main, and `seedTarget`.

**Deviations from the plan**
- Step 5 merges a live SMS ask rather than the issue's spreadsheet-export merge, which would have merged CSV with PDF (D-137).
- Step 2 is sent as Priya rather than Elena, so the people count and rank move (D-146).
- Pre-demo setup warms the embedding model with a throwaway message. The worker still loads it lazily (D-140).
- The rehearsal GIF is kept outside the repo (Downloads), like the dogfood recordings.

**Follow-ups**
- Check the identity fallback with site storage blocked (private mode). Chrome automation can't do it (dogfood item 6).
- In the containers, Node prints ".env not found. Continuing without it." on every `tsx` script. It's harmless. Silence it if it bothers anyone during a demo.
- The "Feedback Inbox" home link always goes to `/pm`, whatever the role. This was seen in dogfood, predates this issue and was left alone.
