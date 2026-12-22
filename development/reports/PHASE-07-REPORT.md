# PHASE 07 — Memory phase 2

**Date:** 2026-12-22
**Status:** COMPLETED with a reduced scope. The existing memory was extended, not rebuilt.

## What changed

- `.agent/ui/server.js`: `renewDecision(id, body)` and the route `POST /api/memory/decisions/<id>/renew`.
  The memory state gives `used` and `last_used` for each rule.
- `.agent/tools/memory.js`: `stats()` and `recordUse(rules)`, stored in `.agent/memory/stats.json`.
- `.agent/core/execution/policy.js`: `memoryBlock` counts the rules it gives to a build.
- `.agent/ui/index.html`: use count on each rule, and a renew button.
- `.agent/ui/test/memory.test.js`: 2 new cases, 2 new assertions (16 in all).

## What stayed as it was

HMAC-signed decisions and the key in `~/.agent009/memory.key`, the forbidden-rule filter, five rules at
most, 90 days by default, the proposal threshold, the distiller (writes lessons and proposals only),
`CLAUDE.md`, the hooks, the permissions. `decisions.jsonl` is still written by the panel only.

## Decisions

- **D-071 A renewal is an appended signed line.** Same id, later `expires_at`, same `approved_at`, so the
  "did not stop the repeat" mark keeps working. A revoked rule cannot be renewed.
- **D-072 Use counts are information only.** They are not signed and do not change which rules are chosen.
  A count that cannot be written never stops a build.
- **D-073 Two of the acceptance criteria were already met.** Unsigned lines are ignored and counted
  (`decisions().invalid`, shown in the panel), and a repeated error after approval is visible
  (`ineffective`). They were not rebuilt.
- **D-074 Not built: success memory, the evaluated/revised/retired states, memory search, `memory.*`
  events, migration to the database.** The memory holds a handful of rules per machine; files are enough,
  and OPEN-09 (where the key lives) does not need an answer while nothing moves.

## Verification

- Node 24.18.0 and 20.18.0: 28 test files pass. Node 8.17.0: the 20 files that do not use `node:test` pass.
- `tests/contracts` and `tests/state-machine`: 148 pass. Runner hardening passes. Companion: 69 pass.
- The live `requests.json` is unchanged. The live memory files were not touched.

## Not verified

- The memory tab in a browser.
- No independent code review.

## Known limits

- Only builds are counted. Rules given to a session by the inbox hook are not counted; that needs a hook
  change, which needs its own approval.
- The renew button always gives 90 days. The route accepts `days`.
- Two builds at the same moment can lose one count (read, add, write). It is a count for information.
