# Feedback Inbox

Finds the product requests in customer email and feedback-form messages, groups duplicates, and ranks them for the PM.

- An LLM extracts each request from incoming messages, skipping thank-yous, invoices and support chatter.
- Local embeddings find similar existing requests, and an LLM decides whether the new request joins one of those buckets or starts a new one.
- The PM sees suggestions ranked by how many people and organizations asked, and can move, merge, rename and roadmap them.

![The PM view on the seeded demo inbox: 13 suggestions from 41 requests, ranked by people](docs/images/pm-view.png)

## Reviewing this repo

- **Write-up:** [WRITEUP.pdf](WRITEUP.pdf), one page.
- **Session logs:** [feedback-inbox-session-logs.zip](https://drive.google.com/file/d/1cUalw4s3CCPHUypyg1x8yc2rlkVHMzxm/view?usp=sharing) on Google Drive (about 27 MB). It holds the raw Claude Code transcript of every session, in order, with a `README.md` index that maps each session to its issue.
- **[Architecture](docs/architecture.html)** is a one-page diagram to open before reading code: the system, a message's path from form or email to rank (with the failure and retry path), and a suggestion's life through PM curation, the sales view and +1s. Open it from your clone (`open docs/architecture.html` on macOS).
- **The original plan** is [`notes.md`](notes.md), with the brief in [`docs/brief.md`](docs/brief.md). Both are unchanged. Every departure from the plan is an entry marked **[change]** in [`docs/decisions.md`](docs/decisions.md), with the reason (`grep -n "\[change\]" docs/decisions.md`). Entries marked **[change: PRD]** depart from [`docs/prd.md`](docs/prd.md).
- **Quality, on the 15-message holdout set:** 0% missed requests, 0% false requests, grouping precision 1.00 and F1 0.96 (0.89–1.00), with Haiku on both stages over 3 runs, at about $0.005 a run. The caveat: the set is small and synthetic, written for this project and labeled by its PM. The prompts were never tuned on it, but the numbers show the pipeline works, not how it would do on real customer email. Details are in [`docs/demo.md`](docs/demo.md#quality-numbers) and D-142.
- **Rerunning the eval** needs Node 22.12+, pnpm and an exported `ANTHROPIC_API_KEY`: `pnpm install`, `docker compose up -d db`, `pnpm db:reset eval`, then `pnpm eval --dataset holdout --runs 3`. It makes real API calls and writes `eval/results/<ts>-holdout-all.json`. Compare against the committed run with `pnpm eval:compare <old> <new>`. The flags are in [`docs/HANDOFF.md`](docs/HANDOFF.md#how-to-run).
- **[`docs/artifacts/`](docs/artifacts/README.md)** holds copies of the pages made during the build: a code walkthrough per issue, the PM's sign-off of the eval answer keys, a dogfood checklist and the design mockup.
- **The workflow** lives in [`.claude/skills/`](.claude/skills/). Each issue in [`docs/issues/`](docs/issues/) ran [`next-issue`](.claude/skills/next-issue/SKILL.md) (branch, grill, agree tests, build test-first), then [`dogfood`](.claude/skills/dogfood/SKILL.md) (click through the change in Chrome against its own database), then [`finish-issue`](.claude/skills/finish-issue/SKILL.md) (checks, decisions log, handoff, walkthrough, merge after sign-off). [`CLAUDE.md`](CLAUDE.md) holds the rules every session followed, and [`docs/HANDOFF.md`](docs/HANDOFF.md) carries state between sessions.

## Run the demo

You need Docker and a Claude API key. Node isn't required on the host.

```sh
cp .env.example .env                    # then set ANTHROPIC_API_KEY in .env
docker compose up --build -d            # db, migrations, web on :3000, worker
docker compose run --rm web pnpm seed   # load the seeded demo inbox (no API calls)
```

If `docker compose logs worker` shows `[worker] no Claude credential`, the key didn't reach compose: set it in `.env` and run `docker compose up -d worker`.

Open [localhost:3000/pm](http://localhost:3000/pm) and follow [`docs/demo.md`](docs/demo.md), or the [demo playbook](docs/demo-playbook.html), which is the same script as a page with a step-by-step live mode. Open it in a browser from your clone (`open docs/demo-playbook.html` on macOS).

## Developing

The dev loop, tests, the eval and the other databases need Node 22.12 or later and pnpm (`pnpm install`). Commands and gotchas are in [`docs/HANDOFF.md`](docs/HANDOFF.md#how-to-run).

## Docs

- [`docs/prd.md`](docs/prd.md): what it does, how it works, how quality is measured, and what's out of scope
- [`docs/decisions.md`](docs/decisions.md): the decisions log and the reasons behind each decision
- [`docs/issues/`](docs/issues/): the delivery plan, one slice per issue
- [`docs/artifacts/`](docs/artifacts/README.md): copies of the build pages: each issue's code walkthrough, the signed-off answer-key reviews, the issue 08 dogfood and the design mockup
