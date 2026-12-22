# PHASE 09 — Companion

**Date:** 2026-12-22
**Status:** COMPLETED with a reduced scope: the companion tells the truth about the states that V2 added.

## What changed

- `companion/src/main/agent-events.js`: `haltOf(request)`; `diffRequests` also reacts when a build enters
  or leaves the paused or interrupted state, and handles `cancelled`.
- `companion/test/agent-events.test.js`: 1 new case, 1 new assertion.

| Request state | Companion before | Companion now |
|---|---|---|
| paused by the user | "waiting for the worker", or still working | needs you: build paused |
| paused by its budget | the same | needs you: budget reached |
| worker died (interrupted) | still working | needs you: build interrupted, continue it from the panel |
| cancelled | no event | cancelled |

## Decisions

- **D-078 Existing events and animations are reused.** `agent.needs_input` and `task.cancelled` already
  exist; no state, rig or sound was added. The rule that success shows only after work is unchanged.
- **D-079 Not built: canonical event adapter, ten new visual states, overlay, restore after restart, FPS
  tuning, RAM/CPU logging.** PHASE 04 was skipped, so there is no new event store to read; the companion
  still reads `events.jsonl` and `requests.json` by itself and works with the panel closed.

## Verification

- `node companion/test/run-all.js` on Node 24.18.0: 70 passed, 0 failed.
- The agent's own suites were not run again: no file outside `companion/` changed.

## Not verified

- The companion window itself was not started. The change is in the event mapping, which the tests cover;
  how the character looks in these states was not seen.

## Known limits

- An interrupted build is seen only after `worker.js recover` or `run-once` marks it. Until then the
  companion still shows it as working.
