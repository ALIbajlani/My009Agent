# Troubleshooting and FAQ

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
- [CLAUDE.md](file://CLAUDE.md)
- [install-agent.bat](file://install-agent.bat)
- [node-agent009.cmd](file://node-agent009.cmd)
- [companion/README.md](file://companion/README.md)
- [companion/src/main/main.js](file://companion/src/main/main.js)
- [companion/src/main/state-controller.js](file://companion/src/main/state-controller.js)
- [companion/src/main/agent-events.js](file://companion/src/main/agent-events.js)
- [companion/src/shared/events.js](file://companion/src/shared/events.js)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Components](#core-components)
4. [Architecture Overview](#architecture-overview)
5. [Detailed Component Analysis](#detailed-component-analysis)
6. [Dependency Analysis](#dependency-analysis)
7. [Performance Considerations](#performance-considerations)
8. [Troubleshooting Guide](#troubleshooting-guide)
9. [Conclusion](#conclusion)

## Introduction
This document provides comprehensive troubleshooting guidance for MySubAgent (Agent 009). It covers common installation, configuration, and runtime issues; known limitations; SPFx compatibility checker rules; performance optimization tips; and debugging techniques for the desktop companion, control panel, and agent core. The goal is to help you diagnose problems quickly and recover from failures safely.

## Project Structure
MySubAgent is a local-first agent system layered on top of Claude Code. Key areas include:
- `.agent/`: hooks, modes, skills, tools, prompts, memory, state, and UI server
- `companion/`: Electron-based desktop companion that visualizes agent activity
- Root scripts: installation helper and Node launcher

```mermaid
graph TB
subgraph "Agent Core"
CLAUDE["CLAUDE.md"]
MODES[".agent/modes/*"]
SKILLS[".agent/skills/*"]
HOOKS[".agent/hooks/*"]
STATE[".agent/state/*"]
UI[".agent/ui/server.js"]
end
subgraph "Desktop Companion"
MAIN["companion/src/main/main.js"]
EVENTS["companion/src/main/agent-events.js"]
CTRL["companion/src/main/state-controller.js"]
CONTRACT["companion/src/shared/events.js"]
end
subgraph "User"
PANEL["Control Panel<br/>http://127.0.0.1:4317"]
USER["Claude Code Session"]
end
USER --> HOOKS
HOOKS --> STATE
EVENTS --> STATE
CTRL --> EVENTS
MAIN --> CTRL
PANEL --> UI
UI --> STATE
```

**Diagram sources**
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [README.md:1-75](file://README.md#L1-L75)
- [AGENT_GUIDE.md:1-386](file://AGENT_GUIDE.md#L1-L386)

## Core Components
- Control panel: local HTTP server at http://127.0.0.1:4317 for managing modes, skills, hooks, settings, and requests.
- Hooks: enforce pre-commit checks, rebuild dependency graphs, and emit events for the companion.
- Desktop companion: reads `.agent/state/events.jsonl` and `.agent/state/requests.json`, then renders a taskbar character with real-time status.
- Agent core: uses CLAUDE.md, modes, skills, and tools to plan, build, review, and finish work on isolated branches.

Key responsibilities:
- Installation and setup via install-agent.bat and node-agent009.cmd
- Token efficiency through model routing and prompt cache stability
- Memory lessons and proposals stored under `.agent/memory/`
- SPFx-specific compatibility checking before commits

**Section sources**
- [AGENT_GUIDE.md:1-386](file://AGENT_GUIDE.md#L1-L386)
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)
- [companion/README.md:1-114](file://companion/README.md#L1-L114)

## Architecture Overview
The agent runs inside Claude Code sessions. Hooks write structured events and request updates into `.agent/state/`. The companion polls these files and translates them into a single animated view. The control panel manages configuration and orchestrates requests.

```mermaid
sequenceDiagram
participant User as "User"
participant Claude as "Claude Code"
participant Hooks as ".agent/hooks/*"
participant State as ".agent/state/*"
participant Companion as "Desktop Companion"
participant Panel as "Control Panel"
User->>Panel : Open http : //127.0.0.1 : 4317
Panel->>State : Write requests.json
User->>Claude : Submit request
Claude->>Hooks : Fire hooks (PreToolUse, PostToolUse, etc.)
Hooks->>State : Append events.jsonl lines
Companion->>State : Poll events.jsonl and requests.json
Companion-->>User : Show animated status
Panel->>Claude : Start worker / review / finish
Hooks-->>Claude : Block or allow actions
```

**Diagram sources**
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)

## Detailed Component Analysis

### Desktop Companion Debugging
The companion is an Electron app that reads local files and never changes agent behavior. It shows connection status, current task, and animations based on normalized events.

Common issues and fixes:
- No window appears: ensure `ELECTRON_RUN_AS_NODE` is not set; use provided launchers that clear it.
- Character does not update: verify `.agent/state/events.jsonl` and `.agent/state/requests.json` exist and are readable.
- Model loading errors: the renderer reports model errors; fallback to built-in character.
- Click-through disabled: menu allows re-enabling clicks after a temporary disable period.

Diagnostics:
- Use `--demo` to preview all states without real agent data.
- Use `--log-state` to print every state change to the console.
- Use `--agent-root=<folder>` to follow another project’s state folder.

```mermaid
flowchart TD
Start(["Companion start"]) --> CheckEnv["Check environment variables"]
CheckEnv --> LoadSettings["Load validated settings"]
LoadSettings --> CreateWindow["Create transparent BrowserWindow"]
CreateWindow --> StartSource["Start AgentEventSource"]
StartSource --> PollEvents["Poll events.jsonl"]
PollEvents --> Normalize["Normalize event"]
Normalize --> Controller["CompanionStateController.handle()"]
Controller --> View["Compute view and emit"]
View --> Render["Renderer draws animation"]
Render --> End(["Idle until next tick"])
```

**Diagram sources**
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [companion/README.md:1-114](file://companion/README.md#L1-L114)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)

### Control Panel Diagnostics
The control panel binds to 127.0.0.1 only and rejects requests without the required header. It writes managed files under `.agent/state/` and regenerates sections in `CLAUDE.md`.

Common issues and fixes:
- Cannot open panel: confirm server started and port is available; check firewall and host binding.
- Changes not applied: hook changes require a new session or `/hooks` command.
- JSON validation failure: validate `.claude/settings.json` before saving.

Diagnostics:
- Run `node .agent/ui/server.js --sync` to regenerate managed files without starting the interactive panel.
- Set `AGENT_ROOT` to point at another project and `AGENT_UI_PORT` to change the port.

**Section sources**
- [AGENT_GUIDE.md:241-295](file://AGENT_GUIDE.md#L241-L295)
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)

### Agent Core and Hooks
Hooks run automatically on tool events. PreToolUse can block actions; PostToolUse cannot. Exit code 0 allows, exit code 2 blocks (PreToolUse only).

Common issues and fixes:
- Hook never fires: settings file created after session start; open `/hooks` once or restart Claude Code.
- Invalid JSON in settings: validate using the documented command.
- Graph rebuild skipped: whitespace-only edits or non-code files; edit a code line or rebuild manually.
- Commit blocked by compatibility checker: fix flagged patterns (e.g., ES5 array methods).

Diagnostics:
- Pipe sample payloads into hooks to test behavior and exit codes.
- Run the compatibility checker directly on specific files.

**Section sources**
- [AGENT_GUIDE.md:104-148](file://AGENT_GUIDE.md#L104-L148)
- [AGENT_GUIDE.md:220-239](file://AGENT_GUIDE.md#L220-L239)
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)

## Dependency Analysis
The companion depends on:
- Local file system access to `.agent/state/`
- Validated settings in Electron user data
- Event contract normalization

The agent core depends on:
- CLAUDE.md for rules, modes, skills, and hooks
- Graphify for structure mapping
- Git for commit checks and branch isolation

```mermaid
graph LR
A["CLAUDE.md"] --> B["Hooks"]
B --> C[".agent/state/events.jsonl"]
B --> D[".agent/state/requests.json"]
E["Control Panel"] --> D
F["Desktop Companion"] --> C
F --> D
G["Graphify"] --> H["graphify-out/graph.json"]
B --> H
```

**Diagram sources**
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)

**Section sources**
- [AGENT_GUIDE.md:1-386](file://AGENT_GUIDE.md#L1-L386)
- [companion/README.md:1-114](file://companion/README.md#L1-L114)

## Performance Considerations
Token efficiency:
- Use model routing: Haiku for small mechanical edits, Sonnet for ordinary features, Opus for architecture, security, planning, and review. Escalate one step after a failed attempt.
- Keep the cached prefix stable: avoid editing `CLAUDE.md`, `.agent/skills/*`, or `.agent/prompts/*` during coding tasks; batch such edits between tasks.
- Record token usage per request and monitor cost in the panel.

Memory usage:
- Lessons and proposals live in `.agent/memory/`; approved rules are signed and scoped.
- Limit rule scope and specificity; approved rules are sent at session start and when the set changes.

Rendering performance:
- Reduce motion or turn off animations if CPU/GPU is constrained.
- Disable sounds or lower volume to reduce overhead.
- Avoid excessive wandering; pin the character if needed.

**Section sources**
- [AGENT_GUIDE.md:327-379](file://AGENT_GUIDE.md#L327-L379)
- [companion/README.md:71-114](file://companion/README.md#L71-L114)

## Troubleshooting Guide

### Installation Problems
Symptoms and fixes:
- No target folder given: run `install-agent.bat` again and paste the project path.
- Node version mismatch: ensure Node 20+ is used; the launcher points to a specific Node binary.
- Missing dependencies: install graphify and ensure it is on PATH.

Steps:
- Validate Node: `node --version`
- Validate graphify: `graphify --help`
- Rebuild graph: `graphify update .`

**Section sources**
- [install-agent.bat:1-14](file://install-agent.bat#L1-L14)
- [node-agent009.cmd:1-3](file://node-agent009.cmd#L1-L3)
- [AGENT_GUIDE.md:40-66](file://AGENT_GUIDE.md#L40-L66)

### Configuration Issues
Symptoms and fixes:
- Hook never fires: create `.claude/settings.json` before session start, or open `/hooks` once and restart Claude Code.
- Invalid JSON in settings: validate using the documented command and fix syntax errors.
- Graph not found: run `graphify update .` to generate `graphify-out/graph.json`.

Steps:
- Validate settings JSON.
- Confirm hooks registered in `.claude/settings.json`.
- Ensure paths use forward slashes on Windows.

**Section sources**
- [AGENT_GUIDE.md:168-206](file://AGENT_GUIDE.md#L168-L206)
- [AGENT_GUIDE.md:220-239](file://AGENT_GUIDE.md#L220-L239)

### Runtime Errors
Symptoms and fixes:
- Commit blocked by compatibility checker: fix flagged patterns (e.g., forbidden ES2015 methods); rewrite with compatible alternatives.
- Obsidian vault missing: run export by hand and read the error; vault location is `graphify-out/obsidian/`.
- `git commit` check silent: stage files first or check files by hand; the check is silent outside a git repo.

Steps:
- Run the compatibility checker on specific files.
- Inspect hook stdout/stderr for full output.
- Review staged files and repository state.

**Section sources**
- [AGENT_GUIDE.md:220-239](file://AGENT_GUIDE.md#L220-L239)

### Known Limitations
- User account execution model: the agent runs as the same Windows user; safeguards prevent accidental self-approval but do not stop determined processes.
- Parallel build path quality gap: the parallel build path does not run quality checks afterward.
- SPFx compatibility checker rules: rules are written for an ES5, React 15, Fabric 5 SPFx project; adjust them for your stack.

Mitigations:
- Enforce manual review and approval for builds.
- Update compatibility rules to match your project’s runtime.
- Add hard enforcement hooks if mode boundaries must be strict.

**Section sources**
- [README.md:70-75](file://README.md#L70-L75)
- [AGENT_GUIDE.md:234-239](file://AGENT_GUIDE.md#L234-L239)

### Error Messages and Log Locations
- Hook output may be truncated in terminal; run the script by hand to see full output.
- Companion logs state changes when `--log-state` is enabled.
- Events are appended to `.agent/state/events.jsonl`; request status changes are in `.agent/state/requests.json`.
- Settings are saved in Electron user data as `companion-settings.json`.

Recovery procedures:
- Restart Claude Code to reload hooks.
- Rebuild the graph if dependency lookup fails.
- Validate and repair `.claude/settings.json`.
- Use `--demo` to verify companion rendering without real agent data.

**Section sources**
- [AGENT_GUIDE.md:220-239](file://AGENT_GUIDE.md#L220-L239)
- [companion/README.md:71-114](file://companion/README.md#L71-L114)

### Recovery Procedures for Failed Operations
- If a build fails, escalate one model step and retry once.
- If a review finds blockers, distill lessons and propose rules; approve only after reading findings.
- If a hook blocks a commit, fix the reported issue and retry; do not bypass hooks.
- If the companion shows “not connected”, verify `.agent/state/` exists and is readable.

**Section sources**
- [AGENT_GUIDE.md:327-379](file://AGENT_GUIDE.md#L327-L379)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)

## Conclusion
MySubAgent combines a local control panel, robust hooks, and a desktop companion to provide safe, transparent agent workflows. Most issues stem from configuration timing, invalid settings, missing graphs, or project-specific compatibility rules. Use the diagnostics and recovery steps above to restore normal operation, optimize token and memory usage, and keep rendering responsive. For persistent problems, validate settings, rebuild the graph, inspect hook output, and consult the companion logs.