# 10 (stretch): Sales/support view

**Depends on:** 05. **PRD:** Users, Access.

## Goal
Sales and support can see what's been requested and its status, without access to message bodies or customer contacts.

## Scope
- A scoped API for the `sales` role: suggestion title, description, people, orgs and mentions counts, votes (if 11 has shipped) and status. Sortable and searchable.
- A read-only view. Roadmap items are shown with their status.

## Acceptance criteria
- The `sales` role's responses contain no message bodies, quotes, emails or names (a test checks the response shape).
- The PM sees the same suggestions with full detail.

## Outcome
_Filled in by /finish-issue._
