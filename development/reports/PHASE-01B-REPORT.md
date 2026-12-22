# PHASE 01B REPORT — State Machine

**Date:** 2026-12-22
**Status:** COMPLETED
**Approval:** the owner approved completing PHASE 01B in the session of 2026-12-22 (wiring into `worker.js`, `requests.js`, `server.js`).

## 1. What was done

Step A (2026-12-20, an earlier session): the pure modules and their tests.

- `.agent/core/state-machine/`: `transition-rules.js`, `transition-result.js`, `legacy-state-adapter.js`, `lifecycle-actions.js`, `request-state-machine.js`, `guarded-request-writer.js`, `index.js`.
- `tests/state-machine/`: 4 files, 57 cases.

Step B (2026-12-22): wiring into the runtime.

- New `.agent/tools/lifecycle.js`: the one module the runtime calls to change a request's status. It maps each change to a named action of the state machine and collects the evidence the action needs (plan hash, execution id, artifact identity, review identity).
- `.agent/ui/server.js`: create, approve or reject, and delete go through `lifecycle.js`. A refused change becomes an HTTP error with the machine's reason.
- `.agent/tools/requests.js`: `plan`, `done`, and `reject` go through `lifecycle.js`. A refused change prints the reason and exits with code 5.
- `.agent/tools/worker.js`: start, fail, built, reviewed, and finish go through `lifecycle.js`, in both the serial and the parallel path. Other fields (model, usage, task plan) use the guarded metadata patch.
- `guarded-request-writer.js`: folder creation no longer relies on `mkdirSync({ recursive })`, which Node 8 ignores.
- New `.agent/ui/test/lifecycle.test.js`: 8 integration cases.

No direct status write remains in the three runtime files. `server.writeRequests` is still exported because existing tests seed data with it; no runtime code calls it.

## 2. Behavior that changed

| Change | Reason |
|---|---|
| A request that is awaiting approval, approved, running, built, or reviewed cannot be deleted. | F-SM-006. Pending, rejected, failed, and done requests can still be deleted. |
| A plan file changed after approval stops `run-once` with `PLAN_HASH_MISMATCH`. The request stays approved. | CS-03. Restore the plan, or submit it again for approval. |
| A plan file edited between `requests.js plan` and the approval is recorded as plan version 2, then approved. | The user approves what the panel shows at that moment. |
| Each accepted change appends events to `.agent/state/transition-events.jsonl`. | CS-19. The legacy streams are unchanged. |
| A record gains `workflowProfile`, the four status axes, `rowVersion`, and evidence objects on its first change. `status` is kept as the compatibility view. | Additive; no migration of live data. |

Everything else is as before: CLI commands and flags, the session link, the review gate, the reviewed-tree check in `finish`, the refusal to overwrite a broken `requests.json`, and the block on closing a project by hand.

## 3. Decisions

- **D-022 Plan hash without a plan file.** A request with no plan file on disk uses a hash of its text. This keeps records from before the state machine, and tests that seed them, working.
- **D-023 Where the plan file is verified.** Only at the start of a build. Later steps pass the approved hash, so a builder that edits the plan file during the build does not fail its own build.
- **D-024 Artifact identity.** Serial builds record the staged tree (`git add -A`, `git write-tree`). Parallel builds record the staging commit. A review replaces the artifact with the tree it reviewed, because fixes after a blocking review change the tree.
- **D-025 File locations.** The guarded writer is `guarded-request-writer.js` (the plan named it `transition-writer.js`). The integration tests are in `.agent/ui/test/lifecycle.test.js`, next to the other tests that use the fake Claude, instead of `tests/integration/`.
- **D-026 Push permission (ADR-OPEN-01).** The owner removed the `git push` deny rule on 2026-12-20. The three tests that expected it now check the merge rule. The worker still never pushes.

## 4. Verification

Node v20.18.0:

| Suite | Result |
|---|---|
| `.agent/ui/test/*.test.js` (23 files) | all pass |
| `tests/contracts/*.test.js` (10 files) | all pass |
| `tests/state-machine/*.test.js` (4 files) | all pass |
| `tests/runner-hardening.test.js` | pass |
| `companion/test/run-all.js` | 69 passed, 0 failed |

Node v8.17.0: the agent tests that do not need `node:test` all pass, including `lifecycle.test.js`. The `node:test` suites and `runner-hardening` do not run on Node 8, as before.

The live `.agent/state/requests.json` has the same hash before and after the suites.

Not verified: a build with the real Claude CLI, and the panel in a browser. Coverage was not measured.

## 5. Known limits

- `finish` commits in git before it asks the state machine. If the machine refused at that point, the commit would already exist. This order is from before 01B.
- `fail` records every failure with the code `WORKSPACE_ERROR`. Finer codes belong to PHASE 01C.
- The stuck request `req-mvmdigak-gm` was left as it is.
- The lock is a file lock for one machine, not a database transaction (PHASE 02).

## 6. Next

PHASE 01C — Execution Parity. It needs its own approval and a decision on ADR-OPEN-06.
