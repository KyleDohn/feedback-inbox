# Feedback Inbox

Finds the product requests in customer email and feedback-form messages, groups duplicates, and ranks them for the PM.

- An LLM extracts each request from incoming messages, skipping thank-yous, invoices and support chatter.
- Local embeddings find similar existing requests, and an LLM decides whether the new request joins one of those buckets or starts a new one.
- The PM sees suggestions ranked by how many people and organizations asked, and can move, merge, rename and roadmap them.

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
