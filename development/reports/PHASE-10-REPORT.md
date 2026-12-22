# PHASE 10 — Release

**Date:** 2026-12-22
**Status:** COMPLETED with a reduced scope.

## What changed

- `.agent/VERSION`: `2.0.0`. `doctor.js` has a `version` row; `install-agent.js` prints the version and
  the version it replaced.
- `CHANGELOG.md` (new): what version 2 adds, how to upgrade, what changed in behaviour, known limits.
- `.agent/ui/test/installer.test.js`: 1 new case (8 in all): installing over an older install replaces the
  code and the version and keeps `.agent/state/` and `.agent/memory/`.

## Independent code review of PHASE 05 to 09

A separate reviewer read the changes from commit `5878eb7`. It found no critical issue and 9 others.
All 9 are fixed in this phase, each with a test where a test is possible.

| # | Found | Fix |
|---|---|---|
| 1 | In a parallel build the automatic project check was always skipped: the staging worktree has no `node_modules` | `profiles.js` looks for the packages in the project folder (`depsFrom`) |
| 2 | A changed file with a non-ASCII name was dropped from the SPFx rules: git quotes such names | `git diff --name-only -z` |
| 3 | `npm test` of a create-react-app project waits in watch mode until the time limit | checks run with `CI=true` |
| 4 | The automatic `npm test` runs code the build wrote, without the user choosing it | off by default; on with `autoProjectCheck` in `.agent/state/quality.json` (D-080) |
| 5 | The panel said "resume started" when the worker would refuse | the panel refuses with the reason (HTTP 409) |
| 6 | "Show changes" could show another request's work when two requests share a folder | refused unless the folder is on the request's branch |
| 7 | The budget prompt was pre-filled with 0, which removes the limit | pre-filled with the current limit |
| 8 | Pause and resume buttons were shown for a parallel build, where they do nothing | hidden; cancel stays |
| 9 | Rule use counted rules that the size limit had dropped from the prompt | only the rules in the prompt are counted |

Finding 3 rests on the reviewer's knowledge of react-scripts; it was not reproduced with a real
create-react-app project. The fix is tested with a script that reads `CI`.

## Decisions

- **D-080 The automatic project check is opt-in.** This reverses part of D-062/D-064 of PHASE 05. A build
  runs with edit permission only; running its tests by default would run its code as the user.
- **D-081 The upgrade is the installer.** It already replaces code and skips `.agent/state`,
  `.agent/memory` and custom hooks. No upgrade manager with backup and rollback was built: the installer
  changes no data, so there is nothing to roll back. The request store already backs up `requests.json`
  before its first import.
- **D-082 No benchmark suite, no git tag.** A benchmark with real models needs the user's approval and
  budget. The tag is the user's to create.

## Verification

- Node 24.18.0 and 20.18.0: 28 test files pass. Node 8.17.0: the 20 files that do not use `node:test` pass.
- `tests/contracts` and `tests/state-machine`: 148 pass. Runner hardening passes. Companion: 70 pass.
- `node .agent/tools/doctor.js` on the real agent: READY, version 2.0.0.
- The live `requests.json` is unchanged.

## Not verified

- The control panel in a browser, and the companion window.
- A build and a review with the real Claude command.
- An upgrade of a real 1.x project (the test uses a small fixture).
- The reviewer did not review the tests, the state-machine writer, or PHASE 10 itself.
