# Handoff

Read this first every session, and update it at the end. `/finish-issue` does the update. Keep it current: delete lines that have gone stale rather than piling more on top.

## Next up

**Issue 08 is in review** and waits for the PM's signoff. After it merges, **issue 09: demo readiness** (`docs/issues/09-demo-readiness.md`) is next. Start it with `/next-issue`.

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
| 08 | PM curation | in-review | `issue/08-pm-curation` |
| 09 | Demo readiness | todo | |
| 10 | *Stretch:* Sales/support view | todo | |
| 11 | *Stretch:* Voting | todo | |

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
| `pnpm eval [--stage extract\|match\|all] [--runs N] [--extract-model M] [--match-model M] [--effort E] [--extract-effort E] [--prompt extract.v1,match.v2] [--max-cost USD] [--seed N]` | Run the eval on `inbox_eval` with real API calls (it needs the credential exported). Writes `eval/results/<ts>-<stage>.json` and prints a summary. Exits 2 if the cost ceiling stopped it |
| `pnpm eval:compare <a.json> <b.json>` | Diff the metrics and config of two results files |
| `pnpm snapshot:export` | Write `inbox_eval` (after a `--stage all` run) to `seed/snapshot.json` |
| `pnpm seed` | Reset `inbox` from `seed/snapshot.json`, with dates moved to now and no API calls |

Environment variables (see `.env.example`):
- `DATABASE_URL`.
- A Claude credential, used in this order: `ANTHROPIC_API_KEY`, then `ANTHROPIC_AUTH_TOKEN` (an OAuth bearer token), then an `ant auth login` profile (D-046).
- `MODEL_CACHE_DIR` (default `.cache/models`).
- `FAULT_INJECT=<extract|embed|match>[:<error code>]` makes that stage fail. The code defaults to `model_unavailable`, a bad value stops the worker at startup, and you clear it by restarting the worker without it.
- `EMBED_REAL=1` runs the real-model embedder test.

Next.js reads `.env`, but `pnpm worker`, `pnpm dogfood` and the `db:*` scripts don't yet (issue 09). Export the variables, or run `set -a && . ./.env && set +a` before `pnpm dogfood`.

## Gotchas

- `inbox` holds the seeded demo data. Tests use `inbox_test`, dogfooding uses `inbox_dogfood`, and the eval uses `inbox_eval`.
- The first embedding call downloads the `bge-small` model (about 130 MB) into `MODEL_CACHE_DIR` (a docker volume in compose, `.cache/models` locally, which is gitignored).
- `pnpm worker` makes real Haiku calls for both extraction and matching (`match.v2`, D-099). There are no pass-through stages any more (D-040, D-088). Without a credential, messages fail on the first attempt as `auth` and show in Needs attention.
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
- `match.v2` was tuned on the eval set, so treat its F1 of 1.0 as optimistic until a holdout set exists (issue 09).
- `pnpm eval` and `pnpm seed` don't read `.env`. Run `set -a && . ./.env && set +a` first.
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
- To dogfood curation with realistic data, `inbox_dogfood` needs the seed loaded, and `pnpm seed` only targets `inbox` until issue 09. A one-off script calling `loadSnapshot(createDb(databaseUrlFor("inbox_dogfood")).db, snapshot)` works.
- Killing the worker that `pnpm dogfood` started stops web too. For a no-worker test, use `pnpm dogfood --no-worker`.

## Last session

**2026-11-18, issue 08: PM curation** (in review on `issue/08-pm-curation`).
- **Grilling:** Q1–Q14, recorded as D-119 to D-131 (D-132 to D-135 came from the PM's dogfood). The move picker shows the nearest suggestions by embedding with no scores (the PM's call), creating happens only through a move, there's no undo, and the roadmap is reordered with up/down.
- **Built:**
  - `src/curation/` with move, create, merge, rename/status, review and roadmap order, each one transaction under one lock order.
  - Thin PM-only routes, plus `GET /api/suggestions/nearest` and `/api/roadmap`.
  - A matcher retry when the PM deletes its chosen suggestion mid-match.
  - The detail page's actions, the move and merge drawers, and `/pm/roadmap`.
- **Tests:** 309 pass.
- **Dogfood:** 19 of 19, with 4 UI fixes (duplicate drawer keys, rename inside the heading, picker search grouping, selection-bar layout shift). The recording is `issue-08-pm-curation.gif`.
- **PM's own dogfood:** all 12 steps work. Four UX changes followed (D-132 to D-135): button press feedback, a status dropdown on the list and detail page, a labelled sender line, and the merge confirm as a dialog. The base components gained `ConfirmDialog`, and `Listbox` gained `compact` and `tone`.
- **Follow-ups filed in 09:** `pnpm seed dogfood`, and the narrow seed titles for demo step 5.
