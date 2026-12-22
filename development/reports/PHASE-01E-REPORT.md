# PHASE 01E REPORT — Plans and Reviews

**Date:** 2026-12-22
**Status:** COMPLETED, with one item left for the owner (section 6)
**Approval:** the owner said to continue ("اكمل") when asked whether to start PHASE 01E, in the session of 2026-12-22. That instruction was not taken as the itemized approval the plan asks for a change to `.agent/prompts/review-rules.md`. That file is unchanged.

## 1. What was done

- New `.agent/core/planning/acceptance-criteria.js`: reads the list under a heading `## Acceptance Criteria` in a plan. It accepts bullets, numbered items, and checkboxes. A plan without the section has no criteria.
- New `.agent/core/review/review-result.js`:
  - `parse` reads the reviewer's answer. It accepts the old format (a first line `VERDICT: OK` or `VERDICT: BLOCKER`) and the structured format (that line, the findings, and a `json` block; or an answer that is only the json).
  - The json is checked against the review contract of PHASE 01A.
  - `instructions` is the text the worker adds to the review message: the form of the json and the acceptance criteria.
  - `record` is the saved result of a review, with the identity of what was reviewed.
- `.agent/tools/lifecycle.js`:
  - Approval stores the plan's acceptance criteria on the request (`acceptanceCriteria`).
  - `reviewed` takes the parsed review and stores its format, summary, issues, and requirements.
- `.agent/tools/worker.js`:
  - The tree of the project folder is computed in a temporary copy of the git index (`workTree`). The build and the review no longer run `git add -A` on the project's own index.
  - The review message gives the reviewer the form of the result and the approved criteria.
  - The review result is saved as `.agent/state/reviews/<id>.json`, next to the text in `.agent/state/reviews/<id>.md`.
  - `verdictOf` is removed. Its rule (only the first line counts) is in the parser.
- New `.agent/ui/test/review.test.js`: 10 cases, with the fake Claude. No real model calls.

## 2. What was already there

PHASE 01B delivered these parts of the 01E scope in the state machine, so no new code was written for them. The tests of 01B cover them, and `review.test.js` adds the missing case (a rejected plan needs a new version and a new approval).

- Plan versions: each submission is a new version with a status and a content hash.
- The plan gate: only the approved version with the same hash is built. A rejected plan, or a plan changed after approval, is not built.
- Finish: refused unless the review passed. The serial path compares the tree with the reviewed tree. The parallel path compares the branch with the reviewed commit.

## 3. Behavior that changed

| Change | Reason |
|---|---|
| A review does not change the project's git index. New files stay untracked until `finish`. | The review must not change the project. |
| The reviewer is asked for a json result after the findings. | Structured result, bound to what was reviewed. |
| A review with a broken json block, a block that contradicts the first line, or an `OK` with a blocker issue or an unmet criterion, has the verdict `NONE`. Finish is refused. | A review that cannot be trusted never passes. Run the review again. |
| A json block inside other text, with no `VERDICT:` first line, does not decide. | The reviewer may quote one from the diff. |
| After a build, the changed files are not staged in git. | Same change as the first row; `finish` stages them. |

## 4. Decisions

- **D-035 No plan-versions module.** The plan listed `.agent/core/planning/plan-versions.js`. The state machine already keeps the version, status, and hash of the plan, and the event log keeps the history. A second store would repeat them.
- **D-036 Criteria are kept as approved.** The build may tick or edit the plan file (the project-builder skill says to tick it). So the criteria are stored on the request at approval, and the reviewer gets that stored list, not the file as it is at review time.
- **D-037 The form of the result is in the message, not in the rules file.** `.agent/prompts/review-rules.md` is unchanged: it needs its own approval, and it is part of the cached prefix. The worker adds the instructions to the review message.
- **D-038 Strict where a pass is at stake.** The json must agree with the first line and with its own findings. A disagreement is an error, not a pass and not a blocker.
- **D-039 The tree starts from a copy of the real index.** This gives the same tree that `git add -A` in the real index gives at `finish`, so the comparison at finish holds.
- **D-040 No feature flag.** The plan suggested a flag to turn the structured format off. The old format is always accepted, so the flag is not needed.
- **D-041 Test location.** The tests are in `.agent/ui/test/review.test.js`, as in 01B to 01D.

## 5. Verification

Node v20.18.0: all suites pass — `.agent/ui/test/*.test.js` (26 files; `review.test.js` 10 passed), `tests/contracts` and `tests/state-machine` (148 cases), `tests/runner-hardening.test.js`, and the companion (69 passed).

Node v8.17.0: the agent tests that do not need `node:test` pass. `review.test.js` passes 9 cases and skips the parallel one.

The live `.agent/state/requests.json` has the same hash before and after the suites.

Not verified: a review by the real Claude CLI. Whether the real reviewer writes the json block as asked is not known. If it does not, the review is read in the old format when the block is absent, and is an error when the block is broken.

## 6. Left for the owner

Two prompt changes would make this phase complete in use. Neither was made, because both are prompt files and need an explicit approval:

1. `.agent/prompts/review-rules.md`: ask for the json result there, and remove the instructions from the review message.
2. `.agent/skills/project-builder.md`: tell the planner to write a `## Acceptance Criteria` section in `PLAN.md`. Until then, a plan has criteria only when its author writes that section.

## 7. Known limits

- The criteria are recorded and reviewed, not checked by a program. That is PHASE 05.
- The panel does not show the plan version, the criteria, or the structured review. That is PHASE 08.
- A request approved before this phase has no stored criteria. Its review gets none.
- The temporary index leaves unreferenced objects in the project's git store for new files. `git gc` removes them.

## 8. Next

PHASE 01F — Doctor and Stabilization. It needs its own approval.
