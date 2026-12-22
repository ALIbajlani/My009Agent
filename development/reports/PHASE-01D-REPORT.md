# PHASE 01D REPORT — Quality Baseline

**Date:** 2026-12-22
**Status:** COMPLETED
**Approval:** the owner said to continue ("تمام اكمل") when asked whether to start PHASE 01D, in the session of 2026-12-22.

## 1. What was done

- New `.agent/core/quality/quality-adapter.js`: the one quality check that both build paths run.
  - It runs the fixed command chosen by the request's `taskCheck` value: `npm-test` runs `npm test`, `node-test` runs `node --test`. A model never writes the command.
  - It returns a normalized result with one of five statuses: `PASS`, `FAIL`, `SKIPPED`, `NOT_APPLICABLE`, `ERROR`.
  - `SKIPPED` is not `PASS`. `FAIL` and `ERROR` block the step. `SKIPPED` and `NOT_APPLICABLE` do not block.
  - Not requested gives `SKIPPED`. A request that builds no code gives `NOT_APPLICABLE`. An unknown value, a time limit (10 minutes), or a command that cannot start gives `ERROR`.
  - It writes the output to `.agent/state/runs/<id>-<task>-check.log`, the same path as before.
- `.agent/core/execution/policy.js`: `repairModel` and `repairPrompt`, shared by both paths.
- `.agent/tools/worker.js`:
  - The inline `taskCheck` function is removed. The serial path calls the adapter with the same trigger as before (a task plan, `taskCheck` set, and a successful task run).
  - The parallel path now runs the same check inside each task worktree, after the task run and before the task is committed. A failed check gets one repair attempt with the next stronger model, as in the serial path.
  - Both paths store one quality row per task in `executionResult.quality`.
  - A build that a check stopped has the error code `QUALITY_FAILED`.
  - `parallel-status` reports `runsTaskCheckPerTask: true`.
- New `.agent/ui/test/quality.test.js`: 9 cases, with the fake Claude and small temporary projects. No real model calls.

## 2. Behavior that changed

| Change | Reason |
|---|---|
| A parallel build runs the quality check for each task when `taskCheck` is set. | Parity with the serial path. |
| `npm-test` now starts npm on Windows. | Before, the worker started `npm` without a shell, which Windows cannot do. The check always failed there, whatever the tests said. |
| Only a `FAIL` gets a repair attempt. An `ERROR` stops the step at once. | A model cannot repair an unknown check value or a time limit by editing code. Before, every non-zero result got a repair attempt. |
| A failure caused by a check has the code `QUALITY_FAILED`, not `WORKSPACE_ERROR`. | The cause is known. |

## 3. Decisions

- **D-031 Test location.** The plan named `tests/unit/` and `tests/integration/`. The tests are in `.agent/ui/test/quality.test.js`, next to the other worker tests and the fake Claude, as in 01B and 01C. The test projects are made in a temporary folder at run time, so there is no `tests/fixtures/quality-projects/` folder.
- **D-032 One commit.** The plan asked for the serial and the parallel call sites in separate commits. They are in one commit, because they share the new helpers. Reverting it restores the inline serial check.
- **D-033 Dependencies of the project for a task worktree.** A task worktree has no `node_modules`. The check in a worktree gets the main project's `node_modules` through `NODE_PATH` and its `.bin` folder through the path variable. Nothing is copied or installed.
- **D-034 No profile check in the worker.** The worker builds only `project` and `update` requests, and those are always engineering requests. The adapter supports `NOT_APPLICABLE`, and the worker does not pass it yet.

## 4. Verification

Node v20.18.0: all suites pass — `.agent/ui/test/*.test.js` (25 files; `quality.test.js` 9 passed), `tests/contracts` and `tests/state-machine` (148 cases), `tests/runner-hardening.test.js`, and the companion (69 passed).

Node v8.17.0: the agent tests that do not need `node:test` pass. `quality.test.js` passes 6 cases and skips the 3 that need Node 18 (the parallel build, and `node --test`).

The live `.agent/state/requests.json` has the same hash before and after the suites.

Not verified: a check on a real project with real dependencies (for example a Jest project) in a task worktree; a build with the real Claude CLI.

## 5. Known limits

- The check in the parallel path runs synchronously. While it runs, the worker does not read the output of the other task. Checks that take minutes will slow a parallel build.
- If a check writes files into the task worktree (for example a coverage folder), the worktree guard rejects the task for changes outside its declared files. The task fails; nothing is committed.
- On Windows, the time limit stops the shell that started `npm test`. The test processes it started may run until they end by themselves.
- A single build without a task plan does not run the check, as before. It records `SKIPPED`.
- This is the baseline only: one check per task. Lint, type check, build, and coverage stages are PHASE 05.

## 6. Next

PHASE 01E — Plans and Reviews. It needs its own approval.
