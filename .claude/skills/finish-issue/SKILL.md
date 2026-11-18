---
name: finish-issue
description: Close out the current issue. Runs the final checks, updates decisions, the issue and the handoff, publishes a code walkthrough, then merges to main and pushes after the user signs off. Use when an issue's build and dogfood are complete, or when asked to finish or wrap up an issue.
---

Leave the repo so the next session can start cold from `docs/HANDOFF.md`. Merging to `main` waits for the user's explicit signoff.

## 1. Verify

`pnpm check` must pass. Map every acceptance criterion to the test or dogfood item that shows it's met. If any criterion is unmet, go back to building and come back here when it's done.

## 2. Decisions

Append each decision made this session to `docs/decisions.md`:
- the grilling answers
- calls made mid-build
- deviations from the plan
- eval findings

Use the next `D-NNN` number, add a **Why**, and mark **[change]** or **[change: PRD]** where a decision departs from `notes.md` or the PRD. If the PRD or a later issue no longer matches what was built or decided, update it now.

Done when every decision from this session has an entry.

## 3. Issue file

Fill in `## Outcome`:
- what shipped
- deviations from the plan
- follow-ups, each one either filed into a later issue or listed here

## 4. Handoff

Update `docs/HANDOFF.md`:
- the status (`in-review`)
- "Next up"
- "How to run", for any new or changed command
- "Gotchas", for anything a cold session would trip on
- "Last session", replaced with this session's summary

Remove any lines that are no longer true.

## 5. Commit

Commit as `docs: finish issue NN`, with the attribution lines.

## 6. Code walkthrough

The user can't easily read the full diff, so publish a walkthrough artifact they can drill into. It's a table of every changed file; clicking a row opens that file's explanation, the tests that cover it, its decisions and its diff.

1. Run `git diff main...HEAD --name-status -- . ':!docs' ':!pnpm-lock.yaml' ':!.claude'` and read the diff of each file.
2. Write a notes file in the scratchpad, using the shape in the docstring of `walkthrough/build.py`. Each file gets:
   - **area:** one of the script's `AREAS`.
   - **summary:** the one-line "what and why" for the table.
   - **detail:** a paragraph on what changed and why, written for a reader who knows the product but not the code.
   - **tests:** the files that cover it.
   - **decisions:** its `D-NNN` IDs.

   Set `start` to the entry point to read first.

   Then give the reader the big picture, which the per-file table can't:
   - **architecture:** a data-flow diagram of the part of the system the issue touches.
     - Boxes are modules or stores on a grid (`col`, `row`). Each has a `kind`: `changed`, `context` (existing code), `store` or `external`. Each also has a one-sentence `note` and its `files`.
     - Arrows are labelled with what moves along them ("request + 5 candidates", not "calls").
     - Include the unchanged neighbours a change plugs into, and stop there.
     - A `caption` sentence states what the picture shows.
   - **journey:** 5–9 steps following one request or one user action through the change, in order, each naming its files.

   The script works out which changed files import which, so it isn't written in the notes.
3. Run `python3 .claude/skills/finish-issue/walkthrough/build.py <notes.json> <scratchpad>/issue-NN-walkthrough.html`. The script fails until the notes and the diff list the same files, and until every diagram and journey file exists. Before publishing, open the page and check that no arrow label overlaps a box and no box's text overflows.
4. Publish the page with the Artifact tool and give the user the link.

Done when the script runs clean and the page is published.

## 7. Signoff

Give the user a short summary: what shipped, the test and dogfood results, decisions made, follow-ups. Then ask for signoff with AskUserQuestion, offering **Merge to main** or **Changes needed**. Wait for the answer.

- **Changes needed:** go back to building, then repeat from step 1.
- **Merge to main:**
  1. On the branch, set the issue to `done` in HANDOFF and commit.
  2. Run `git switch main && git merge --no-ff issue/NN-<slug>`, then `git push origin main`.
  3. Report the merge commit.
