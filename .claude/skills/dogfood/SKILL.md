---
name: dogfood
description: Dogfood the running app in Chrome against the dogfood database. Clicks through what changed, including bad input and failures, and fixes what breaks. Use after a UI-visible change, or when asked to dogfood or click-test.
---

Use the app the way a PM or customer would, find what breaks, and fix it. It always runs against `inbox_dogfood` on :3001. `inbox` holds the seeded demo data and stays untouched.

## 1. Checklist

Read the current issue's acceptance criteria and run `git diff main...HEAD --stat`. For each flow the issue changed, write three kinds of items:
- **Happy path:** the flow as intended.
- **Bad input:** empty, very long, malformed (for example broken `.eml`), double submit, wrong role.
- **Failure:** the worker stopped, or `FAULT_INJECT` set on the stage the flow depends on.

Write the list into the issue file as `## Dogfood`, one checkbox per item.

## 2. Start

Run `pnpm db:reset dogfood`, then `pnpm dogfood` in the background. That's web on http://localhost:3001 and the worker. For failure items, restart the worker with the relevant `FAULT_INJECT` set.

## 3. Drive

1. Load the `claude-in-chrome` skill, then call `tabs_context_mcp` and open a new tab.
2. Record a GIF of the main happy path. Name it after the issue, for example `issue-05-matching.gif`.
3. After each item, read the console messages and network requests and look for errors.
4. Avoid anything that opens a browser dialog.

If the Chrome tools fail 2–3 times in a row, stop and ask the user.

## 4. Fix

- **Logic bug:** write a failing regression test first (the `tdd` loop), then fix it.
- **UI bug:** fix it directly.

Commit each fix (`fix: <what>`), then re-run the item.

## 5. Report

Mark every checklist item **pass**, **fixed** (with the commit) or **deferred** (with the reason, and added to the issue's follow-ups). Stop the background processes.

Done when every item is marked and none is failing without a recorded deferral.
