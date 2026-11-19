# Handoff

Read this first every session, and update it at the end. `/finish-issue` does the update. Keep it current: delete lines that have gone stale rather than piling more on top.

## Next up

**Issue 11 is merged, so every planned issue is done.** Next:
- **The PM rehearses the demo** on :3000 from a fresh seed (`docker compose run --rm web pnpm seed`). Follow `docs/demo.md` or the [demo playbook](demo-playbook.html). The script is now 6 steps in about 9 minutes, with the failure-and-Retry step kept as a spare (D-171). Rehearse steps 4 to 6 and the spare at least.
- **Rebuild the image first.** The compose image has to be rebuilt (`docker compose up --build -d`) so it picks up the `votes` migration and `seed/votes.json`.

## Issue status

The status table lives only here. Values are `todo`, `in-progress`, `in-review` (waiting for signoff) and `done`.

| # | Issue | Status | Branch |
|---|---|---|---|
| 01 | Walking skeleton | done | `issue/01-walking-skeleton` |
| 02 | Real extraction and embeddings | done | `issue/02-real-extraction` |
| 03 | Failures, retries, Needs attention | done | `issue/03-failures-and-retries` |
| 04 | Email ingestion | done | `issue/04-email-ingestion` |
| 05 | Matching and ranking | done | `issue/05-matching` |
| 06 | Eval harness and seed data | done | `issue/06-eval-and-seed` |
| 07 | Design system and theme | done | `issue/07-design-system` |
| 08 | PM curation | done | `issue/08-pm-curation` |
| 09 | Demo readiness | done | `issue/09-demo-readiness` |
| 10 | *Stretch:* Sales/support view | done | `issue/10-sales-support-view` |
| 11 | *Stretch:* Voting | done | `issue/11-voting` |

The must-haves are 01–06. If time runs short, cut voting first, then the sales view, then roadmap ordering.

## How to run

`package.json` is authoritative.

| Command | What it does |
|---|---|
| `docker compose up --build` | The full stack against `inbox`: db, a one-shot `migrate`, web on :3000, worker |
| `docker compose up -d db`, then `pnpm dev` and `pnpm worker` | Dev loop with hot reload (`DATABASE_URL` must point at `localhost:5433/inbox`) |
| `pnpm dogfood` | Migrates `inbox_dogfood`, then runs web on :3001 and the worker against it |
| `pnpm dogfood --no-worker` | Web only. Run the worker separately (`DATABASE_URL=postgres://inbox:inbox@localhost:5433/inbox_dogfood pnpm worker`) to restart it, kill it or give it a fault |
| `pnpm db:reset <inbox\|dogfood\|test\|eval>` | Drop, recreate and migrate one database (Drizzle schema plus pg-boss queues) |
| `pnpm db:migrate [db]` | Migrate `DATABASE_URL`, or the named database |
| `pnpm db:generate` | Generate a Drizzle migration from `src/db/schema.ts` |
| `pnpm test` | Vitest against `inbox_test` (global setup migrates it, and each test truncates it) |
| `pnpm check` | Typecheck, lint and test |
| `curl -H 'content-type: message/rfc822' --data-binary @fixtures/email/single-ask.eml localhost:3001/api/inbound/email` | Post a synthetic email to the webhook (dogfood port). The fixtures live in `fixtures/email/` |
| `pnpm eval [--dataset main\|holdout] [--stage extract\|match\|all] [--runs N] [--extract-model M] [--match-model M] [--effort E] [--extract-effort E] [--prompt extract.v1,match.v2] [--max-cost USD] [--seed N]` | Run the eval on `inbox_eval` with real API calls (it needs the credential exported). Writes `eval/results/<ts>-<stage>.json` and prints a summary. Exits 2 if the cost ceiling stopped it |
| `pnpm eval:compare <a.json> <b.json>` | Diff the metrics and config of two results files |
| `pnpm snapshot:export` | Write `inbox_eval` (after a `--stage all` run) to `seed/snapshot.json` |
| `pnpm seed [inbox\|dogfood]` | Reset `inbox` (the default) or `inbox_dogfood` from `seed/snapshot.json`, then add the hand-written votes in `seed/votes.json`. Dates move to now, and it makes no API calls. Under compose: `docker compose run --rm web pnpm seed` |

Environment variables (see `.env.example`):
- `DATABASE_URL`.
- A Claude credential, used in this order: `ANTHROPIC_API_KEY`, then `ANTHROPIC_AUTH_TOKEN` (an OAuth bearer token), then an `ant auth login` profile (D-046).
- `MODEL_CACHE_DIR` (default `.cache/models`).
- `FAULT_INJECT=<extract|embed|match>[:<error code>]` makes that stage fail. The code defaults to `model_unavailable`, a bad value stops the worker at startup, and you clear it by restarting the worker without it.
- `EMBED_REAL=1` runs the real-model embedder test.

Next.js and every `tsx` script (`worker`, `dogfood`, `db:*`, `seed`, `eval`, `snapshot:export`) read `.env`. A variable already set in the shell wins over the file.

## Gotchas

- `inbox` holds the seeded demo data. Tests use `inbox_test`, dogfooding uses `inbox_dogfood`, and the eval uses `inbox_eval`.
- The first embedding call downloads the `bge-small` model (about 130 MB) into `MODEL_CACHE_DIR` (a docker volume in compose, `.cache/models` locally, which is gitignored).
- `pnpm worker` makes real Haiku calls for both extraction and matching (`match.v2`, D-099). There are no pass-through stages any more (D-040, D-088). Without a credential, messages fail on the first attempt as `auth` and show in Needs attention. The no-credential case is matched on the SDK's error message, so check it after an SDK bump (D-170). The worker also checks at startup: with no key, token or profile, its log says `claudeCredential: 'none'` and `[worker] no Claude credential`, and it keeps running (D-172).
- The first message into an empty inbox never calls the matcher (D-074), so `FAULT_INJECT=match` only takes effect once a suggestion exists.
- An `ANTHROPIC_AUTH_TOKEN` is short-lived and isn't refreshed. For long runs, use an API key or an `ant auth login` profile.
- Don't use a Claude subscription token (`claude setup-token`) for the app (D-046).
- `runExtract` skips messages past extraction, including a `failed` message that already has requests (D-050, D-053). To re-extract a message on purpose, delete its requests and set it back to `received`. To recover a failed message, use Retry (`POST /api/messages/:id/retry` as the PM).
- `scripts/dogfood.ts` stops web and worker together. Use `pnpm dogfood --no-worker` to manage the worker separately.
- **Postgres is on host port 5433**, not 5432. A local Homebrew Postgres on 5432 answers instead and fails with `role "inbox" does not exist`.
- Don't run smoke tests against `inbox`. Use `inbox_dogfood` (`pnpm dogfood`) and leave `inbox` for the seed.
- pg-boss ignores `singletonKey` on `standard` queues. Stage queues must be created with `policy: "exclusive"` (`ensureQueues`, D-027).
- `ensureQueues` rewrites the stage queues' retry policy every time a worker starts (D-064). The test worker sets a 1s delay on `inbox_test`, so don't copy the test options into `main.ts`.
- A killed worker's job retries about 20s after the worker restarts, once its heartbeat lapses (D-058). If the last attempt is the one that dies, the message ends `failed`/`stalled`.
- Retry backoff is 5–10s and then 10–20s. Restarting the worker while a job waits to retry swaps in the new worker's fault setting.
- The project is pinned to ESLint 9 and TypeScript 6.0 (D-033). Don't bump them until `eslint-config-next` and `typescript-eslint` support the newer versions.
- An email's `raw_body` is the whole `.eml`, with headers and the quoted thread. Show `subject` or `clean_body` to people, never `raw_body` (D-072).
- `mailparser` and `email-reply-parser` are pinned exactly (D-073). Bump them deliberately, to a version that's at least a week old.
- Signatures are stripped when they start with a sign-off line (D-068) or with the sender's display name (D-097). A signature that starts with anything else still gets through.
- For a dynamic page (`[id]`), read `params` in a server `page.tsx` and pass them to a client view. A client page that calls `use(params)` made every `/pm` page reload in a loop under `next dev` (D-087).
- Prompts are versioned files in `src/pipeline/prompts/` (`extract.v1`, `match.v2`), registered in `index.ts`. Once an eval has run on one, wording changes go in a new version.
- To stop a worker started with `pnpm worker`, kill its PIDs. `pkill -f "tsx src/worker/main.ts"` doesn't match: the process runs as `node …/tsx/dist/cli.mjs src/worker/main.ts`.
- The eval's `--stage match` writes gold requests (`model_id = 'gold'`) into `inbox_eval`, and `snapshot:export` refuses them. Run `--stage all` again before exporting a new seed.
- Eval results files contain model output. That's allowed only because the eval data is synthetic (D-094). Never point `pnpm eval` at real messages.
- `match.v2` was tuned on the main eval set, so quote quality from the holdout set (`pnpm eval --dataset holdout`, F1 0.96 with Haiku). Never tune prompts on `eval/holdout`, or it stops being a holdout.
- `next build` and `next dev` rewrite `tsconfig.json` (formatting and type include paths). That's expected, so commit it.
- **Styling.** Use the components in `src/ui/components` and the token utilities from `src/app/globals.css` (`bg-surface`, `text-muted`, `border-rule`, `text-attention` and the rest). Tailwind's default palette and type scale are switched off, so `text-gray-500` doesn't exist and the text sizes are `xs`, `sm`, `md`, `base`, `quote`, `lg` and `xl` only. Lint rejects `style={...}` and arbitrary hex or px class values (D-105). For a dynamic size, use an SVG attribute, as the people bar does.
- Set customer-written text (quotes, previews, bodies) with `CustomerWords`, so it renders in the serif (D-103).
- The theme lives in localStorage as `inbox.theme` (`system`, `light` or `dark`). The `<head>` script is `applyStoredTheme` serialized with `toString()`, so keep that function self-contained (D-106).
- Use `Listbox` for any dropdown (`inline` sizes it to its content, `icon` makes an icon-only menu). There's no native `Select` component any more (D-115).
- The customer page's sample customers are hard-coded in `src/ui/customer/personas.ts` from `seed/snapshot.json`. If the seed's people change, update that list (D-117).
- `usePoll(key, load)` caches by `key`, so the key must name everything the request depends on (endpoint, role, sort, id, email). Two widgets on the same endpoint share one key (D-118).
- `usePoll` returns `forbidden` on a 403 and rewords network failures. Show `error` with `ErrorState` and keep the stale `data` on screen (D-114). Call its `refresh()` after an action so counts update at once (D-130).
- **Curation locking.** Curation actions in `src/curation/curation.ts` take the roadmap advisory lock first, then suggestion rows `FOR UPDATE` in id order (`lockSuggestions`). Keep that order in any new action, or two actions can deadlock (D-128).
- The matcher writes a request only after locking its chosen suggestion `FOR SHARE`. If a PM action deleted it, the matcher asks the model once more. Don't drop that check, or a merge racing a match fails the message with a foreign-key error.
- Suggestions are created only by moving requests into them (`POST /api/suggestions` with a client UUID). Don't add a way to create an empty one, since emptied suggestions are deleted (D-121).
- To dogfood curation with realistic data, run `pnpm seed dogfood` (it resets `inbox_dogfood`).
- Killing the worker that `pnpm dogfood` started stops web too. For a no-worker test, use `pnpm dogfood --no-worker`.
- In pages, read the role with `useRole`, never `useSelectedRole`. During a Viewing as switch, `useRole` keeps the old role on the page being left, so it doesn't flash a 403 error (D-155). Only the switcher uses `useSelectedRole`.
- The simulated identity (Viewing as, Acting as) is per tab, in sessionStorage. A new tab takes the last choice made in any tab (D-145). Browser automation can open a tab with separate storage, so in dogfood, open new tabs by cmd-clicking a link.
- Don't run `docker compose down -v` before a demo, because it deletes the `models` volume and the first message then spends about 23s downloading the embedder. `docs/demo.md` has a warm-up step.
- Inside containers, every `tsx` script prints ".env not found. Continuing without it." That's expected, because the image has no `.env` and compose passes the variables in.
- Never tune prompts on `eval/holdout`. Its numbers are the ones the demo quotes.
- **Sales scope.** Sales reads only `GET /api/sales/suggestions`, which copies an allowlist of fields (`src/queries/sales.ts`, D-148). To show sales something new, add it to that allowlist and to the shape test in `src/app/api/sales/sales-routes.test.ts`. Never open a PM route to `sales`.
- `next.config.ts` pins `turbopack.root` to the repo (D-168). Without it, a stray `~/pnpm-lock.yaml` sent `next dev` into an endless full-reload loop ("[HMR] connected" then a reload, over and over). Keep the pin.
- **Votes (issue 11).**
  - Every write path that deletes a suggestion must move its votes first (`moveVotes` in `src/curation/curation.ts`). The FKs restrict deletes, so a missed path fails with a foreign-key error rather than losing votes (D-159).
  - Sales sees votes only through `listSalesVoters` and the `votes` count (D-161). Never send it a vote's note, name or email.
  - `seed/votes.json` is keyed by suggestion title. If a new snapshot renames a suggestion, `pnpm seed` throws, so update the file (D-162). Keep the seeded votes away from the counts `docs/demo.md` quotes. `src/seed/votes.test.ts` checks this.
- The demo playbook, `docs/demo-playbook.html`, duplicates `docs/demo.md`. When the script changes, update both. The docs link to the file, not to a claude.ai artifact, because an artifact is private to its owner (D-169).

## Last session

**2026-11-19, issue 11: voting** (merged to `main`).
- **Grilling:** Q1 to Q12, recorded as D-156 to D-165. Votes are for an org (by search) or a person (by exact email). They fold into people and orgs as distinct counts, and they follow merges and moves that empty a suggestion. Sales sees only org labels. Undo lives in the toast. The seed has 4 votes.
- **Built:**
  - The `votes` table, and rank computed over a union of requests and votes.
  - The vote, org search and sales voter routes.
  - The +1 drawer, used in the sales view and on the PM detail page.
  - `seed/votes.json`, and a +1 beat in demo step 6 (the playbook file is updated).
- **Tests:** 369 pass (39 new).
- **Dogfood:** 12 of 12. Two things were fixed: the Undo toast was too short (D-167), and the `next dev` reload loop came from the Turbopack root (D-168). The GIF is `issue-11-voting.gif`.
