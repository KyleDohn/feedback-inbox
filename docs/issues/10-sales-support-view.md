# 10 (stretch): Sales/support view

**Depends on:** 05. **PRD:** Users, Access.

## Goal
Sales and support can see what's been requested and its status, without access to message bodies or customer contacts.

## Scope
- A scoped API for the `sales` role: suggestion title, description, people, orgs and mentions counts, votes (if 11 has shipped) and status. Sortable and searchable.
- A read-only view. Roadmap items are shown with their status.
- **Demo update.** Issue 10 merges before the demo, so the demo has to cover it. Add a step right after step 5 of `docs/demo.md`: switch a tab to **Sales / support** and show the roadmap statuses the PM just set, with no quotes, names or emails anywhere. Put the same step in the playbook (`docs/demo-playbook.html`) and republish it to the same URL (https://claude.ai/artifact/Hfi4v2FTAFtayAKbadMZo9). Renumber the later steps, and update any counts or screens issue 10 changes.

## Acceptance criteria
- The `sales` role's responses contain no message bodies, quotes, emails or names (a test checks the response shape).
- The PM sees the same suggestions with full detail.
- `docs/demo.md` and the playbook include the sales/support step. After the merge, a rehearsal on :3000 from a fresh seed (step 5 to the end at least) matches the script and the playbook.

## Outcome
_Filled in by /finish-issue._
