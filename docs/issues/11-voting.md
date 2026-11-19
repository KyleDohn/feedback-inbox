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

## Outcome
_Filled in by /finish-issue._

## From issue 10
- The sales API copies an explicit allowlist of fields (`src/queries/sales.ts`, D-148). Votes have to be added to it on purpose, and the shape test in `src/app/api/sales/sales-routes.test.ts` updated.
- Sales rows don't open (no detail page for sales, D-152), so voting from the sales view needs an action on the row or a small dialog, never the PM detail page.

