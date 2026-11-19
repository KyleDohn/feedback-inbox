# Demo script

A live walk-through of the inbox in about 18 minutes. It runs on the Docker Compose stack at `localhost:3000` against the seeded `inbox` database. Every live message goes in through the customer page, so the audience only ever sees the app.

All names, companies and messages are synthetic.

**Playbook:** the same script as a page to study and to follow on the day: [Inbox Demo Playbook](https://claude.ai/artifact/Hfi4v2FTAFtayAKbadMZo9). It has the pre-flight checklist, Do/Say/Expect for each step, copy buttons for every message and command, the numbers to quote, recovery and likely questions, plus a Live mode that shows one step at a time (arrow keys). Its source is `docs/demo-playbook.html`. To change it, edit that file and republish it to the same URL. Keep it in step with this file.

## Before the demo

Do this at least 10 minutes before you start.

1. Put a Claude API key in `.env` (`ANTHROPIC_API_KEY=…`). Compose reads it from there.
2. Start the stack and load the seed:
   ```sh
   docker compose up --build -d
   docker compose run --rm web pnpm seed
   ```
   `pnpm seed` resets `inbox`, so it also clears messages left over from a rehearsal.
3. Warm the embedding model. On a fresh `models` volume, the first message downloads `bge-small` (about 130 MB) before it can be matched. If you haven't sent a message since the volume was created, send one throwaway form message, wait for it to finish, then run step 2's seed command again. Don't use `docker compose down -v` before a demo, because it deletes the model volume.
4. Open two browser tabs:
   - **PM** at `localhost:3000/pm`, with the role switcher set to PM.
   - **Customer** at `localhost:3000/customer`, with the role switcher set to Customer.
5. Open a terminal in the repo for steps 7 and 8.
6. Check that the dashboard shows **13 suggestions from 41 requests**. If it doesn't, run the seed again.

## 1. The seeded dashboard

**Show** the PM tab.

**Point out:**
- Suggestions are ranked by how many people and organisations asked. The bar before each count is people.
- "Export reports to spreadsheet format" leads with 5 people. "Post real-time alerts to chat channels" has more requests (5) but fewer people (4), so it ranks lower. Ranking counts people, not repeat asks.
- The quiet line under the list counts messages with no product request. They're counted, never triaged.
- Open "Export reports to spreadsheet format". Each request leads with the customer's own words. "Why it's here" holds the model's reason, and the sender line gives person, org and channel.

**Expect:** 13 suggestions. Nothing is in Needs attention.

## 2. A paraphrased duplicate joins its bucket

**In the Customer tab:** pick **Priya Natarajan (Bluepeak Retail)** under Acting as, then send this in the form:

> Could your system call a URL on our side whenever a delivery is completed? We want our ERP to update itself.

**Point out:** the message never says "webhook" or "shipment".

**In the PM tab:** within about 10 seconds, "Send webhooks on shipment delivery" goes from 4 people at 3 orgs to 5 people at 4 orgs, and climbs the list. Open it to show the new request on top, and open "Why it's here" to read the model's reason.

Use Priya because she isn't in that bucket yet. A customer who already is (Elena, for example) adds a request but doesn't move the people count, so the rank doesn't change.

**Expect:** the suggestion count stays at 13 and requests go up to 42.

## 3. One email, two asks, signature and quoted thread

**In the Customer tab:** pick **Marcus Lee (Northwind Freight)**, choose **Send as email instead**, pick the template **Several asks, signature and quoted thread**, and send it.

**Point out**, before sending, the raw `.eml`:
- two numbered asks (dark mode, and SSO with Okta)
- a signature with a title, a street address and a phone number
- a quoted reply from the account team

**In the PM tab:**
- "Add dark mode theme to dashboard" goes from 4 people to 5 and moves to the top. Priya, from step 2, was already in it, so Marcus is its fifth.
- "Add single sign-on login via identity provider" goes from 4 people to 5.
- On either detail page, the quote is just the ask. No signature, address, phone number or quoted text appears.

**Expect:** 13 suggestions from 44 requests.

## 4. A thank-you appears nowhere

**In the Customer tab:** with Marcus still selected and **Send as email instead** open, pick the template **Thank-you (no request)** and send it.

**In the PM tab:** no suggestion changes. The no-request line under the list goes up by one. Click it to show the read-only list with the thank-you in it.

**Point out:** the customer's My submissions shows the thank-you as read, so the customer gets the same answer either way.

## 5. The PM fixes things: merge, rename, roadmap

**Set up:** in the Customer tab, pick **Luis Fernandez (Cobalt Couriers)** and send this in the form:

> Text me when a shipment is running late.

**What usually happens:** the model starts a new suggestion for SMS alerts, separate from "Post real-time alerts to chat channels". That's a defensible call, since SMS isn't a chat channel. The PM decides customers want *real-time alerts* in general:

1. **Merge.** Open the new SMS suggestion, choose **Merge into…**, pick "Post real-time alerts to chat channels", and confirm in the dialog. The view moves to the target, which now has 6 requests.
2. **Rename.** Rename the target to **Real-time shipment alerts (chat or SMS)**.
3. **Roadmap.** Set "Send webhooks on shipment delivery" and "Add single sign-on login via identity provider" to **Roadmap** with the status dropdown. Open **Roadmap (2)** from the list header and move SSO above webhooks with the arrow buttons.

**If the model puts the SMS ask into "Post real-time alerts to chat channels" instead:** open that suggestion, show the new request's "Why it's here", then **Move** it to **New suggestion…** and name it "SMS alerts for late shipments". That shows the PM overriding the model. Then do the rename and roadmap steps as written.

**Point out:** the model only places new requests. Merges are always the PM's call.

## 6. What sales and support see

**In the Customer tab:** switch **Viewing as** to **Sales / support**. The PM tab stays PM, because each tab keeps its own role.

**Point out:**
- **On the roadmap** lists what the PM just committed to, in the PM's order: SSO first, then webhooks. Sales can tell a customer "it's on the roadmap" without asking the PM.
- **All requests** shows every suggestion with its people, orgs and mentions, and its status. Type `alerts` in the search box to find "Real-time shipment alerts (chat or SMS)", renamed a minute ago.
- There are no quotes, names or emails anywhere, and the rows don't open. Customers' own words stay with the product team. The API enforces this, so the browser never receives them.

**Then add a customer's voice.** Say a Cobalt Couriers manager asked for SSO on a call:
1. On the roadmap, click **+1** on "Add single sign-on login via identity provider".
2. The drawer lists who has already +1'd it (nobody yet). Keep **An organization**, type `cobalt`, pick **Cobalt Couriers**, and add a note: "Asked on the quarterly call."
3. Click **Add +1**. The toast offers **Undo**, but leave it. The row's Orgs count goes up by one and +1s shows 1.

**In the PM tab:** open the SSO suggestion. **+1s from sales and the PM** shows "+1 · Cobalt Couriers (via sales)" with the note, which only the PM sees. The header counts it among the orgs.

**Point out:** a +1 counts the customer once. If Cobalt had already emailed about SSO, the counts wouldn't move. Sales searches organizations, never a list of contacts.

**Then:** switch the Customer tab back to **Customer** for the next step.

**Expect:** All requests shows 13 suggestions (14 if step 5 used the Move fallback), 2 are on the roadmap, and the seed's 4 +1s are already there (on bulk edit, audit log, spreadsheet export and currencies).

## 7. A failure, Needs attention, and Retry

**In the terminal:** restart the worker with extraction set to fail.
```sh
FAULT_INJECT=extract docker compose up -d worker
```

**In the Customer tab:** pick **Olivia Grant (no org)** and send this in the form:

> Could the delivery report show the driver's name next to each stop?

**In the PM tab:** after about 30 seconds and 3 attempts, the message lands in **Needs attention** with the reason "The AI service was down or overloaded" and the code `model_unavailable`. Fill the wait by explaining the retries. Point out that a failed message is never lost, and that the strip shows who sent it, when, how many attempts it took and why it failed.

**In the terminal:** clear the fault.
```sh
docker compose up -d worker
```

**In the PM tab:** click **Retry**. Within about 10 seconds the strip clears and the request appears. In rehearsal it became a new suggestion, "Show driver name on report stops".

## 8. How good is it?

**In the terminal:**
```sh
pnpm -s eval:compare eval/results/2026-11-18T08-36-04-436Z-all.json eval/results/2026-11-19T03-31-38-748Z-holdout-all.json
```
Column `a` is the main set and `b` the holdout set. Nothing runs live: an eval run takes minutes and calls the API.

**Point out:**
- The main set (50 messages) is what the prompts were tuned on, so its scores are optimistic.
- The holdout set (15 messages the prompts never saw, labels reviewed by the PM) gives the numbers to quote.
- Each metric's target comes from the PRD's quality table.

### Quality numbers

The numbers to quote come from the holdout set: 15 messages, 6 of them non-requests and 12 requests, with labels signed off by the PM. The production config is Haiku for both stages (`extract.v1`, `match.v2`), and each figure is the mean of 3 shuffled runs.

| Metric | Holdout | Target |
|---|---|---|
| Missed requests | 0% | ≤ 5% |
| False requests | 0% | ≤ 10% |
| Right number of requests per message | 100% | ≥ 90% |
| Grouping precision | 1.00 | |
| Grouping recall | 0.93 (0.80–1.00) | |
| Grouping F1 | 0.96 (0.89–1.00) | ≥ 0.85 |
| Cost for all 15 messages | about $0.005 per run | |

- **Never wrongly merged:** precision was 1.00 in every run. The only miss was one run keeping the two driver-app asks ("see my stops on my phone" and "a driver app for photo proof of delivery") in separate buckets. That's a defensible call, and the PM fixes it with one merge.
- **Sonnet:** all-Sonnet scored 1.00 in one run (`2026-11-19T03-32-59-400Z-holdout-all.json`) at about 6× the cost and 1.4× the latency. One run doesn't separate them, so production stays on Haiku (D-099).
- **The main set** scores higher (F1 0.99), but the prompts were tuned on it. Don't quote it.

## If something goes wrong

| Problem | What to do |
|---|---|
| The API is slow (a message stays "Processing" for more than 20s) | Keep talking. Open a seeded suggestion and walk through its quotes and "Why it's here" while the page polls. The message finishes on its own. |
| The API is down or the key is wrong | Messages fail into Needs attention as `model_unavailable` or `auth`. Go to step 7 and explain the failure path with the real failure. Steps 1, 5 (the merge, rename and roadmap on seeded suggestions), 6 and 8 need no API. |
| You need to show steps 2–4 without the API | Play the rehearsal recording, `issue-09-demo-rehearsal.gif`. The rehearsal saves it to Downloads, and it isn't in the repo, so have it open in a tab before you start. |
| A step's result doesn't match | Explain the model's call with "Why it's here". The PM can always fix placement with Move. |
| The dashboard is wrong before you start | Run `docker compose run --rm web pnpm seed` again. It resets `inbox` in a few seconds. |
| The worker is stuck after step 7 | `docker compose up -d worker` restarts it without the fault. A job that was mid-flight retries about 20s later. |
