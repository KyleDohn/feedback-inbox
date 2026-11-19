# 11 (stretch): Voting

**Depends on:** 08 (and 10 for the sales side). **PRD:** Data model (`votes`).

## Goal
Sales, support and the PM can add a customer's voice to a suggestion ("+1 for Acme") when the request came in some other way, such as a call or a meeting.

## Scope
- The `votes` table, tied to a person or an org, with `cast_by_role` and an optional note.
- A +1 action that asks which customer the vote is for (search existing people and orgs, or add one).
- Votes are shown in the PM detail view as "+1 · Acme (via sales)" and counted in rank. We'll decide during grilling whether a vote adds to people/orgs or is shown separately.

## Acceptance criteria
- The same customer voting twice on one suggestion counts once.
- Votes appear in both the PM and sales views, and rank reflects them as decided.

## Plan

Agreed in grilling on 2026-11-19 (Q1 to Q12).

**Decisions**
- **Who a vote is for (Q1):** an existing org, found by searching name or domain, or one person by exact email (with an optional name). That person is created the way ingest creates people (`upsertPerson`/`upsertOrg`). Nobody else's contacts are ever listed, because sales never sees contacts. A person vote also stores the person's org.
- **Rank (Q2):** votes fold into the distinct sets. A person vote adds to **people**, and to **orgs** as `coalesce(org, person)`. An org vote adds to **orgs** only. **Mentions** stays distinct messages. Each row also gets a `votes` count, so the PM can tell where the demand came from.
- **Duplicates (Q3):** one vote per person per suggestion, and one org vote (with no person) per org per suggestion. A repeat answers 200 with the existing vote and leaves its note alone. A vote for a customer who already emailed is stored, and the counts dedupe it.
- **Curation (Q4):** a merge moves votes and collapses duplicates. An action that empties a suggestion moves its votes to that action's target. A plain move leaves votes where they are. The FKs are `restrict`, so a missed case fails loudly instead of dropping votes.
- **Who (Q5):** the PM and sales cast and remove votes. Removing a vote twice is a no-op.
- **Sales visibility (Q6):** sales sees a `votes` count and, per suggestion, the voter labels (the org name or "A customer") with who cast them. Notes, names and emails are PM-only.
- **Seed (Q7, Q9):** `seed/votes.json` holds 4 hand-written votes, keyed by suggestion title plus a domain or email. `pnpm seed` applies it after the snapshot, and an unresolved key throws.
- **Demo (Q8):** step 6 gains a beat: sales casts a +1 for an org, and the PM tab shows it.
- **Undo (Q10):** the toast after a +1 has an Undo button. The PM can also remove any vote from the detail page.
- **API (Q11):**
  - `POST /api/suggestions/:id/votes` takes `{orgId} | {email, name?}` and an optional `note` (≤500 characters). It answers 201 for a new vote, 200 for a repeat, 404 for a missing suggestion or org, and 400 for bad input.
  - `DELETE /api/votes/:id` always answers 204.
  - `GET /api/orgs?q=` returns up to 10 orgs.
  - The PM's suggestion detail gains `votes`.
  - `GET /api/sales/suggestions/:id/votes` returns only `{id, label, castByRole}`.
  - Each list row gains `votes`.
  - A vote doesn't change `reviewed_at`, and any status can be voted on.
- **UI (Q12):**
  - Sales: a "+1s" column and a "+1" button on each row, which opens a vote drawer.
  - PM list: a "+1s" column.
  - PM detail: a "+1 for a customer" button and a Votes section with ✕.

**Files**
- `src/db/schema.ts` and a migration: the `votes` table.
- `src/votes/votes.ts`: cast, remove, and the vote lists.
- `src/queries/suggestions.ts`: rank with voters, and the `votes` count.
- `src/queries/sales.ts`: the allowlist gains `votes`.
- `src/curation/curation.ts`: votes follow a merge or an emptying action.
- Routes: `src/app/api/suggestions/[id]/votes`, `src/app/api/votes/[id]`, `src/app/api/orgs`, `src/app/api/sales/suggestions/[id]/votes`.
- UI: `src/ui/votes/vote-drawer.tsx`, `Toast` (an action), the sales view, the PM list and the PM detail.
- Seed: `seed/votes.json` and `src/seed`.
- Docs: the PRD, `docs/demo.md` and the playbook.

## Dogfood

Run on `pnpm seed dogfood` data on :3001, with SSO set to Roadmap. The GIF is `issue-11-voting.gif`.

**Environment fix:** `next dev` went into an endless full-reload loop again, from a clean restart, and kept doing it. Running the same code from a worktree outside the home folder didn't loop. Pinning `turbopack.root` in `next.config.ts` (`fix: pin the Turbopack root…`) stopped it, and the "ignored pnpm-lock.yaml" warning went away. The cause was a stray `~/pnpm-lock.yaml` above the repo.

**Happy path**
- [x] 1. The seeded +1s show in the PM list's and the sales view's +1s columns. The currencies suggestion's detail shows "+1 · Quillmart (via PM)" with its note. **pass**
- [x] 2. Sales gives a roadmap item a +1 for an org. The toast offers Undo, Orgs goes up by one and +1s by one, without a reload. **pass**
- [x] 3. Undo in that toast removes the +1, and the counts go back. **fixed** in `fix: an Undo toast stays 10s`. The first Undo click landed after the 5s toast had gone.
- [x] 4. Sales gives a +1 for a new free-mail person by email. People and Orgs each go up by one, and the drawer then lists them as "A customer". **pass**
- [x] 5. The PM gives a +1 from the detail page with a note. The +1s section shows it (via PM), and × removes it. **pass**
- [x] 6. Merging a suggestion that has a +1 brings the +1 to the target. **pass**

**Bad input**
- [x] 7. A repeat +1 for the same customer says it was already there, and no count changes. **pass**
- [x] 8. Add +1 stays disabled with no org or email picked. A malformed email shows a field error. A note over 500 characters is refused by the API. **pass**
- [x] 9. An org search with no match explains how to +1 someone new. **pass**
- [x] 10. Wrong role: a customer's POST answers 403. The sales network responses carry no names, emails or notes. **pass**

**Failure**
- [x] 11. If the suggestion is merged away while the sales drawer is open, Add +1 shows a "no longer exists" error, and the drawer stays usable. **pass**
- [x] 12. With the worker stopped, +1 still works, because voting doesn't use the pipeline. **pass** (all of this dogfood ran with `--no-worker`)

## Outcome

**Shipped (D-156 to D-168):**
- **Data:** a `votes` table (migration `0001_votes`).
- **Rank:** a vote adds the customer to people and orgs with a distinct count, and each suggestion gains a `votes` count.
- **Curation:** votes follow merges and moves that empty a suggestion.
- **Routes:** cast and remove, org search, and an allowlisted voter list for sales.
- **UI:**
  - A shared "+1 for a customer" drawer, with Undo in the toast.
  - +1s columns in the sales and PM lists.
  - A +1s section with remove on the PM detail page.
- **Seed:** 4 votes in `seed/votes.json`.
- **Demo:** step 6 gains a +1 beat. The PRD, `docs/demo.md` and the playbook are updated.

**Acceptance criteria:**
- **Counts once:** the repeat tests in `src/votes/votes.test.ts`, the 200-on-repeat route test, and dogfood item 7.
- **Both views, and rank:** the rank tests in `votes.test.ts`, the sales shape tests, the PM detail route test, and dogfood items 1, 2, 4 and 5.

**Deviations:**
- Seeded votes were added (Q7). The first proposal had none.
- Two fixes came out of dogfood:
  - An Undo toast stays 10s (D-167).
  - `turbopack.root` is pinned, which fixes the `next dev` reload loop (D-168).

**Follow-ups:**
- **Naming a known person:** a known person keeps their stored name when a vote gives a new one (D-166). If sales often knows better names than an email's local part, consider letting a vote fill in a name that was only the local part.
- **The Undo toast after a ×:** if the PM removes a vote with × while that vote's "added" toast is still showing, the toast's Undo still offers to remove it again. That's harmless (204, no-op), but it's stale.

## From issue 10
- The sales API copies an explicit allowlist of fields (`src/queries/sales.ts`, D-148). Votes have to be added to it on purpose, and the shape test in `src/app/api/sales/sales-routes.test.ts` updated.
- Sales rows don't open (no detail page for sales, D-152), so voting from the sales view needs an action on the row or a small dialog, never the PM detail page.

