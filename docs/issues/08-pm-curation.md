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

### From issue 05
- A read-only detail page already exists: `/pm/suggestions/[id]` (`page.tsx` reads `params` on the server, see D-087, and `suggestion-view.tsx` renders), backed by `GET /api/suggestions/:id`. Extend it with sender, org, channel, sorting and the actions.
- Rank counts come from `listSuggestions` and `getSuggestion` in `src/queries/suggestions.ts` (D-084). Mentions count distinct messages.
- The matcher already skips any request with a `suggestion_id` (PM-placed included). The acceptance criterion still needs its test once moves exist.

## Open questions for grilling
- The move target picker: search by title, or the nearest suggestions by embedding?
- Undo: is it needed for the demo?

## Follow-ups from earlier issues
- From 06: the detail page's date column shows the request's `created_at`, so every seeded request reads as today. Show the message's `received_at` instead.
- From 06: titles the model gives new suggestions can be narrower than the capability (for example "Send webhooks on shipment delivery"). Renaming is the PM's fix here. A prompt revision would be a new `match.v3`.
- **From issue 07:** Build the move and merge pickers on `Drawer` (`src/ui/components/drawer.tsx`, a native modal `<dialog>`) and confirm actions with `useToast`. Views go in `src/ui/pm/`. Lint bans inline styles and raw values (D-105), so use the components and token utilities. Each detail row's quote is set with `CustomerWords quote`, and the sender, org and channel line belongs under it (D-112).

## Outcome
_Filled in by /finish-issue._
