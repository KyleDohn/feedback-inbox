# 08: PM curation

**Depends on:** 05, 07. **PRD:** PM view (detail, actions).

## Goal
The PM can inspect any suggestion and correct the model's grouping, and the corrections stick.

## Scope
- Suggestion detail: its requests with quote, sender, org, channel, date and match reason, sortable.
- Actions, as idempotent API endpoints:
  - move a request to another suggestion, or to a new one
  - merge A into B
  - rename
  - create
  - set status open / roadmap / passed
  - reorder the roadmap
- Moved requests get `assigned_by = pm`. An emptied suggestion is deleted in the same transaction. Opening or editing sets `reviewed_at`.
- A roadmap view: roadmap suggestions in `roadmap_position` order.

## Acceptance criteria
- Merge moves every request, deletes the source and is safe to repeat.
- A PM-moved request isn't reassigned when the matcher later runs on new messages.
- Sales and Customer roles get 403 on every curation endpoint.
- Rank counts update immediately after a move or merge.

## Open questions for grilling
- The move target picker: search by title, or the nearest suggestions by embedding?
- Undo: is it needed for the demo?

## Outcome
_Filled in by /finish-issue._
