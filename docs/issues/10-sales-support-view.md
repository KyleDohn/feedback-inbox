# 10 (stretch): Sales/support view

**Depends on:** 05. **PRD:** Users, Access.

## Goal
Sales and support can see what's been requested and its status, without access to message bodies or customer contacts.

## Scope
- A scoped API for the `sales` role: suggestion title, people, orgs and mentions counts, and status. Sortable and searchable. (`description` is dropped because nothing writes it. Issue 11 adds votes.)
- A read-only view. Roadmap items are shown with their status.
- **Demo update.** Issue 10 merges before the demo, so the demo has to cover it. Add a step right after step 5 of `docs/demo.md`: switch a tab to **Sales / support** and show the roadmap statuses the PM just set, with no quotes, names or emails anywhere. Put the same step in the playbook (`docs/demo-playbook.html`) and republish it to the same URL (https://claude.ai/artifact/Hfi4v2FTAFtayAKbadMZo9). Renumber the later steps, and update any counts or screens issue 10 changes.

## Acceptance criteria
- The `sales` role's responses contain no message bodies, quotes, emails or names (a test checks the response shape).
- The PM sees the same suggestions with full detail.
- `docs/demo.md` and the playbook include the sales/support step, and dogfood walks through it on seeded data on :3001. The PM rehearses the full demo on :3000 as a separate task.

## Plan

**Approach.** A new PM-free endpoint and query, a read-only `/sales` page, and a new demo step 6.

- **API: `GET /api/sales/suggestions`** (`src/app/api/sales/suggestions/route.ts`). It allows `sales` and `pm` and answers 403 to everyone else. It takes `?sort=people|orgs|mentions|newest` (default people) and `?q=`, a case-insensitive title search (trimmed, at most 200 characters, `%` and `_` escaped). The answer is `{suggestions, roadmap}`: `roadmap` holds the roadmap items in the PM's order and ignores `q`.
  - Why: a separate route keeps scope explicit. A column added to the PM's list can't leak (Q1).
- **Query: `listSalesSuggestions` in `src/queries/sales.ts`**, an explicit allowlist: `id`, `title`, `status`, `roadmapPosition`, `people`, `orgs`, `mentions`. It reuses the rank counts from `src/queries/suggestions.ts`.
  - Why: no description (always null), no votes (issue 11), and no `createdBy`/`reviewedAt`, which belong to the PM's review workflow (Q2).
- **Statuses:** all three, with the PM's labels and the `SuggestionStatus` tag.
  - Why: sales needs "Passed" to tell a customer something isn't planned (Q3).
- **Page: `/sales`** (`src/ui/sales/sales-view.tsx`): a **Roadmap** section in the PM's order, then **All requests**, a sortable table with a search box. Rows aren't links, since the detail is quotes and senders (Q5, Q6). It polls with `usePoll`, with the sort and the search text in its key (Q7).
- **Demo:** a new step 6, "What sales and support see", in `docs/demo.md` and `docs/demo-playbook.html`, which is republished to the same URL. The Customer tab switches to Sales / support, shows SSO above webhooks, searches "alerts" and switches back. The failure step becomes 7 and the eval step 8 (Q8).
- **Rehearsal:** the PM rehearses on :3000 as a separate task. This issue's dogfood walks the new step on `pnpm seed dogfood` data on :3001 (Q9, Q10).

## Dogfood

Against `pnpm seed dogfood` data on :3001.

**Happy path**
- [x] **pass** `/sales` shows On the roadmap (empty state at first) and All requests: 13 suggestions with people, orgs, mentions and status, ranked by people.
- [x] **pass** The demo step: in the PM tab, set webhooks and SSO to Roadmap and move SSO up. The Sales tab shows "1 SSO, 2 webhooks" within a few seconds, without a reload, and the PM tab stays PM.
- [x] **pass** Search `alerts` finds the chat-alerts suggestion, renamed in the PM tab first to "Real-time shipment alerts (chat or SMS)". The roadmap section stays as it is.
- [x] **pass** The sort dropdown reorders the table (orgs, mentions, newest).
- [x] **pass** No quotes, names or emails in the page or in the network responses, and rows aren't links.

**Bad input**
- [x] **pass** A search with no match shows "No matches". Clearing it brings everything back. `%` and `_` don't match everything.
- [x] **pass** Very long search text: the box stops at 200 characters, and the API answers 400 to 201.
- [x] **pass** Wrong role: as Customer, `/api/sales/suggestions` answers 403. Opening `/sales` directly while Viewing as Customer shows the "can't see this page" error.

**Failure**
- [x] **pass** Web stopped while the page is open: the error shows and the last data stays on screen, then it recovers on restart.
- [x] **pass** Worker stopped: the sales view doesn't depend on it and still loads.

The PM's status changes, rename and reorder were made through the PM API from the PM tab (curation was dogfooded in issue 08). The leak check compared every seeded name, email, org and quote with the API responses and the rendered page. The GIF is `issue-10-sales-support-view.gif`.

- [x] **fixed** (PM's dogfood) Switching Viewing as no longer flashes the orange role error on the page being left. Fixed in `fix: no role error flash when switching Viewing as` (D-155). Checked with an observer recording every alert across PM → Sales → Customer → PM → Customer → Sales → PM: none appeared. Polling resumes after a switch, and opening `/sales` directly as Customer still shows the error.

**Seen once, not reproduced:** on the first `pnpm dogfood` start, `/pm` went into an HMR full-reload loop (about 1,600 loads, each one "[HMR] connected" then a reload). Restarting the dev server on `main` and then on this branch didn't reproduce it, so it looks like a stale dev-server state rather than this issue's code.

## Outcome

**Shipped**
- `GET /api/sales/suggestions`, for sales and the PM. It returns an allowlist of fields, `?sort` and `?q`, plus the roadmap in the PM's order (D-148 to D-151).
- `/sales`: a read-only page with On the roadmap and All requests (search, Sort by, count headers), polling live (D-152).
- Switching Viewing as no longer flashes a role error on the page being left (D-155, from the PM's dogfood).
- Demo step 6 in `docs/demo.md` and the playbook, which was republished. The later steps are renumbered (D-153).
- A Sales/support view section in the PRD and step 6 in its demo flow.
- **Tests:** 330 pass (15 new for the sales route).
- **Dogfood:** 10 of 10 pass, plus one fix from the PM's own dogfood. The GIF is `issue-10-sales-support-view.gif`.

**Deviations from the plan**
- `description` is left out of sales rows because nothing writes it (D-149).
- "Newest" is a dropdown option rather than a column, because `createdAt` isn't exposed (D-152).
- The full rehearsal moved to the PM's own task (D-154).

**Follow-ups**
- The PM's rehearsal on :3000, steps 5 to 8 at least. It's in HANDOFF "Next up".
- Voting's sales side has notes in `docs/issues/11-voting.md` ("From issue 10").
