# 07: Design system and theme

**Depends on:** 01 (best after 05, so the real views exist). **PRD:** PM view, Customer view.

## Goal
A coherent visual language before the heavy PM UI work: tokens, typography, a few base components, applied to the existing views.

## Scope
- Choosing the component approach (for example Tailwind plus a small set of hand-rolled or shadcn components) and the theme: color tokens with light and dark, type scale, spacing.
- Base components: table/list row, badge, button, drawer/panel, toast, empty, loading and error states.
- Restyling the existing PM, Customer and Needs attention views with them.
- Layout: the role switcher bar and page shell.
- Organizing `src/ui` so it doesn't become a kitchen sink (the user asked for this at issue 01 signoff). Propose a structure during grilling, for example `components/` for base components, `hooks/` for `use-poll` and similar, `identity/` for role and acting-as state, and feature folders such as `pm/` and `customer/` for view-specific pieces. `src/app` keeps only routes and layouts.

### From issue 03
- The Customer view shows raw status words (`received`, `extracting`, `delayed`, `done`). Give them customer-facing labels, and style the Needs attention strip, which uses inline amber styles for now.

## Acceptance criteria
- Every existing view uses the shared components and tokens. No one-off styles are left.
- Loading, empty and error states look intentional in every view.
- Dogfood pass in light and dark.

## Open questions for grilling
- Aesthetic direction (use the frontend-design skill) and component library choice.

## Outcome
_Filled in by /finish-issue._
