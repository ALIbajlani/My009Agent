# PHASE 08 — Control panel: first slice

**Date:** 2026-12-22
**Status:** COMPLETED with a reduced scope, in two slices (see the end of this file).

## Why now

The user chose to skip PHASE 04 (core refactoring, no behaviour change) and asked for what is most useful.
Phases 01E to 03 added acceptance criteria, structured reviews, quality checks, and pause, resume and
cancel. All of these could be seen or used only from the command line.

## What changed

- `.agent/ui/index.html`: `detailBlock(r)` and `controlButtons(r)`, used by each request card. New labels
  for cancelled, paused and interrupted requests.
- `.agent/ui/server.js`: `controlRequest(id, action)` and the route `POST /api/requests/<id>/control`.
- `.agent/ui/panel.css`: four rules for the detail block, logical properties only.
- Tests: two cases in `recovery.test.js`, one assertion in `memory.test.js`.

## Decisions

- **D-058 The panel calls the worker's commands.** `pause` and `cancel` run `worker.js` and wait;
  a refusal from the worker is returned as HTTP 409 with its message. No second copy of the rules.
- **D-059 Resume is started and not awaited.** A build is long. The panel starts `worker.js resume <id>`
  detached and shows progress on its normal refresh. If the worker refuses, the panel does not show why.
- **D-060 Same session rule as approvals.** The control route needs the session cookie from the `?k=` link.
- **D-061 Buttons only where they can work.** Project and update requests that are approved, running,
  paused or interrupted. Pause appears only while a build runs.

## Verification

- Node 24.18.0 and 20.18.0: 28 test files pass. Node 8.17.0: the 20 files that do not use `node:test` pass.
- `tests/contracts` and `tests/state-machine`: 148 pass. Runner hardening passes. Companion: 69 pass.
- A panel on temporary data, over HTTP: no cookie 403; unknown action 400; unknown request 404; pause on a
  build that is not running 409 with the worker's message; cancel 200 and the request became cancelled.
- The live `requests.json` is unchanged.

## Not verified

- The page was not opened in a browser (the browser extension was not connected). The card functions were
  run in Node with sample data; layout, RTL and dark mode were not seen.
- Resume and pause from the panel on a real running build.

## Not done from the plan's PHASE 08

Timeline of events, cost and token view, diff view, doctor view, database status view.

---

# Second slice (2026-12-22, after PHASE 05 to 07)

## What changed

- `.agent/ui/server.js`: `readDiff(id)` and the route `GET /api/requests/<id>/diff`; `controlRequest`
  accepts the action `budget` with `calls`.
- `.agent/tools/worker.js`: exports `workTree`.
- `.agent/ui/index.html`: "show changes" button on a built or reviewed request, shown in the plan viewer;
  "change the budget" button on a request that stopped on its budget.
- `.agent/ui/test/recovery.test.js`: 1 new case (9 in all).

## Decisions

- **D-075 The changes view reads the tree the review reads.** A first version used `git diff <base>` and
  showed new files by name only; the test found it. It now uses the worker's `workTree`, without touching
  the git index. Cut at 200,000 characters.
- **D-076 Names from the state file are checked before git sees them.** A branch name that starts with
  `-` is refused, so it cannot be read as a git option. The diff route is read-only and needs no session,
  like the plan route; the panel listens on 127.0.0.1 only.
- **D-077 Not built: SSE, task graph, run history comparison, doctor view, timeline, cost dashboard.**
  The page already refreshes itself, `dashboard.html` already shows worker events, and the card already
  shows usage. OPEN-11 (`subagents` stays null) is unchanged.

## Verification

- Node 24.18.0 and 20.18.0: 28 test files pass. Node 8.17.0: the 20 files that do not use `node:test` pass.
- `tests/contracts` and `tests/state-machine`: 148 pass. Runner hardening passes. Companion: 69 pass.
- The live `requests.json` is unchanged.

## Not verified

- Still not opened in a browser: the two new buttons, the viewer with a long diff, RTL and dark mode.
- The diff of a parallel build (commit to commit) has no test of its own.
