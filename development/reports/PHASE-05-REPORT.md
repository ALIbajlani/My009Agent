# PHASE 05 — Quality gates and profiles

**Date:** 2026-12-22
**Status:** COMPLETED, smaller than the plan (see Decisions).

## What changed

- `.agent/core/quality/profiles.js` (new): `detect(folder)` and `checks(folder, request, changedFiles)`.
- `.agent/core/quality/quality-adapter.js`: a third fixed check, `compat`, which runs
  `.agent/hooks/pre-commit-check.js` by hand on a list of files. The hook file itself is unchanged.
- `.agent/tools/worker.js`: `finalChecks` and `changedFilesOf`; called at the end of the serial build and,
  in a parallel build, on the staging worktree before the request branch is created. The request
  records `qualityProfile`.
- `.agent/ui/index.html`: the request card shows the project type.
- `.agent/ui/test/quality.test.js`: 5 new cases, 2 changed (14 in all).

## Behaviour that changed

1. A request **without** `taskCheck` whose project has a real `npm test` script and installed packages is
   now tested at the end. A failing test stops the request (`QUALITY_FAILED`). Before, it went to review.
2. A single build (no task plan) **with** `taskCheck` now runs the check. Before, it was recorded as skipped.
3. A parallel build runs the check a third time, on the merged result. If it fails, no `agent/<id>` branch
   is made.
4. An SPFx project fails its build when a changed file breaks an `error` rule of the compatibility hook.

## Decisions

- **D-062 Two final checks, not a nine-stage engine.** Lint, build, type and coverage stages need a command
  per project that nobody has asked for. The adapter still starts fixed commands only.
- **D-063 The commit hook is not changed.** OPEN-08 needs itemized approval for hook edits. The SPFx rules
  are reused by running the hook script by hand, so no rule was moved. The hook still checks every commit
  in this workspace, whatever the project type.
- **D-064 A default check is skipped when packages are missing.** A project that declares dependencies and
  has no `node_modules` is recorded as SKIPPED, not failed for the wrong reason. A check the operator
  chose always runs.
- **D-065 No repair attempt after a final check fails.** The per-task check already has one. The request
  fails and the log path is in the result.
- **D-066 No coverage tool, no SPFx fixture project, python is detected only.** No check runs for python.

## Verification

- Node 24.18.0 and 20.18.0: 28 test files pass. Node 8.17.0: the 20 files that do not use `node:test` pass.
- `tests/contracts` and `tests/state-machine`: 148 pass. Runner hardening passes. Companion: 69 pass.
- The live `requests.json` is unchanged.

## Not verified

- A real SPFx project and a real project with installed packages. The tests use small fixture folders.
- A real Claude build. The fake Claude was used.
- No independent code review.

## Known limits

- The final check is not repaired by the model (D-065).
- `compat` checks at most 200 changed files (marked `shortcut:` in `profiles.js`).
- `compat` reads `warning` rules as passing, the same as the hook.
- On resume, the changed files are compared with the base branch, which is what the review sees too.
