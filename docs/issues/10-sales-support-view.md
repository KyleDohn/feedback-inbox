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

## Outcome
_Filled in by /finish-issue._
