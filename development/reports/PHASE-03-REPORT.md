# PHASE 03 REPORT — Recovery and Resume

**Date:** 2026-12-22
**Status:** COMPLETED, in a smaller form than the plan (section 3)
**Approval:** the owner said to start and continue ("ابدء واكمل") when asked whether to start PHASE 03, in the session of 2026-12-22.

## 1. What was done

New commands of `.agent/tools/worker.js`:

| Command | What it does |
|---|---|
| `recover` | Finds builds whose worker is gone and marks them `interrupted`, with the reason. It restarts nothing. `run-once` and `resume` run it first. |
| `resume <id>` | Continues a paused or interrupted serial build in the same attempt, after the tasks that are already completed. |
| `pause <id>` | Asks a running build to stop. The worker stops after the task it is on. |
| `cancel <id> [reason]` | Cancels a request. A running worker stops before its next task. The branch is kept. |
| `status <id>` | Prints the four statuses, the completed tasks, the worker, and whether it is alive. |

How it works:

- A build records its worker (`worker.pid`, `worker.startedAt`) and its attempt (`activeExecutionId`) when it starts.
- A worker is dead when its process is not running. A build with no recorded worker is dead after two hours without a change.
- The checkpoint is the list `completedTasks`, written after each task since before this phase. `resume` skips those tasks.
- A paused or interrupted build is not picked up by `run-once`. Only `resume` continues it.
- `.agent/tools/lifecycle.js`: `resume`, `pause`, `interrupt`, `cancel`. The state machine already had these transitions (PHASE 01B).
- A failure caused by a quality check has the category `TEST`.
- New `.agent/ui/test/recovery.test.js`: 4 cases. One kills a real worker process in the middle of a task.

## 2. Behavior that changed

| Change | Reason |
|---|---|
| A new build starts with an empty `completedTasks` list. | The list is the checkpoint of the attempt. Before, a second build kept the list of the first one until its first task ended. |
| `run-once` first marks dead builds as interrupted. | A dead build no longer stays `running` for ever. |

## 3. Decisions, and where this differs from the plan

- **D-052 No checkpoint manager, recovery manager, or journal modules.** The checkpoint is `completedTasks`, and the journal is the transition events, now also in the database. The recovery code is about 70 lines in `worker.js`.
- **D-053 The lease is the worker's process id, not a heartbeat.** The serial worker waits for the model in one blocking call and cannot write a heartbeat meanwhile. A process id is checked exactly. Limit: it works on one machine, and a new process could get the id of a dead worker.
- **D-054 A parallel build is not continued from the middle.** Its work folders are per run. It is run again as a whole.
- **D-055 Pause and cancel act between tasks.** The worker does not stop the model in the middle of a task. A single build without a task plan can therefore not be paused once it has started.
- **D-056 Failure classification is partial.** Only `TEST` is set. The other categories (ENV, DEPENDENCY, IMPLEMENTATION, CONTEXT, REQUIREMENTS, TIMEOUT) need the failure analysis of PHASE 06.
- **D-057 The retry policy is unchanged.** One retry with a stronger model for a task, one repair for a failed check (PHASE 01C and 01D). No retry happens after an interruption without `resume`.

## 4. Verification

| Runtime | Result |
|---|---|
| Node v24.18.0 | `.agent/ui/test/*.test.js` 28 files pass (`recovery.test.js` 4 passed); `tests/contracts` and `tests/state-machine` 148 passed; `tests/runner-hardening.test.js` pass; companion 69 passed |
| Node v20.18.0 | 28 files pass |
| Node v8.17.0 | the 21 files that do not need `node:test` pass, `recovery.test.js` included |

The live `.agent/state/requests.json` has the same hash before and after. No live request is in a running state, so `recover` will not change any of them.

Not verified: a kill during a build by the real Claude CLI; a power loss (only a killed process was tested); resume of an update request.

## 5. Known limits

- After a worker is killed, the model process it started may still run for a while and write files. `resume` then builds the interrupted task again in the same folder.
- `cancel` keeps the request branch and the files. Nothing is deleted.
- The panel has no buttons for these commands (PHASE 08).

## 6. Next

PHASE 04 — Core Refactoring. It needs its own approval.
