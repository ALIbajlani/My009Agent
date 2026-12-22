# PHASE 04 — Core refactoring

**Date:** 2026-12-22 (done after PHASE 10, at the user's request)
**Status:** COMPLETED with a reduced scope. Code was moved; no behaviour and no test changed.

## What changed

- `.agent/core/git/git-service.js` (new): `git`, `currentBranch`, `ensureRepo`, `workTree`, `IDENTITY`.
- `.agent/core/providers/claude-provider.js` (new): `run` (was `runClaude`) and `parseResult`.
- `.agent/tools/worker.js`: uses the two modules under the same local names, so no call site changed.
  It still exports `parseResult`. 866 lines before, 795 now.
- `.agent/ui/server.js`: `readDiff` takes `workTree` from the git service. The panel no longer loads the
  worker, which removed a circular load (the worker loads the server).

## Decisions

- **D-083 Move only what two modules need.** The plan lists an execution engine with strategies and
  stages, a workspace manager, a provider interface with a mock, an event bus and store, and a split of
  `server.js`. Nothing in the finished phases needed them: the tests already drive both build paths
  through a stand-in for the claude command, and the companion reads the existing files.
- **D-084 The worker still loads `server.js`.** It uses `readRequests`, `syncAll` and `ROOT` from it.
  `syncAll` rewrites `.claude/settings.json` and the managed blocks of `CLAUDE.md` after each status
  change. Moving that is not a neutral move, so it was left. OPEN-07 stays open.

## Verification

- Node 24.18.0 and 20.18.0: 28 test files pass. Node 8.17.0: the 20 files that do not use `node:test` pass.
- `tests/contracts` and `tests/state-machine`: 148 pass. Runner hardening passes. Companion: 70 pass.
- `node .agent/tools/doctor.js` on the real agent: READY. The live `requests.json` is unchanged.
- No test file was edited in this phase.

## Not verified

- A build with the real Claude command through the moved runner. The stand-in goes through the same code.

## Known limits

- Other tools (`staged-parallel-integration.js`, `isolated-worktree-manager.js`, the hooks) still call git
  by themselves.
- `server.js` is 1,090 lines and `lifecycle-actions.js` is 1,029, above the 800-line guide.
