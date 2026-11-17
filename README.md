# Feedback Inbox

Finds the product requests in customer email and feedback-form messages, groups duplicates, and ranks them for the PM.

- An LLM extracts each request from incoming messages, skipping thank-yous, invoices and support chatter.
- Local embeddings find similar existing requests, and an LLM decides whether the new request joins one of those buckets or starts a new one.
- The PM sees suggestions ranked by how many people and organizations asked, and can move, merge, rename and roadmap them.

## Running it

Everything runs locally with Docker Compose. Setup and commands are in [`docs/HANDOFF.md`](docs/HANDOFF.md#how-to-run).

## Docs

- [`docs/prd.md`](docs/prd.md): what it does, how it works, how quality is measured, and what's out of scope
- [`docs/decisions.md`](docs/decisions.md): the decisions log and the reasons behind each decision
- [`docs/issues/`](docs/issues/): the delivery plan, one slice per issue
