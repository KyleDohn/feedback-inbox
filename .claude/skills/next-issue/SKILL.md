---
name: next-issue
description: Start the next issue. Reads the handoff, branches, grills the user, agrees the tests, builds test-first, then dogfoods and finishes.
argument-hint: "[issue number; defaults to the handoff's Next up]"
disable-model-invocation: true
---

Work one issue from plan to signoff. The user is prompted at three gates (the grilling, the test plan, and the merge signoff) and in between only for **big decisions**, as defined in `CLAUDE.md`.

## 1. Orient

Read these:
- `docs/HANDOFF.md`
- the issue file (`docs/issues/NN-*.md`, where NN is the argument or the handoff's "Next up")
- the PRD sections the issue cites
- the `docs/decisions.md` entries since the last finished issue

Run `git status` and `git log --oneline -5`. If the tree is dirty, you aren't on an up-to-date `main`, or another issue is `in-progress` or `in-review`, stop and ask the user how to proceed.

Done when you can state the issue's goal, every acceptance criterion, and anything the last session left open that touches this issue.

## 2. Branch

Run `git switch -c issue/NN-<slug>` from `main`. In the HANDOFF status table, set the issue to `in-progress` and fill in the branch.

## 3. Grill

Invoke the `grilling` skill on this issue's specifics:
- the issue's "Open questions"
- any acceptance criterion that's ambiguous against the current code
- anything the PRD leaves open for this slice

Look facts up yourself in the code and docs rather than asking the user for them. Give a recommended answer for every question.

Done when the frontier is empty and the user confirms the plan. Then write the agreed plan into the issue file as `## Plan`, covering the approach, the files and modules involved, and the decisions made, each with a one-line reason.

## 4. Test plan

- **The issue touches pipeline, matching, API or data logic:** following the `tdd` skill, propose the seams to test, each with a one-line note on what it catches and what it misses. **Wait for the user's OK** before writing any test.
- **The issue is UI only:** say that dogfooding covers it and propose at most a light smoke test.

## 5. Build

- Invoke the `tdd` skill for the logic and work in vertical slices.
- Commit at every green, with a message `<type>: <what changed>` followed by the attribution lines.
- Build UI pieces directly and keep their tests light.
- **Big decision** or something unaccounted for comes up: stop and ask, giving a recommendation.
- **The plan turns out to be wrong:** tell the user. Once they agree, update the plan, the PRD and any affected issue files, and note the decision for step 2 of `finish-issue`.

Done when every acceptance criterion is met and `pnpm check` passes.

## 6. Dogfood

If the issue changed anything the user can see in the app, invoke the `dogfood` skill. Done when every checklist item is marked.

## 7. Finish

Invoke the `finish-issue` skill without waiting to be asked.
