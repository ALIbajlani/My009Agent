# PHASE 06 — Budget

**Date:** 2026-12-22
**Status:** COMPLETED with a reduced scope. Only the budget part of the plan's PHASE 06 was built.

## What changed

- `.agent/core/budget/budget.js` (new): `check(request, defaults)` returns `ok`, `warning` or `exceeded`;
  `defaults(stateDir)` reads `.agent/state/budget.json`.
- `.agent/tools/worker.js`: the serial task loop checks the budget before each task. New command
  `budget <id> <calls>`.
- `.agent/ui/index.html`: the request card shows the budget, and why a build stopped on it.
- `.agent/ui/test/recovery.test.js`: 2 new cases (8 in all).

## Decisions

- **D-067 One unit: model calls.** The plan lists `maxAttempts`, `maxDuration`, `maxModelCalls`,
  `maxParallel`. Attempts, the time limit of one call, and parallel width already exist as fixed limits in
  `policy.js`. Cost stays information only, as the plan says.
- **D-068 A budget stop is a pause.** It uses the pause and resume of PHASE 03. Nothing is lost; the user
  raises the budget and resumes. Resume with the same budget stops again at once.
- **D-069 No limit by default.** Existing requests behave as before.
- **D-070 Not built: context builder, routing history, plan impact analysis.** Each task prompt already
  names its affected files, the router already records its reason on the request, and usage is already
  kept per call. No request has shown a need for more. `routing.test.js` and `route.js` are unchanged.

## Verification

- Node 24.18.0 and 20.18.0: 28 test files pass. Node 8.17.0: the 20 files that do not use `node:test` pass.
- `tests/contracts` and `tests/state-machine`: 148 pass. Runner hardening passes. Companion: 69 pass.
- The live `requests.json` is unchanged.

## Not verified

- A real Claude build. The fake Claude reports usage for every call.
- The card lines in a browser.
- OPEN-10: the model ids in `route.js` were not checked against the installed Claude CLI. They are still
  `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-fable-5-1`; `.agent/state/models.json`
  can override them.

## Known limits

- Serial builds only. A parallel build does not check the budget.
- The check is between tasks: one task with a retry and a repair can pass the limit by a few calls.
- A call that ends without a usage record is not counted (marked `shortcut:` in `budget.js`).
- The budget is raised from the command line only; the panel shows it but has no field for it.
- The review's calls count toward the same budget, but a review is never stopped by it.
