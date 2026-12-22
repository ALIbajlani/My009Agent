# STATE_MODEL — current (as-built) request lifecycle

> PHASE 00 artifact. Sources: `server.js`, `requests.js`, `worker.js`, `memory-distiller.js`,
> live `.agent/state/requests.json`. All CONFIRMED unless marked ASSUMPTION.

## 1. Statuses that actually exist

Observed in code and live data:

```
pending, awaiting_approval, approved, rejected, running, built, reviewed, done, failed
```

- There is **no enum, schema, or transition table** anywhere in the codebase.
- Any module may write any string into `status`; only two guards exist:
  - `server.js` `decideRequest` (L271–283): only `awaiting_approval → approved|rejected`.
  - `requests.js` `setStatus` (L88–105): refuses `done` when `kind === 'project'` (L95–98).
- Statuses required by the V2 master plan that are **never written today**: `planning, queued, paused,
  validating, reviewing, blocked, rework, verified, committed, ready_to_merge, merged, interrupted,
  cancelled, waiting_for_user, timed_out, budget_exceeded`.
- Live store (9 requests): `rejected` ×1 (hook), `done` ×7 (skills/project/update), `reviewed` ×1
  (project, verdict `BLOCKER`, model `claude-opus-5-5`) — the `reviewed`+BLOCKER record is a
  de-facto stuck state because no mechanism moves it to rework/blocked/cancelled.

## 2. Who writes status (CONFIRMED)

| Writer | File | Function / line | Transition written | Guard / validation |
|---|---|---|---|---|
| Dashboard create | `.agent/ui/server.js` | `createRequest` (241–268) | `(new) → pending` | validates `kind`, `text`, `name`, update target |
| Dashboard decision | `.agent/ui/server.js` | `decideRequest` (271–283) | `awaiting_approval → approved \| rejected` | requires `awaiting_approval`, sets `decidedAt` |
| Requests CLI plan | `.agent/tools/requests.js` | `setPlan` (70–86) | `* → awaiting_approval` | writes plan file and `folder`; does not check prior status |
| Requests CLI status | `.agent/tools/requests.js` | `setStatus` (88–105) | `* → done \| rejected` (and others via API) | blocks `done` for `kind === 'project'` |
| Worker serial start | `.agent/tools/worker.js` | `runOnce` (264–384) | `approved → running` | selects `approved` project/update only; writes `running` before build |
| Worker serial end | `.agent/tools/worker.js` | `runOnce` (382 / 370–375) | `running → built` / `running → failed` | no transition validation; failure may leave partial state |
| Worker parallel | `.agent/tools/worker.js` | `parallelBuild` (387–451) | `approved → (running, optional) → built` | `approved` check L393; writes `built` with parallel fields L443–445 |
| Worker review | `.agent/tools/worker.js` | `review` (453–498) | `built \| reviewed → reviewed` | requires status `built` or `reviewed` L455; writes verdict `OK\|BLOCKER\|NONE` |
| Worker finish | `.agent/tools/worker.js` | `finish` (500–533) | `reviewed → done` | requires `reviewed` + verdict `OK`; parallel branch head check L508; serial branch + `reviewedTree` check L514–521 |
| Dashboard delete | `.agent/ui/server.js` | `deleteRequest` (385–390) | removes record entirely | any status; no audit |

There is no central writer. `worker.js update()` (L76–85) rewrites the entire `requests.json` after
reading it fresh, and also calls `server.syncAll()` (L512–518) as a side effect.

## 3. Actual lifecycle — project/update requests (serial)

```
pending ──(agent writes plan via requests.js setPlan)──▶ awaiting_approval
awaiting_approval ──(dashboard decideRequest approve)──▶ approved
                     └─(reject)──────────────────────────▶ rejected
approved ──(worker.js run-once)──▶ running ──▶ built ──(worker review)──▶ reviewed(OK|BLOCKER|NONE)
built ──(worker review; may re-review)──▶ reviewed
reviewed(BLOCKER) ── stays reviewed; memory distillation runs; no blocked/rework state
reviewed(OK) ──(worker finish; serial commits, returns to base branch)──▶ done
any failure in run-once ──▶ failed
```

Notes:
- `planning` is never set; the "plan" is written by the agent or `requests.js plan`, which jumps directly
  to `awaiting_approval`.
- There is no `queued`, `paused`, `cancelled`, `interrupted`, or `timed_out` handling; killing the worker
  leaves `running` indefinitely (confirmed by telemetry's "unconfirmed after 90 s" heuristic in
  `telemetry.js build`, L76–139).
- `done` for projects is only reachable via `worker finish`; manual `requests.js done` is blocked for projects.
  Non-project kinds (`hook`, `mode`, `skill`, `other`) reach `pending → done` or `rejected` directly with
  no approval step (see §5).

## 4. Actual lifecycle — parallel build (`parallel-build`, opt-in)

```
pending → awaiting_approval → approved
approved ─(worker parallel-build; preconditions: taskPlanFile+taskPlanHash, branch absent, clean tree)
   → staged parallel execution (agent009/stage-<runId>; per-task worktrees/branches)
   → publish agent/<id> at staging commit → status built (+ parallelStaged, parallelCommit, parallelBaseCommit)
built ─(worker review; verifies branch == parallelCommit; reviewedTree = '')
   → reviewed(OK|BLOCKER)
reviewed(OK) ─(worker finish; only verifies branch head == parallelCommit)──▶ done
   note stored: "Reviewed commits on <branch>. Not merged to base branch."
```

Key inconsistencies vs. serial (documented in `V2-GAP-ANALYSIS.md`):
1. Parallel build executes **without** memory `rulesFor`, without escalation retry, without `taskCheck`
   (quality gate), and without the project-builder skill/plan prompt content used by `buildTask`/serial.
2. Serial `review` stages the change (`git add -A`) and stores `reviewedTree`; parallel `review` stores
   `reviewedTree: ''` — so "changed after review" detection differs between modes.
3. Serial `finish` creates the commit and switches back to `baseBranch`; parallel `finish` creates nothing
   and keeps the project on its branch (the commit lives on `agent/<id>`).
4. `merged` has no producer in either mode; both modes deliberately end at "branch not merged, merge manually".
5. `parallelBuild` publishes `agent/<id>` but staging branch/worktrees remain on disk; no cleanup path in
   production code.

## 5. Actual lifecycle — non-project requests (`hook`, `mode`, `skill`, `other`)

- Created `pending` via dashboard (`createRequest`, `server.js` L241–268).
- No plan/approval requirement in code: `requests.js` CLI `done`/`reject` (L119–121) accepts any kind
  and `setStatus` only blocks `done` for `kind === 'project'`.
- Skill requests may carry `name`; the agent performs the work and records result via `requests.js done`.
- Live evidence: `skill`, `hook`, and `update` requests with status `done`/`rejected` exist with no
  `awaiting_approval`/`decidedAt` trace.

Implication for V2: the Section 7 state machine assumes all requests pass
`pending → planning → awaiting_approval → approved → ...`. That flow does not match non-project kinds.
The plan must define whether non-project kinds use a fast-path (e.g. `pending → approved → running → done`
or immediate execution) or are excluded from the approval-gated map.

## 6. Mapping current statuses to V2 states

| Current status | V2 equivalent (proposed) | Notes |
|---|---|---|
| `pending` | `pending` | Before planning. |
| (never set) | `planning` | Producer would be a new planner step; today planning is agent-driven. |
| `awaiting_approval` | `awaiting_approval` | Direct match; plan versioning absent. |
| `approved` | `approved` (then `queued`) | No queue exists today; `queued` would be transient. |
| `running` | `running` | No `paused`, `waiting_for_user`, `timed_out`, `interrupted` producers. |
| `built` | `built` | Serial or parallel staged. |
| (no equivalent) | `validating` | Optional `taskCheck` is not a state today. |
| `reviewed` | `reviewing` (transient) → `verified` (verdict OK) or `blocked` (verdict BLOCKER) | `reviewed` conflates outcome; `verdict` field carries the distinction. |
| `reviewed` + verdict BLOCKER | `blocked` → `rework` → `running` | Missing entirely. |
| `reviewed` + verdict OK | `verified` → `committed` → `ready_to_merge` | In serial, commit happens at `finish`; in parallel, commits already exist before review — `committed` timing differs by mode. |
| `done` (after finish) | `committed`/`ready_to_merge` (serial) or `verified` (parallel) | `done` currently means two different git states depending on mode. |
| (no equivalent) | `merged` | Never automatic; human/external action only. |
| `rejected` | `rejected` | V2 lists `rejected → planning \| cancelled`; today rejected is terminal. |
| `failed` | `failed` | V2 allows `failed → rework \| cancelled`; no rework producer today. |

### Compatibility requirements for legacy states (finding F-SM-004)

Any V2 state machine must load existing `requests.json` records with statuses `done`, `rejected`,
`reviewed`, `built`, etc. without throwing. Recommended approach:
- Treat `done` as terminal-compatible: map for read/reporting to `ready_to_merge` when
  `verdict === 'OK'` and `parallelStaged === true`, else to `committed` (serial commit present) — or keep
  `done` as a legacy terminal alias that only accepts reads.
- Treat `reviewed` + `verdict BLOCKER` as `blocked`; `reviewed` + `OK` as `verified`; `reviewed` + `NONE`
  as `blocked`/`failed` (review error).
- `pending/awaiting_approval/approved/running/built/failed/rejected` map 1:1 by name.
- Document the mapping in `.agent/contracts/request.schema.json` + a one-time normalizer, not by rewriting
  live data (golden rule 6).

## 7. Transition table status vs. master plan §7

The master plan `TRANSITIONS` map covers 22 states; the current code covers 9. Every V2 transition is
therefore `NOT_IMPLEMENTED` at the state-machine level, with these planning conflicts to resolve:

1. `verified: ['committed']` is the only outgoing transition. `reviewed`+OK must reach `verified`, and
   serial/parallel disagree on when `committed` happens (serial: at finish; parallel: before review).
2. `merged` has no incoming producer except `ready_to_merge`, and `ready_to_merge` has no producer in code
   or in a task description (human merge action). Needs a human-decision rule for who/what marks `merged`.
3. `failed: ['rework','cancelled']` and `blocked: ['rework','cancelled']` have no UI/CLI command to trigger
   rework (`worker.js` has no `rework` command). `rework: ['running','planning']` needs a re-run of the same
   request or a new plan version.
4. `rejected: ['planning','cancelled']` conflicts with today's terminal `rejected` (agent-side non-project
   requests use `rejected` as terminal). Human decision needed on whether `rejected` is terminal for
   non-project kinds.
5. Non-project kinds are outside the map entirely; need a documented fast-path or unified flow.
6. `interrupted` recovery (Phase 03) is what produces `interrupted` and `queued`; state machine ships in
   Phase 01, recovery in Phase 03 — the transitions must exist in the map early even if producers arrive later.
