---
kind: build_system
name: Node.js / Electron Build & Install Flow (No Makefile or CI)
category: build_system
scope:
    - '**'
source_files:
    - companion/package.json
    - companion/scripts/start.js
    - companion/src/main/main.js
    - companion/test/run-all.js
    - install-agent.bat
    - node-agent009.cmd
    - .agent/tools/install-agent.js
    - .agent/state/hooks.json
    - .claude/settings.json
---

## What system/approach is used

The repository has **no Makefile, no Dockerfile, no CI pipeline, and no cross-compiler**. The build surface is entirely Node.js + npm scripts plus a small set of Windows batch wrappers. There are two distinct artifacts:

1. **Agent core** — plain Node.js code under `.agent/` (hooks, modes, skills, UI server) that is copied into a target project by an installer script.
2. **Desktop companion** — an Electron app under `companion/`, built from source at runtime via `node scripts/start.js` which spawns the local `electron` binary from `node_modules/electron/dist/`.

Versioning is manual: `companion/package.json` declares `"version": "0.1.0"` with no automated bump step. Dependencies are pinned in `package-lock.json` (`three@0.186.1`, `electron@45.0.0`).

## Key files and packages

- `companion/package.json` — only entry point for the companion; defines `start`, `test`, `demo` scripts and pins `electron` as a devDependency.
- `companion/scripts/start.js` — launcher that resolves `node_modules/electron/dist/{electron,electron.exe}`, strips `ELECTRON_RUN_AS_NODE`, and spawns Electron with `--detach` support.
- `companion/src/main/main.js` — Electron main process; not compiled, loaded directly from source.
- `install-agent.bat` — interactive Windows wrapper that prompts for a target folder and runs `node .agent/tools/install-agent.js <target>`.
- `node-agent009.cmd` — thin shim pointing at a specific nvm-installed Node (`C:\Users\LAB\AppData\Local\nvm\v20.18.0\node.exe`) so commands like `node-agent009.cmd .agent/ui/server.js` work on this machine.
- `.agent/tools/install-agent.js` — the real installer: copies `.agent/` (excluding `state`, `memory`, `hooks/custom`, `ui/test`), merges permissions into the target's `.claude/settings.json`, injects a `<!-- agent-install:start|end -->` block into `CLAUDE.md`, updates `.gitignore`, and optionally runs `graphify update .` to build the knowledge graph.
- `.agent/state/hooks.json` and `.claude/settings.json` — declare hook commands such as `node .agent/hooks/post-file-edit.js`, `node .agent/hooks/pre-commit-check.js`, `node .agent/hooks/companion-events.js ...`, `node .agent/hooks/requests-inbox.js ...`, `node .agent/hooks/notify-done.js`.
- `companion/test/run-all.js` — custom test runner that loads every `*.test.js` exporting `[name, fn]` pairs; invoked via `npm test`.

## Architecture and conventions

- **No compilation step.** Everything is interpreted JavaScript. The companion does not bundle or transpile; it requires modules directly from `src/`. This means `npm install` in `companion/` is the only prerequisite before running.
- **Installer-driven distribution.** The agent is not published to npm. It is distributed by copying `.agent/` into a user project via `install-agent.bat` → `.agent/tools/install-agent.js`. The installer deliberately keeps project-owned `skills/` and `modes/` across reinstallations while always refreshing generated code (`ui/`, `hooks/`, `tools/`).
- **Hooks are executed via `node <path>`**, never through a build tool. Hook definitions live in JSON registries (`state/hooks.json`, `.claude/settings.json`) and are launched by the agent runtime.
- **Knowledge graph** is produced by an external CLI `graphify` (invoked via `child_process.spawnSync('graphify', ['update', '.'], ...)`) rather than being part of the Node build. Its output lives in `graphify-out/`.
- **Tests run ad-hoc** through `npm test` in `companion/`; there is no global test harness or CI gate.

## Conventions and constraints observed

- The companion's `main` field points at `src/main/main.js`; `scripts.start` delegates to `scripts/start.js`, which is the documented way to launch the app (`node scripts/start.js [--demo] [--detach] [--agent-root=<folder>]`).
- `ELECTRON_RUN_AS_NODE` is explicitly deleted from the spawned environment because VS Code and some terminals set it, causing Electron to behave like plain Node and show no window.
- The installer skips `.agent/state`, `.agent/memory`, `.agent/hooks/custom`, and `.agent/ui/test` when copying into a target project; these are considered per-project or runtime state.
- Skills and modes under `.agent/skills/` and `.agent/modes/` are treated as project-owned after first install (`keepsProjectCopy` check), so re-running the installer never overwrites them.
- Permission rules `Read`, `Edit`, `Write`, `Bash(git checkout *)`, `Bash(git add *)` are intentionally excluded from the merged allow/deny lists (`NOT_SHARED`) because they are project-specific.
- The installed agent section is delimited by `<!-- agent-install:start -->` / `<!-- agent-install:end -->` markers in `CLAUDE.md`; the installer guards against duplication by checking for the start marker.
- `.gitignore` entries added by the installer are prefixed with a `# Agent 009 (generated or private)` comment block and only appended if missing.
- The knowledge graph build is optional and fails gracefully: if `graphify` is not installed or exits non-zero, the installer prints `skipped (graphify failed or is not installed). Run \`graphify update .\` in the project later.` instead of aborting.
- The companion uses `electron@45.0.0` as a devDependency and `three@0.186.1` as a runtime dependency; both are pinned versions in `package-lock.json`.
- No `build`, `dist`, `publish`, or `package` script exists anywhere in the repo; packaging is effectively "ship the source tree + `node_modules`".
