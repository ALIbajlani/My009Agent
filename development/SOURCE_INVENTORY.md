# SOURCE_INVENTORY — PHASE 00 baseline

> Scope: hand-written source of MySubAgent 009 (agent tools/UI/hooks, companion app, test suites).
> Excluded: `graphify-out/` (generated), `companion/node_modules/` (dependencies), `.qoder/` and IDE/Git
> metadata, `companion/assets/` (binary assets), `package-lock.json`, `.agent/state/*` and
> `.agent/memory/*` runtime/private data, `V2-MASTER-PLAN.md`, `development/`.
> Line counts: measured with Node `text.split(/\r?\n/).length` (a trailing newline yields one empty final
> element, matching `Read` totals). Byte counts: `fs.statSync().size`. All numbers below are from the
> definitive Node script run in PHASE 00 (supersedes earlier exploratory counts).

## 1. Totals by group (CONFIRMED)

| Group | Files | Lines | Bytes |
|---|---:|---:|---:|
| `.agent/tools/` (14 JS + `run-worker.bat`) | 15 | 1,939 | 88,850 |
| `.agent/ui/` JS (excl. `test/`) | 2 | 1,135 | 49,441 |
| `.agent/ui/` static assets (`index.html`, `dashboard.html`, `dashboard.css`, `panel.css`) | 4 | 1,324 | 99,975 |
| `.agent/hooks/` | 5 | 471 | 21,066 |
| `companion/src/` (main, preload, renderer, shared) | 19 | 2,318 | 83,059 |
| `companion/scripts/` (`start.js`) | 1 | 24 | 991 |
| `.agent/ui/test/` (21 `*.test.js` + `fake-claude.js`) | 22 | 2,290 | 107,644 |
| `companion/test/` (`run-all.js` + 9 suites) | 10 | 874 | 43,729 |
| `tests/` (`runner-hardening.test.js`) | 1 | 23 | 1,498 |
| **TOTAL** | **79** | **10,398** | **496,253** |

Sub-splits of the 79 files / 10,398 lines:
- Application source (agent tools + UI JS + hooks + companion src + companion scripts): **42 files, 5,887 lines**.
- UI static assets (HTML/CSS): **4 files, 1,324 lines**.
- Tests: **33 files, 3,187 lines**.
(42 + 4 + 33 = 79; 5,887 + 1,324 + 3,187 = 10,398 ✓)

## 2. `.agent/tools/` (15 files, 1,939 lines)

| File | Lines | Bytes | Responsibility |
|---|---:|---:|---|
| `worker.js` | 571 | 29,518 | Serial/parallel build, review, finish, task planning, schedule preview, monitor events. |
| `install-agent.js` | 233 | 8,990 | Install agent files/hooks/permissions into another project. |
| `memory.js` | 187 | 8,339 | Memory paths, HMAC signing/verification, scope matching, rule selection, rule block. |
| `memory-distiller.js` | 144 | 6,398 | Parse distiller/repair output, propose/record lessons, lifecycle hooks. |
| `requests.js` | 125 | 4,623 | Request CLI (`list/all/watch/done/reject`), `setPlan`, `setStatus`. |
| `route.js` | 112 | 5,504 | Points-based model router, tiers, `escalate`. |
| `staged-parallel-integration.js` | 101 | 5,402 | Staging branch, per-task worktrees, guard, commit, cherry-pick per wave. |
| `async-claude-runner.js` | 88 | 4,326 | Bounded async Claude CLI spawn, timeout, output cap, Windows tree kill. |
| `graph-deps.js` | 77 | 2,712 | Knowledge-graph dependency/target matching helper. |
| `safe-scheduler.js` | 46 | 2,749 | Wave scheduling preview, `maxParallel`, conflict avoidance. |
| `task-decomposer.js` | 44 | 2,774 | DAG validation and topological order (≤50 tasks). |
| `isolated-worktree-manager.js` | 42 | 2,508 | Worktree create/remove. |
| `worktree-file-guard.js` | 145 | 3,834 | Enforces declared files, rejects symlinks in worktrees. |
| `task-planner.js` | 20 | 1,032 | Task planner helper. |
| `run-worker.bat` | 4 | 141 | Windows wrapper for worker CLI. |
| **Sum** | **1,939** | **88,850** | |

## 3. `.agent/ui/` non-test files (6 files, 2,459 lines)

| File | Lines | Bytes | Kind | Responsibility |
|---|---:|---:|---|---|
| `server.js` | 994 | 43,090 (approx. — see note) | JS | HTTP server, state read/write, decisions, memory API, hooks test, static files, auth. |
| `telemetry.js` | 141 | 6,351 (approx.) | JS | Telemetry + execution intelligence for `/api/telemetry`. |
| `index.html` | 872 | — | HTML | Main control panel UI. |
| `dashboard.html` | 67 | — | HTML | Dashboard shell. |
| `panel.css` | 371 | — | CSS | Control panel styles. |
| `dashboard.css` | 14 | — | CSS | Dashboard styles. |

`server.js` + `telemetry.js` = 1,135 lines / 49,441 bytes (exact group figure).
Assets total = 872 + 67 + 371 + 14 = 1,324 lines / 99,975 bytes.

## 4. `.agent/hooks/` (5 files, 471 lines)

| File | Lines | Responsibility |
|---|---:|---|
| `pre-commit-check.js` | 154 | PreToolUse guard on Bash/PowerShell; SPFx/ES5 rules; skips `.agent/` and `companion/`. |
| `requests-inbox.js` | 87 | Injects pending requests, mode line, approved memory rules into prompts/session start. |
| `post-file-edit.js` | 86 | PostToolUse: graph refresh on structural edits, marks edited tasks. |
| `notify-done.js` | 78 | Stop notification; not in `DEFAULT_HOOKS`; live registration `builtin: false`. |
| `companion-events.js` | 66 | Writes `events.jsonl` for companion; rotation 512KB → 128KB. |

(Script bodies sum to 471 with line-split convention; note some earlier counts differed by 1–5 lines
depending on the counter used.)

## 5. `companion/` source (20 files, 2,342 lines incl. scripts)

`companion/src/` (19 files, 2,318 lines, 83,059 bytes):

| File | Lines | Role |
|---|---:|---|
| `main/main.js` | 490 | Electron app entry, windows, IPC, menu, state push. |
| `main/state-controller.js` | 228 | Maps events/requests to companion anim states. |
| `main/agent-events.js` | 158 | Tails `events.jsonl`, diffs `requests.json`. |
| `main/settings.js` | 78 | Settings persistence (atomic write). |
| `main/icon.js` | 71 | Tray/app icon generation. |
| `main/movement.js` | 80 | Companion window movement/drag helpers. |
| `shared/events.js` | 56 | Event helpers shared main/renderer. |
| `preload/bridge.js` | 30 | contextBridge API. |
| `renderer/app.js` | 190 | Renderer loop; `targetFps` FPS tiers. |
| `renderer/pose.js` | 189 | Pose computation. |
| `renderer/character.js` | 182 | Default character + GLB model loading. |
| `renderer/companion.css` | 113 | Companion styles. |
| `renderer/sounds.js` | 109 | Sound playback. |
| `renderer/droid-rig.js` | 106 | Droid rig. |
| `renderer/trooper-rig.js` | 63 | Trooper rig. |
| `renderer/scene.js` | 83 | Three.js scene. |
| `renderer/animator.js` | 69 | Animation state driver. |
| `renderer/index.html` | 19 | Renderer HTML. |
| `renderer/package.json` | 4 | Renderer module marker (`type: module`). |

`companion/scripts/start.js`: 24 lines, 991 bytes.

## 6. Tests (33 files, 3,187 lines)

| Suite | Files | Lines | Runner |
|---|---:|---:|---|
| `.agent/ui/test/` | 22 (21 tests + `fake-claude.js`) | 2,290 | each file executed directly: `node <file>` |
| `companion/test/` | 10 (`run-all.js` + 9 suites) | 874 | `node companion/test/run-all.js` |
| `tests/` | 1 | 23 | `node tests/runner-hardening.test.js` |

Agent-UI test files (21): caching, control-panel, dashboard, dashboard-v13, execution-intelligence,
graph-card, installer, lifecycle-v14, live-monitor, memory, notify, project-form, routing,
staged-parallel-integration-v15, workflow, worktree-file-guard-v15, worktree-identity-v15,
worktree-manager-integration-v15, worktree-root-v15, worktree-symlink-guard-v15, worktree-symlink-v15.
Largest tests: `control-panel.test.js` 396, `memory.test.js` 304, `workflow.test.js` 289,
`routing.test.js` 275, `installer.test.js` 163, `graph-card.test.js` 148, `caching.test.js` 126,
`notify.test.js` 101.

Companion test files (9): agent-events, droid-rig, hook, movement, pose, settings, sounds,
state-controller, trooper-rig.

## 7. Largest source files (all 79 in-scope files, lines)

1. `.agent/ui/server.js` — 994
2. `.agent/ui/index.html` — 872
3. `.agent/tools/worker.js` — 571
4. `companion/src/main/main.js` — 490
5. `.agent/ui/test/control-panel.test.js` — 396
6. `.agent/ui/panel.css` — 371
7. `.agent/ui/test/memory.test.js` — 304
8. `.agent/ui/test/workflow.test.js` — 289
9. `.agent/ui/test/routing.test.js` — 275
10. `.agent/tools/install-agent.js` — 233
11. `companion/src/main/state-controller.js` — 228
12. `companion/src/renderer/app.js` — 190
13. `companion/src/renderer/pose.js` — 189
14. `.agent/tools/memory.js` — 187
15. `companion/src/renderer/character.js` — 182

## 8. Other tracked/config files (not counted in source totals)

`.claude/settings.json` (133), `CLAUDE.md` (67), `README.md` (75), `AGENT_GUIDE.md` (386),
`ANALYSIS_AR.md`, `ARCHITECTURE_AR.md`, `companion/README.md` (114), `companion/package.json`,
`companion/package-lock.json`, `companion/start-companion.bat`, `companion/assets/**` (models/animations),
`install-agent.bat` (14), `node-agent009.cmd`, `AgentName.txt`, `.gitignore` (14),
`.agent/prompts/*.md` (4 rule files), `.agent/skills/**` (7 skills), `.agent/modes/**`,
`.agent/state/agent.json`, `.agent/state/hooks.json` (config kept tracked).

## 9. Module dependency summary

Internal `require(...)` graph (CONFIRMED from source):
- `worker.js` → `route.js`, `requests.js`, `memory.js`, `memory-distiller.js`, `task-planner.js`,
  `task-decomposer.js`, `safe-scheduler.js`, `worktree-file-guard.js`, `staged-parallel-integration.js`,
  `async-claude-runner.js`, `isolated-worktree-manager.js`, and `../ui/server.js` (`syncAll`).
- `server.js` → `memory.js`, `telemetry.js` + Node builtins.
- `staged-parallel-integration.js` → `isolated-worktree-manager.js`, `worktree-file-guard.js`.
- `.agent/hooks/requests-inbox.js` → `../tools/memory.js`.
- companion `main/*` → `shared/events.js`; renderer files are ES modules (`renderer/package.json`).
- No circular require was found in the read sources. `worker.js → server.js` couples worker to the UI
  server module (documented as technical debt).
- `graph-deps.js` is used by UI/graph feature and referenced by the V2 context-builder plan; current
  consumers: graph-related dashboard code (CONFIRMED file exists; exact call sites are in `server.js` /
  `telemetry.js` graph sections).

External dependencies:
- Agent/tools/UI/hooks: **none declared** (no root `package.json`; Node builtins only: `assert`, `http`,
  `fs`, `path`, `os`, `crypto`, `child_process`, `url`, `vm`).
- Companion: `electron` 45.0.0, `three` 0.186.1 (`companion/package.json`; scripts `start`, `test`, `demo`).
- Tests: Node built-in `node:test` where used.

## 10. Data intentionally excluded from metrics

- `graphify-out/**` — generated graph/cache/Obsidian export.
- `companion/node_modules/**`, `companion/package-lock.json` — dependencies/lockfile.
- `companion/assets/**` — GLB models/animation assets.
- `.agent/state/**`, `.agent/memory/**` — runtime, machine-local, potentially private.
- `.claude/settings.json`, `V2-MASTER-PLAN.md` — configuration/plan, not application source.
