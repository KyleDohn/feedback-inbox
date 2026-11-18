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

## Plan

Agreed in grilling on 2026-11-18. The PM signed off the mockup (private canvas "Sorting office mockup", six boards: the PM list, a suggestion's detail and the customer view, each in light and dark).

**Look: "sorting office".**
- **Type.** The system's words (titles, counts, controls) are set in IBM Plex Sans with tabular numerals. Anything a customer wrote (quotes, previews, message bodies, the feedback box) is set in IBM Plex Serif.
  Why: It shows at a glance which words are the customer's and which come from the model or the app.
- **Colour.** Light: paper `#F4F6F7`, surface `#FFFFFF`, ink `#1C2833`, muted `#56636E`, postal-blue accent `#2A55C4`, amber for attention `#8A560A`, green for roadmap `#24684A`. Dark: paper `#11181F`, surface `#18212A`, ink `#E3E8EB`, accent `#8AACFF`, amber `#E8B25A`, green `#72C79E`.
- **Layout.** Left-aligned, at most 960px wide, rows rather than cards, hairline dividers, a 4px radius.
- **People bar.** The PM list shows a thin bar before each people count, scaled to the list's largest people count under every sort.
  Why: The ranking reads before the numbers do.

**Stack.**
- Tailwind v4 (`tailwindcss`, `@tailwindcss/postcss`). The tokens are CSS variables in `src/app/globals.css`, exposed through `@theme`. Components are hand-rolled, with no shadcn or Radix.
  Why: It's conventional and enough for about 8 components. The PM would pick shadcn or a fuller library for a bigger product.
- Fonts come from `next/font/google`: Plex Sans 400/600, and Plex Serif 400 plus italic. They're self-hosted at build time, so browsers never call Google.

**Theme.**
- The theme follows the system setting, and a header toggle (System, Light, Dark) can override it. The choice is stored in localStorage and applied as `data-theme` on `<html>` by a small inline script in `<head>`, before the page paints.
  Why: There's no flash of the wrong theme, and both themes are easy to dogfood.

**`src/ui` layout. `src/app` keeps only routes and layouts, and its pages are thin wrappers.**
- `components/`: button, badge, table, drawer, toast, states (empty, loading, error), field, page shell.
- `hooks/`: `use-poll`.
- `identity/`: identity and the role switcher.
- `theme/`: the toggle and the no-flash script.
- `pm/`: Needs attention, the suggestion list, the suggestion view and the no-request list.
- `customer/`: the feedback form, Send as email, My submissions and the status labels.

**No one-off styles.**
- ESLint's `react/forbid-dom-props` bans `style`.
- Raw hex and px values appear only in the token file.
- Feature code may use Tailwind layout and spacing utilities. Colour, type and borders come only from components or token-named utilities.
Why: Lint keeps the acceptance criterion true after this issue.

**Customer status labels.** These are mapped in the UI, and the API is unchanged.

| API status | Customer sees |
|---|---|
| `received` | Received |
| `extracting`, `matching` | Being read |
| `done`, `no_request` | Read by the team |
| `delayed` | Taking longer than usual |

Why: A customer never learns that their message "had no request".

**Components without a current user.**
- The toast replaces the inline notices "feedback sent", "email received" and "retry failed".
- The drawer is built on a native `<dialog>` with a light smoke test. Issue 08 is its first real user.

**Customer page.** The form sits beside My submissions. "Send as email instead" swaps the form for the `.eml` panel in the same spot. Behaviour and the API are unchanged.

**Suggestion detail.** Each request leads with the quote in serif italic, then the sender, org and channel. The match reason is folded under "Why it's here".
Why: The quote is what the PM reads first, and the reason is there when they question whether a request belongs.

## Dogfood

Against `inbox_dogfood` loaded from `seed/snapshot.json`, with web on :3001 and the worker. Every item is checked in both light and dark.

**Happy path**
- [x] `/pm` shows the seeded suggestions with people bars, the "New" badge, status tags and the sort headers. Every sort works and the bars stay scaled to people. **Pass.** Fixed: the role label wrapped, and selects took the read-only tint (`38ef4b5`).
- [x] A suggestion's detail shows each quote in serif italic, and "Why it's here" opens to show the reason. **Fixed:** the summary line had stray spaces around the counts (`38ef4b5`).
- [x] The no-request list shows customer text in serif, inside a table that scrolls on its own. **Fixed:** the message column was too narrow, and the channel showed raw words (`38ef4b5`).
- [x] The theme toggle switches System, Light and Dark, the choice survives a reload with no flash of the wrong theme, and System follows the OS setting. **Pass.** The script is inline in `<head>`, there's no hydration warning, and the choice survives a reload.
- [x] Customer view: sending feedback shows the "Feedback sent" toast, and the submission moves Received → Being read → Read by the team. **Pass.** It showed Read by the team within about 3s, too fast to catch Being read on a form message. It was seen on the email.
- [x] Customer view: "Send as email instead" swaps in the `.eml` panel, a sent email shows a toast, and "Use the form instead" swaps back. **Fixed:** switching back cleared the form draft, so both panels now stay mounted (`bdb1d4b`).
- [x] The role switcher moves between views, and the Sales page shows its empty state. **Pass.**
- [x] At phone width (about 390px) there's no page-level sideways scroll, and the header wraps. **Pass.** Measured in a 390px frame: page scroll width 390, the header wraps to 3 rows and the tables scroll inside their boxes.

**Bad input**
- [x] Empty feedback is blocked, and a server validation error shows under its field. **Pass.** Whitespace-only feedback gets "Please write your feedback." with a red border.
- [x] A malformed `.eml` shows an error toast that stays until dismissed. Sending the same Message-ID twice shows "Already received". **Pass.**
- [x] Opening the Customer page as the PM shows the error state. An unknown suggestion id shows the error state. **Fixed:** the PM page showed the role error twice. Needs attention now stays quiet on a 403 (`6711342`).
- [x] An empty inbox shows the empty states on `/pm`, the no-request list and My submissions. **Pass.**

**Failure**
- [x] With `FAULT_INJECT=match`, a failed message appears in the amber Needs attention strip. Retry works and the row leaves the strip. **Pass.** Checked in light and dark.
- [x] The customer sees a failed message as "Taking longer than usual". **Pass.** The API sends `delayed`, which maps to the label (unit-tested).
- [x] With the web server's API failing (worker stopped or server restarting), the views show the error state, not a blank page. **Fixed:** it showed the browser's "Failed to fetch". It now reads "Can't reach the server…" and keeps the last data on screen (`9fb5cb6`).

## Outcome

**Shipped**
- The "sorting office" theme (D-103): Tailwind v4 tokens in `src/app/globals.css` with the default palette switched off (D-104), Plex Sans and Serif self-hosted (D-107), and light and dark with a System/Light/Dark toggle and a no-flash `<head>` script (D-106).
- Base components in `src/ui/components`: Button, Badge and Tag, CustomerWords, Field/Input/Textarea, Listbox, Panel, Table/SortHeader, the Loading/Empty/ErrorState states, Toast, Drawer, AppShell and the page header.
- `src/ui` split into components, hooks, identity, theme, pm and customer (D-108). `src/app` holds only thin routes.
- Every view restyled: the PM list with people bars (D-113), suggestion detail (D-112), the no-request list, Needs attention, the customer form and email panel side by side with My submissions (D-111), and the Sales placeholder.
- Customer status labels (D-109), toasts for notices (D-110), and plain errors for a role mismatch and an unreachable server (D-114).
- Lint bans inline styles and raw values (D-105). No `style=` and no hex values remain in `src/app` or `src/ui`.

`pnpm check`: 255 tests pass, 13 of them new (status labels, theme, people bar, drawer and toast smoke). Dogfood: 15 of 15 in light and dark, 6 fixed along the way. The recording is `issue-07-design-system.gif`.

**Changed after the PM clicked through (before signoff)**
- The native `<select>` is replaced by a hand-rolled `Listbox`, with the chevron beside the text and keyboard support (D-115).
- The theme switcher is an icon button with a small menu (D-116).
- "Acting as" picks from six seeded sample customers, which prefill Name and Company, or "Other email…" (D-117). It was checked in the browser: keyboard picking, outside click, a first visit defaulting to Marcus Lee, and the email's From line following the chosen customer.
- `usePoll(key, load)` caches each request's last answer for the tab, and Loading fades in only after 300ms, so moving between buckets no longer flashes (D-118). Measured: only the first visit to a bucket rendered Loading, and every later visit and every return to the list rendered without it.

**Deviations from the plan**
- The mockup put sender, org and channel under each quote on the detail page. The API doesn't return them yet, so issue 08 adds them.
- Found in dogfood and added: both customer panels stay mounted (D-111), and the `ForbiddenError` and network-error wording (D-114).

**Follow-ups**
- The drawer has no user until issue 08 (filed there, with notes on using the components).
- At phone width the header wraps to three rows. It works, and issue 09 (demo readiness) can tighten it if the demo is shown on a phone.
