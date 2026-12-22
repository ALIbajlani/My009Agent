# CURRENT_ARCHITECTURE — MySubAgent 009 (as built, PHASE 00 baseline)

> PHASE 00 artifact. All statements are CONFIRMED from source unless marked ASSUMPTION.
> Line numbers refer to the files as read during PHASE 00.

## 1. High-level picture (actual)

```
                      ┌─────────────────────────────────────────────┐
  User ── HTTP ──────▶│  .agent/ui/server.js  (127.0.0.1:4317)      │
  (browser)           │  static HTML/CSS + JSON API + hooks registry │
                      └───────────────┬─────────────────────────────┘
                                      │ read/write JSON files
                                      ▼
                       .agent/state/requests.json  (array of requests)
                       .agent/state/hooks.json, agent.json, reviews/, runs/
                                      ▲
        ┌─────────────────────────────┼──────────────────────────────┐
        │                             │                              │
  requests.js (CLI)          worker.js (CLI)                 memory.js / memory-distiller.js
  setPlan / setStatus        run-once / review / finish      lessons.jsonl, proposals.json,
                             plan-tasks / parallel-build     decisions.jsonl (HMAC-signed)
                             preview-schedule / parallel-status
        │                             │                              ▲
        ▼                             ▼                              │
  .agent/state/events.jsonl   worker-monitor.jsonl        memory injected via
  (companion-events.js hook)  (worker monitorEvent)       requests-inbox.js hook

  companion/ (Electron + three)  ──reads──▶ events.jsonl, requests.json
  .agent/hooks (5 scripts, 9 registrations in .claude/settings.json)
  .agent/skills (7), .agent/modes, .agent/prompts (4 rule files)
```

Notable structural facts:
- There is **no `core/` layer yet**. The plan's target folders (`.agent/core/...`, `.agent/contracts/`,
  `.agent/profiles/`) do **not** exist.
- State is JSON files. There is **no SQLite**, no repository layer, no migration tooling.
- Two event streams exist with different schemas (`events.jsonl` for companion, `worker-monitor.jsonl`
  for worker telemetry). There is no unified event envelope or event store.
- The dashboard and the CLI/worker both write `requests.json` via independent read-modify-write paths.

## 2. Component map

### 2.1 State & helpers (`.agent/ui/server.js`, 994 lines)

| Function | Lines | Responsibility |
|---|---|---|
| `httpError` / `ensureDir` / `readText` / `readJson` / `writeText` / `writeJson` | 65–95 | Small utilities; `writeText` writes a temp file then renames. |
| `isInsideRoot`, `checkName`, `truncate`, `firstHeading`, `sectionLines`, `skillDescription`, `firstParagraph`, `listMarkdown`, `listSkills` | 97–213 | Path safety, markdown helpers, skills listing. |
| `readRequests` | 224–230 | Reads `requests.json`; throws HTTP 500 if the file exists but is not a JSON array (protects against wiping corrupt data). |
| `writeRequests` | 232–234 | Writes array back. |
| `finishedProjects` | 237–239 | Projects with `status === 'done'` are the only valid update targets. |
| `createRequest` | 241–268 | Validates `kind`, `text` (≤4000 chars), `name`; new request status `pending`. |
| `decideRequest` | 271–283 | Only `awaiting_approval` can be approved/rejected; sets `decidedAt`. Comment: only the control panel decides. |
| `appendDecision`, `addDecision`, `revokeDecision`, `decideProposal`, `memoryState` | 301–372 | Memory APIs; `decisions.jsonl` written only here and signed with HMAC (`memoryKey`, L292). |
| `readPlan`, `deleteRequest` | 375–390 | Plan markdown read; request deletion (any status, no audit event). |
| `syncSettings`, `syncClaudeMd`, `syncAll` | 445–518 | Mirror `agent.json`/`hooks.json`/skills into `.claude/settings.json` and `CLAUDE.md`, run graph refresh. |
| `runHook` | 535–562 | Executes a hook command with a JSON payload and timeout. |
| `graphStatus` / `buildState` | 610–658 | Aggregates requests, skills, hooks, modes, graph, memory for `/api/state`. |
| `dispatch` | 803–897 | Routes `/api/*` requests. |
| `handleRequest` | 908–957 | HTTP security: host check, `?k=` session cookie, approval cookie gate for `/api/memory/*` and `/api/requests/:id/decision`, `X-Agent-UI: 1` header for non-GET. |

Dashboard HTTP surface (CONFIRMED, from `dispatch` and `handleRequest`):
- GET `/`, `/dashboard`, `/dashboard.css`, `/panel.css`, `/api/state`, `/api/telemetry`,
  `/api/modes/:name`, `/api/requests/:id/plan`.
- POST `/api/agent`, `/api/skills`, `/api/requests`, `/api/requests/:id/decision`,
  `/api/hooks`, `/api/hooks/:id/test`, `/api/graph/rebuild`, `/api/check`,
  `/api/memory/decisions`, `/api/memory/decisions/:id/revoke`, `/api/memory/proposals/:id/decision`.
- PUT `/api/skills/:name`, `/api/hooks/:id`; DELETE `/api/skills/:name`, `/api/requests/:id`, `/api/hooks/:id`.
- Not present: SSE/streaming, pause/resume/cancel, merge, plan-version endpoints, git diff viewer API,
  GET memory lists (memory appears only inside `/api/state` via `buildState`).

### 2.2 Worker (`.agent/tools/worker.js`, 571 lines)

| Function | Lines | Responsibility / facts |
|---|---|---|
| `monitorEvent` | 44–52 | Appends JSON line to `.agent/state/worker-monitor.jsonl` (ISO timestamp, requestId, taskId, model, phase, detail, runId). |
| `update` | 76–85 | Read-modify-write `requests.json` and calls `server.syncAll()`. No transition validation. |
| `parseResult` | 94–112 | Extracts text + usage from Claude CLI JSON output. |
| `runClaude` | 116–136 | `spawnSync` with `shell: true`, 60-minute timeout, `--append-system-prompt-file`; `readonly` uses `--permission-mode plan` and `--tools ""`. |
| `recordUsage` | 139–148 | Accumulates usage on request. |
| `buildTask` | 151–166 | Builds prompt from request + plan + skills. |
| `rulesFor` | 170–176 | Injects approved memory rules (max 5) — **serial path only**. |
| `distill` | 184–194 | Runs memory distiller after BLOCKER review. |
| `verdictOf` | 198–202 | `/^\s*VERDICT:\s*(OK|BLOCKER)\b/` on first line; else `'NONE'`. |
| `planTasks` | 206–234 | LLM task planning (uses `task-planner-rules.md`), writes task plan JSON, stores hash on request. |
| `taskCheck` | 237–247 | Optional quality gate: only `npm-test` / `node-test`, only if `request.taskCheck` set; returns skipped otherwise. |
| `previewSchedule` | 251–262 | Prints waves from task plan (via `task-decomposer` + `safe-scheduler`). |
| `runOnce` | 264–384 | Serial execution engine: picks approved project/update, branch `agent/<id>`, optional DAG plan, per-step routing/retry/escalation, optional `taskCheck` + repair, status `running` → `built` (or `failed`). |
| `parallelBuild` | 387–451 | Opt-in staged parallel build (details in §3.2). |
| `review` | 453–498 | Requires `built`/`reviewed`; serial stages everything (`git add -A`) and stores `reviewedTree`; parallel reviews base..commit diff and stores `reviewedTree: ''`; writes verdict/status `reviewed`; BLOCKER triggers distillation. |
| `finish` | 500–533 | Requires `reviewed` + verdict `OK`. Parallel: verifies branch head == `parallelCommit`, marks `done` ("not merged"). Serial: requires branch `agent/...` checked out, `add -A`, compares `write-tree` with `reviewedTree`, commits, returns to `baseBranch`, marks `done`, runs `afterFinish` distiller. |
| CLI entry | 539–569 | Commands: `preview-schedule <id>`, `plan-tasks <id>`, `parallel-status`, `parallel-build <id>`, `run-once`, `review <id>`, `finish <id>`. No pause/resume/cancel/status. |

### 2.3 Requests CLI (`.agent/tools/requests.js`, 125 lines)

- `setPlan` (70–86): writes plan file and sets status `awaiting_approval` (+ folder).
- `setStatus` (88–105): writes status/note; **blocks `done` for `kind === 'project'`** (L95–98) so a
  project can only be completed through the worker `finish` path.
- CLI (107–124): `list | all | watch | done <id> "<result>" | reject <id> "<reason>"`.
  Non-project requests (`hook`, `mode`, `skill`, `other`) are closed with `done`/`rejected` via this CLI
  or by the agent without any approval step.

### 2.4 Routing (`.agent/tools/route.js`, 112 lines)

- `DEFAULTS` (L18–23): tiers `haiku: claude-haiku-5-5`, `sonnet: claude-sonnet-5-5`,
  `opus: claude-opus-5-5`, `fable: claude-fable-5-1`.
- Optional override file `.agent/state/models.json` (loaded at L39; file currently absent).
- `score(task)` (58–77): points-based scoring of task complexity.
- `route(task)` (79–88): picks a tier; plan and review phases always `opus`.
- `escalate(model)` (91–97): ladder `haiku → sonnet → opus` (opus stays opus).
- CLI (101–111): score/route from arguments (falls back to file count).
- Adaptive history, budget caps, replan step: **not implemented**.

### 2.5 Parallel execution stack (v1.5, opt-in)

| File | Lines | Role |
|---|---|---|
| `task-planner.js` | 20 | Loads planner prompt / model task planning helper. |
| `task-decomposer.js` | 44 | Validates DAG and topological ordering (≤50 tasks). |
| `safe-scheduler.js` | 46 | `preview` (11–46): waves, `maxParallel` 1–4, conflict avoidance. |
| `isolated-worktree-manager.js` | 42 | Creates/removes git worktrees (`remove` is not called by the worker). |
| `worktree-file-guard.js` | 145 | `check` (8–145): enforces declared `affectedFiles` only, rejects symlinks. |
| `async-claude-runner.js` | 88 | `run` (7–88): bounded async spawn, timeout, output limit, Windows `taskkill` tree kill. |
| `staged-parallel-integration.js` | 101 | `run` (24–101): staging branch `agent009/stage-<runId>`, per-task worktrees `task-<id>` / branches `agent009/<runId>-<id>`, guard check, commit, cherry-pick per wave into staging, reset staging on conflict; returns `mergedToProject: false`. |

`worker.js parallel-status` reports `parallelExecutionEnabled: false`, `workerIntegrationComplete: true`
— a self-contradictory status flag string, but the `parallel-build` command is available.

### 2.6 Memory (`memory.js` 187 lines, `memory-distiller.js` 144 lines)

- Files under `.agent/memory/`: `lessons.jsonl`, `proposals.json`, `decisions.jsonl` (runtime data, gitignored).
- `memory.js`: `root` (27), `file` (31), `keyFile` (34, `~/.agent009/memory.key`), `sign` (43),
  `oneLine`/`cleanRule`/`cleanScope` (48–68), `readJsonl` (76), `writeAtomic` (85), `decisions` (95),
  `normalize` (115), `fileMatches` (118), `matches` (126), `activeRules` (138–145), `rulesBlock` (148–156),
  `repeatedLessonFor` (177–179). `FORBIDDEN` regex at L25. Unsigned/invalid lines are rejected at read.
- `memory-distiller.js`: `parse` (26–38), `signatureOf` (40), `propose` (46–68), `record` (70–91),
  `afterReview` (95–106), `checkFailed` (109–115), `afterFinish` (118–125). Proposes rules after
  2 occurrences; categories capped (10 categories), lessons capped (200), 3 proposed per run.
- Injection: `requests-inbox.js` hook builds a rules block for prompt events; worker `rulesFor` injects
  at most 5 rules — **only in serial `runOnce`**, not in `parallelBuild`.
- Dashboard memory endpoints: `POST /api/memory/decisions`, `POST /api/memory/decisions/:id/revoke`,
  `POST /api/memory/proposals/:id/decision`; `ineffective` is computed on the fly in `memoryState` (L355–372).
- Live `.agent/memory/` in repo: only `README.md`.

### 2.7 Hooks (`.agent/hooks/`, 5 scripts, 9 registrations)

| Script | Lines | Functions | Registered as |
|---|---|---|---|
| `companion-events.js` | 66 | `eventFor` (19), `rotate` (39), `main` (49) | 4 registrations: `companion-prompt` (UserPromptSubmit), `companion-tool` (PreToolUse), `companion-notify` (Notification), `companion-stop` (Stop) — writes `events.jsonl` (rotates 512KB → 128KB). |
| `notify-done.js` | 78 | `main` (59) | `notify-done` (Stop) — `builtin: false` in live `hooks.json`; **not** in `server.js DEFAULT_HOOKS`. |
| `requests-inbox.js` | 87 | `readJson` (20), `pending` (24), `modeLine` (31), `requestLines` (41), `rulesPart` (55), `main` (72) | `inbox-prompt` (UserPromptSubmit), `inbox-start` (SessionStart). |
| `post-file-edit.js` | 86 | `readStdin` (14), `sameIgnoringWhitespace` (21), `isStructuralChange` (27), `run` (35), `report` (45), `markTaskEdited` (52), `main` (60) | `graph-refresh` (PostToolUse Edit\|Write\|MultiEdit). |
| `pre-commit-check.js` | 154 | `isCommentLine` (59), `checkFile` (64), `git` (82), `filesForCommit` (88), `format` (96), `deliver` (103), `runManual` (120), `runHook` (128) | `commit-check` (PreToolUse Bash\|PowerShell). Contains hardcoded SPFx/ES5-style rules (RULES L17–57); skips `.agent/` and `companion/` (L69). |

Hooks are written in ES5-style CommonJS (old-Node compatible). They write state; they are not
registered through any state machine and there is no V2 event contract.

### 2.8 Telemetry & dashboard front-end

- `.agent/ui/telemetry.js` (141 lines): `intelligence` (39–75), `build` (76–139/141). Serves `/api/telemetry`.
  Marks unclosed tasks as "unconfirmed" after 90 s; `subagents` count is deliberately `null`.
- `.agent/ui/index.html` (871 lines), `dashboard.html`, `dashboard.css`, `panel.css` (370 lines).
  Front-end calls `/api/state`, `/api/telemetry`, request lifecycle actions via existing endpoints.
  No SSE; polling only (CONFIRMED by endpoint inventory — ASSUMPTION on exact polling cadence).

### 2.9 Companion (`companion/`, Electron 45 + three 0.186.1)

- `src/main/main.js` (490 lines): Electron window, IPC, menu, tray/window behavior.
- `src/main/state-controller.js` (228 lines): maps raw events/requests to animator states
  `IDLE, WALK, THINKING, WORKING, TYPING, WAITING, SUCCESS, ERROR, NEEDS_INPUT, SLEEPING`.
- `src/main/agent-events.js` (158 lines): tails `events.jsonl` and diffs `requests.json`.
- `src/main/settings.js` (78 lines): settings persistence (atomic write); `src/main/movement.js` (80)
  and `src/main/icon.js` (71) support movement and icon; `src/preload/bridge.js` (30) is the contextBridge.
- `src/shared/events.js` (56 lines): shared event helpers.
- `src/renderer/app.js` (190 lines): `targetFps` (63–68) already implements FPS tiers
  (`SLEEPING` 12, `IDLE`/`WAITING` 30, other visible states 60, amplitude 0 → static single draw).
  Other renderer modules: `pose.js` 189, `character.js` 182, `droid-rig.js` 106, `trooper-rig.js` 63,
  `animator.js` 69, `scene.js` 83, `sounds.js` 109, `companion.css` 113, `index.html` 19.
- `--demo` mode and `--log-state` exist (from `companion/README.md` and tests).
- Companion reads state files directly; it does not depend on the dashboard process (survives dashboard
  restart — ASSUMPTION pending explicit test in Phase 09).

### 2.10 Installer / launcher

- `.agent/tools/install-agent.js` (233 lines): `SKIP` list (L22), `ensureDir` (52), `isSkipped` (58),
  `importProjectHooks` (102–138), `mergePermissions` (139–166), `main` (198–232). Copies agent into a
  target project, merges permissions, imports project hooks. No profile detection, no DB/doctor step.
- `install-agent.bat` (14 lines): prompts for target folder, calls `node "%~dp0.agent\tools\install-agent.js" "%TARGET%"`.
- `node-agent009.cmd`: pins Node v20.18.0.

## 3. Real execution flows

### 3.1 Serial flow (`worker.js runOnce`, L264–384)

```
request(approved, kind project|update)
  → branch agent/<id> (reuse or create)                     [L279–285]
  → optional task plan: load taskPlanFile, verify hash,     [L294–314]
     topological order (task-decomposer)
  → for each step (sequential):
       ROUTE.route(step)                                    [L323]
       runClaude(...)  (spawnSync, 60 min cap)
       on failure: retry once with ROUTE.escalate(model)    [L339–346]
       if run ok && steps exist && request.taskCheck:
            taskCheck (npm-test | node-test)                [L347]
            on fail: quality.failed + checkFailed memory    [L356–366]
                      repair attempt with escalated model
  → all ok: status 'built'                                  [L382]
    any hard failure: status 'failed'                       [L370–375]
```

- Memory rules are injected via `rulesFor` (L170–176) before running each step.
- `monitorEvent` phases emitted: `request.started`, `task.started`, `execution.started`,
  `task.completed`, `execution.completed`, `request.built`, plus failure/retry phases
  (`task.retry`, `quality.failed`, `task.failed`, `execution.failed`).
- No quality pipeline beyond optional `taskCheck`; no lint/typecheck/build stages; no context builder.

### 3.2 Parallel flow (`worker.js parallelBuild`, L387–451)

```
request(approved, kind project|update)
  → Node >= 18 check, taskPlanFile + taskPlanHash required   [L389–405]
  → agent/<id> branch must not exist; repo must be clean     [L410–411]
  → workspace .agent/state/parallel-workspaces/<id>          [L415]
  → INTEGRATION.run(runId, plan, execute, {maxParallel: 2})  [L420–440]
       execute(task, ctx): route once, async runner, parse   [L422–439]
         (NO escalation, NO taskCheck, NO memory rules,
          NO skill/plan context injection)
       per-task worktree + branch, guard check, git add/commit,
       cherry-pick into staging agent009/stage-<runId>
  → publish branch agent/<id> at staging commit              [L441–442]
  → status 'built', parallelStaged, parallelCommit, parallelBaseCommit [L443–445]
```

- Worktrees are **never removed** (`isolated-worktree-manager.remove` unused in production code).
- The project checkout is never merged (`mergedToProject: false`).
- `previewSchedule` and `planTasks` are separate CLI commands; `planTasks` asks an LLM for a task plan.

### 3.3 Review flow (`worker.js review`, L453–498)

- Preconditions: status `built` or `reviewed` (L455).
- Parallel staged: verifies branch head equals `parallelCommit` (L459–460); builds diff
  `parallelBaseCommit..parallelCommit`; `reviewedTree` stored as `''`.
- Serial: stages all changes (`git add -A`, L461) — this mutates the git index as a side effect;
  stores `reviewedTree = git write-tree`.
- Diff truncated to `REVIEW_LIMIT = 60000` chars (L480); prompt includes "Plan file... ## Diff".
- Model: review routed to `opus` tier (route.js), recorded on request.
- Verdict: first line `VERDICT: OK|BLOCKER`; unparseable → `'NONE'` (distinct from OK/BLOCKER, finish refuses).
- On BLOCKER: `distill()` runs `memory-distiller.afterReview` to propose lessons.
- No structured JSON review, no per-requirement checklist, no quality stage results.

### 3.4 Finish flow (`worker.js finish`, L500–533)

- Preconditions: status `reviewed`, verdict `OK`.
- Parallel: checks branch head == `parallelCommit`; marks `done` with note "Not merged to base branch";
  runs `afterFinish` distiller; **makes no commit and does not merge**.
- Serial: branch `agent/` prefix + current branch check; `git add -A`; `write-tree` must equal
  `reviewedTree` (blocks changes after review); commits if staged; `git checkout baseBranch`;
  marks `done`; runs `afterFinish` distiller. Branch is **not merged** — human merges manually.

## 4. Data store schemas (observed)

### 4.1 `requests.json` array item (live fields)

`id, kind, name, folder, text, status, createdAt, result` plus, depending on lifecycle:
`decidedAt, branch, baseBranch, model, routing, reviewedTree, verdict, parallelStaged, parallelCommit,
parallelBaseCommit, taskPlanFile, taskPlanHash, taskPlanStatus, completedTasks, usage, ...`
(Exact field set varies; no JSON schema exists.)

Observed statuses (live + code): `pending, awaiting_approval, approved, rejected, running, built, reviewed, done, failed`.
Never observed/produced: `planning, queued, paused, validating, blocked, rework, verified, committed,
ready_to_merge, merged, interrupted, cancelled, waiting_for_user, timed_out, budget_exceeded`.

### 4.2 Other files

| File | Shape | Writer |
|---|---|---|
| `worker-monitor.jsonl` | `{timestamp, requestId, taskId, model, phase, detail, runId}` | `worker.js monitorEvent` |
| `events.jsonl` | `{type, timestamp(ms), source, taskId, state, activity}` | `companion-events.js` hook |
| `hooks.json` | array of 9 hook objects | `server.js` |
| `agent.json` | `{name, mode, model}` | `server.js` |
| `reviews/<id>.md` | review markdown | `worker.js` |
| `runs/<...>.log` | CLI run logs | `worker.js` |
| `.agent/memory/*` | `lessons.jsonl`, `proposals.json`, `decisions.jsonl` | `memory-distiller.js`, `server.js` |

## 5. Boundary of what exists vs. master plan target

- No `core/` modules, no state machine, no contracts, no profiles, no SQLite, no recovery, no quality engine,
  no budget manager, no context builder, no provider interface, no mock provider, no event bus/store, no SSE.
- Existing pieces that map directly onto V2 concepts: `route.js` (points router), `task-decomposer.js`
  + `safe-scheduler.js` + `staged-parallel-integration.js` + worktree guard/manager (parallel engine),
  `async-claude-runner.js`, `memory.js` + `memory-distiller.js` (memory subsystem), `telemetry.js`
  (usage/telemetry basis), `server.js` auth model, companion FPS tiers, knowledge graph (`graphify-out/`).
