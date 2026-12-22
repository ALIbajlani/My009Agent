# PROJECT_CONTEXT — MySubAgent 009

> PHASE 00 artifact. Source of truth: actual repository files (CONFIRMED FACT).
> Every item marked ASSUMPTION is unverified. Dates reflect the PHASE 00 session (2026-12-20).

## 1. What the project is

MySubAgent 009 is a local-first personal automation / orchestration layer that sits on top of the
Claude Code CLI. Claude Code is the executing "brain"; MySubAgent owns request intake, plan
approval, worker execution (serial and staged-parallel), review verdicts, finish/commit, a local
control panel (dashboard), memory of approved rules, and an Electron + Three.js desktop companion.

- Repository root: `D:\Ai2026Lab\MySubAgent`
- Git: branch `main`, HEAD `5609801` ("UPload to git last"); `origin/main` at `88f68cd`.
- Working tree at PHASE 00 start: clean except untracked `V2-MASTER-PLAN.md` (user-provided).
- Agent identity: `.agent/state/agent.json` = `{ "name": "009", "mode": "plan-mode", "model": "" }` (CONFIRMED).

## 2. Repository layout (CONFIRMED)

```
MySubAgent/
├── .agent/
│   ├── hooks/        5 hook scripts (companion-events, notify-done, requests-inbox,
│   │                 post-file-edit, pre-commit-check)
│   ├── memory/       README.md only in the live tree (lessons/proposals/decisions are runtime data)
│   ├── modes/        mode definitions (plan / execute / code)
│   ├── prompts/      build-rules.md, review-rules.md, distill-rules.md, task-planner-rules.md
│   ├── skills/       7 skills
│   ├── state/        runtime state (gitignored except agent.json and hooks.json)
│   ├── tools/        14 Node scripts (worker, route, requests, memory, parallel stack, installer)
│   └── ui/           server.js + telemetry.js (JS), index/dashboard HTML+CSS, test/ (21 test files)
├── companion/        Electron 45 + three 0.186.1 desktop companion (src/main, src/preload,
│                     src/renderer, src/shared, test/)
├── tests/            runner-hardening.test.js (root-level test)
├── graphify-out/     generated knowledge graph (NOT source)
├── .claude/          settings.json (hooks + permissions)
├── CLAUDE.md, AGENT_GUIDE.md, README.md, ANALYSIS_AR.md, ARCHITECTURE_AR.md
├── install-agent.bat, node-agent009.cmd
└── V2-MASTER-PLAN.md (untracked, user-provided master plan)
```

## 3. How it runs today (CONFIRMED)

| Concern | Reality |
|---|---|
| Control panel | `node .agent/ui/server.js`, default port `4317` bound to `127.0.0.1` (`server.js` L18). |
| Agent launcher | `node-agent009.cmd` pins `C:\Users\LAB\AppData\Local\nvm\v20.18.0\node.exe`. |
| Install into another project | `install-agent.bat` → `node .agent\tools\install-agent.js <TARGET>`. |
| Hooks | Registered in `.claude/settings.json`; 9 registrations backed by 5 scripts (see `CURRENT_ARCHITECTURE.md`). |
| Worker CLI | `node .agent/tools/worker.js run-once | review <id> | finish <id> | plan-tasks <id> | preview-schedule <id> | parallel-build <id> | parallel-status`. |
| Request CLI | `node .agent/tools/requests.js list | all | watch | done <id> "<result>" | reject <id> "<reason>"`. |
| Companion | `companion/` Electron app (`npm start`), reads state files directly. |

### 3.1 Node runtime matrix (CONFIRMED by probing)

| Runtime | Path | Notes |
|---|---|---|
| Default `node` on PATH | `C:\nvm4w\nodejs\node.exe` | **v8.17.0** — cannot run modern test suite or `node:sqlite`. |
| Pinned agent runtime | `C:\Users\LAB\AppData\Local\nvm\v20.18.0\node.exe` | Used by `node-agent009.cmd`; runs all current tests; **no `node:sqlite`** (`ERR_UNKNOWN_BUILTIN_MODULE`). |
| Also installed | `C:\Users\LAB\AppData\Local\nvm\v24.18.0\node.exe` | Has `node:sqlite`. |

`README.md` states Node 20+, while hooks are written in ES5 style (compatible with old Node) and
the parallel toolchain uses modern syntax (`Object.fromEntries` in `staged-parallel-integration.js`,
async/await). This is a runtime inconsistency that the master plan touches in Phase 01/02/10.

## 4. Existing documentation and observed drift (CONFIRMED)

| Document | What it says | Reality / drift |
|---|---|---|
| `CLAUDE.md` (67 lines) | Modes, 7 skills, 9 hook registrations, tools, standing rules. | Generally accurate; does not mention `parallel-build` opt-in pipeline. |
| `README.md` (75 lines) | Node 20+; says worker never pushes. | Push is blocked by permissions in intent, but `.claude/settings.json` deny list currently lacks `Bash(git push *)` (removed in commit `467933f`). README also states parallel build does not run quality checks — still true. |
| `AGENT_GUIDE.md` (386 lines) | Workflow table, memory (section 15), companion (section 16), hook table (section 6). | Section 6 hook table lists only 2 hooks (`post-file-edit`, `pre-commit-check`), not 5 scripts / 9 registrations. Section 13 claims push is denied; settings currently allow it. Plan paths omit the `.agent/` prefix in prose. |
| `ANALYSIS_AR.md`, `ARCHITECTURE_AR.md` | Arabic analysis/architecture reports | Historical analysis; not modified in PHASE 00. |
| `V2-MASTER-PLAN.md` | V2 plan Phases 00–10 | Untracked; **not modified** in PHASE 00. |

## 5. Live runtime state observed (read-only, no writes)

- `.agent/state/requests.json`: 9 requests total, statuses observed: `rejected` (hook), `done` (skills/project/update), `reviewed` (project, verdict `BLOCKER`, model `claude-opus-5-5`).
- `.agent/state/events.jsonl`: 388 lines; event types `agent.status` (283), `task.started` (55), `task.ended` (50); all `source: claude-code`; millisecond timestamps.
- `.agent/state/worker-monitor.jsonl`: 23 lines; phases `request.started`, `task.started`, `execution.started`, `task.completed`, `execution.completed`, `request.built`, `review.started`, `review.completed`, `request.done`; ISO timestamps + `runId`.
- `.agent/state/hooks.json`: 9 entries, including `notify-done` with `builtin: false` (the in-code `DEFAULT_HOOKS` only seeds 8 — no `notify-done`).
- `.agent/state/reviews/`: 2 markdown review files; `.agent/state/runs/`: 9 run logs.
- `.agent/memory/`: only `README.md` in the working tree (memory files are per-machine runtime data, gitignored).
- `.agent/state/models.json`: absent (routing uses built-in defaults).

No live runtime state was modified during PHASE 00. Tests ran against temporary fixtures only.

## 6. Core principle and constraints

Project philosophy (from `V2-MASTER-PLAN.md` §1):

```
AI proposes. System validates. Human approves. Worker executes. System verifies.
```

Key constraints for the V2 effort:
- Incremental upgrade only; no full rewrite.
- Do not delete existing features without explicit human approval.
- Do not modify `CLAUDE.md`, hooks, or permission settings without explicit approval.
- Preserve Windows compatibility and existing CLI commands.
- Never mark a task done without evidence.
- Wait for explicit human `APPROVED` between phases.

## 7. Quick facts

| Fact | Value | Evidence |
|---|---|---|
| Source files (app + companion + tests, excluding generated/assets/runtime) | 79 | `SOURCE_INVENTORY.md` |
| Total source lines (same scope) | 10,398 | `SOURCE_INVENTORY.md` |
| Application source (no tests/assets) | 42 files, 5,887 lines | `SOURCE_INVENTORY.md` |
| Largest source file | `.agent/ui/server.js` (994 lines) | Node line count |
| Largest function (approx. span) | `worktree-file-guard.js` `check` (138 lines) | SPAN script, see `BASELINE_REPORT.md` |
| Test cases executed | 213 across 3 suites (69 companion + 141 agent-ui + 3 root runner checks) | `TEST_BASELINE.md` |
| Failing cases at baseline | 3 (installer ×1, workflow ×2) — caused by settings drift, not code | `TEST_BASELINE.md` |
| Coverage | NOT MEASURED (no coverage tooling in repo) | — |
| SQLite | Not implemented; `node:sqlite` only on Node v24.18.0 here | runtime probe |
| Root `package.json` | Absent; only `companion/package.json` (v0.1.0) | Glob/Read |
