# PHASE 01C REPORT — Execution Parity

**Date:** 2026-12-22
**Status:** COMPLETED
**Approval:** the owner said to continue after PHASE 01B, in the session of 2026-12-22. ADR-OPEN-06 had one proposed option ("two strategies, one lifecycle", existing parallel modules kept), and it was taken as approved on that instruction. Say so if this was not the intent; the change is one commit and can be reverted.

## 1. What was done

- New `.agent/core/execution/policy.js`: the policies both build paths share.
  - `LIMITS`: parallel tasks per wave, retries, review size, run timeout. One source.
  - `planReference`: the line that ties a subtask to the approved plan.
  - `memoryBlock`: the approved rules for a step (moved from `worker.js`).
  - `retryModel`: one retry with the next stronger model.
  - `failure`: a failure in the shape of the error contract.
  - `executionResult`: the normalized result of a build attempt.
- `.agent/tools/worker.js`:
  - The serial path uses the shared helpers. Its behavior is the same.
  - The parallel path now sends the plan line and the approved rules in each task prompt, and retries a failed task once with a stronger model.
  - Both paths store a normalized `executionResult` on the request, for a build and for a failure. A check that did not run is listed as `SKIPPED`.
  - After a parallel build, success or failure, the task worktrees, the staging worktree, and the `agent009/*` branches are removed. `agent/<id>` stays.
  - `parallel-status` reports real values: whether this Node version can run it, the retry count, and the cleanup.
  - `CLAUDE_BIN_PREFIX` (a JSON list) gives leading arguments to the parallel runner, which starts claude without a shell.
- `.agent/tools/lifecycle.js`: `fail` takes the error record from the caller.
- New `.agent/ui/test/parity.test.js`: 7 cases, with the fake Claude. No real model calls.
- The existing parallel modules were not edited.

## 2. Behavior that changed

| Change | Reason |
|---|---|
| A parallel task prompt includes the plan line and the approved rules. | Parity with the serial path. |
| A failed parallel task is retried once with a stronger model, in the same worktree. | Parity with the serial path. |
| The parallel workspace is removed after the build. A failed task's uncommitted work is removed with it; its log is kept in `.agent/state/runs/`. | No leftovers; a second run no longer stops on "Workspace already exists". |
| Each build attempt records `executionResult` on the request. | Normalized result (contract from PHASE 01A). |

## 3. Decisions

- **D-027 One policy module.** The plan listed seven small files under `.agent/core/execution/`. They are one file, `policy.js`, of about 80 lines. Split it when PHASE 04 extracts the execution engine.
- **D-028 Test location.** The parity tests are in `.agent/ui/test/parity.test.js`, next to the other worker tests and the fake Claude.
- **D-029 Cleanup after the outcome is known.** Cleanup runs after the build succeeds or fails and before the final status is written, so the stored result says whether the cleanup worked.
- **D-030 Forced removal.** The worktree manager refuses to remove a worktree with uncommitted changes. For a failed task, the worker then uses `git worktree remove --force`, only on folders inside the request's own workspace.

## 4. Verification

Node v20.18.0: all suites pass — `.agent/ui/test/*.test.js` (23 files), `tests/contracts` (10), `tests/state-machine` (4), `tests/runner-hardening.test.js`, and the companion (69 passed).

Node v8.17.0: the agent tests that do not need `node:test` pass. `parity.test.js` skips itself below Node 18, because the parallel build needs Node 18.

The live `.agent/state/requests.json` has the same hash before and after the suites.

Not verified: a parallel build with the real Claude CLI. On Windows the real `claude` is usually a `.cmd` file, which the parallel runner does not start (it uses no shell). `CLAUDE_BIN` must point to an executable, with `CLAUDE_BIN_PREFIX` if needed. This limit is from before 01C.

## 5. Known limits

- The parallel path still runs no quality check (`taskCheck`). That is PHASE 01D.
- A retry runs in the worktree the failed attempt left, as the serial path does in the project folder.
- Every failure has the code `WORKSPACE_ERROR`. Codes by cause need the failure classification of PHASE 01D.

## 6. Next

PHASE 01D — Quality Baseline. It needs its own approval.
