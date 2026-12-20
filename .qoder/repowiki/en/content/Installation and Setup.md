# Installation and Setup

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
- [install-agent.bat](file://install-agent.bat)
- [.claude/settings.json](file://.claude/settings.json)
- [companion/package.json](file://companion/package.json)
- [companion/start-companion.bat](file://companion/start-companion.bat)
- [companion/README.md](file://companion/README.md)
- [.agent/tools/install-agent.js](file://.agent/tools/install-agent.js)
- [.agent/hooks/post-file-edit.js](file://.agent/hooks/post-file-edit.js)
- [.agent/skills/graphify-lookup.md](file://.agent/skills/graphify-lookup.md)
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
This document explains how to install, configure, and verify MySubAgent on Windows. It covers prerequisites, the automated installer, initial configuration for Claude Code hooks and permissions, optional graphify setup, companion application installation, security considerations, troubleshooting, and verification steps.

MySubAgent is a local-first agent system that runs on top of Claude Code. It provides a local control panel, plan approval, isolated branches, a review gate, model routing, learning memory, and an optional desktop companion. The repository includes a Windows-friendly installer script and a companion Electron app.

## Project Structure
The project is organized into:
- `.agent/`: agent tools, hooks, modes, skills, prompts, memory, state, and UI server.
- `.claude/settings.json`: Claude Code hook registration and permission policy.
- `companion/`: Electron-based desktop companion with its own dependencies and launcher.
- Root scripts: `install-agent.bat` installs the agent into another project folder.

```mermaid
graph TB
A["Root"] --> B[".agent"]
A --> C[".claude"]
A --> D["companion"]
B --> E["tools"]
B --> F["hooks"]
B --> G["modes"]
B --> H["skills"]
B --> I["ui"]
C --> J["settings.json"]
D --> K["package.json"]
D --> L["start-companion.bat"]
```

**Diagram sources**
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [companion/package.json:1-19](file://companion/package.json#L1-L19)
- [companion/start-companion.bat:1-6](file://companion/start-companion.bat#L1-L6)

**Section sources**
- [README.md:1-75](file://README.md#L1-L75)
- [AGENT_GUIDE.md:1-386](file://AGENT_GUIDE.md#L1-L386)

## Core Components
- Installer script: `install-agent.bat` calls `.agent/tools/install-agent.js`, which copies agent files, merges settings, updates `.gitignore`, and optionally builds the knowledge graph.
- Claude Code integration: `.claude/settings.json` registers hooks and defines allowed/denied Bash commands and file access.
- Companion app: `companion/package.json` declares dependencies; `companion/start-companion.bat` launches the Electron app.
- Graphify: optional dependency used by hooks and skills to build and query a code knowledge graph.

Key responsibilities:
- Installer: prepare target project for agent usage.
- Settings: define safe execution boundaries and hook triggers.
- Hooks: maintain graph freshness and enforce pre-commit checks.
- Companion: visualize agent activity without changing agent behavior.

**Section sources**
- [install-agent.bat:1-14](file://install-agent.bat#L1-L14)
- [.agent/tools/install-agent.js:17-196](file://.agent/tools/install-agent.js#L17-L196)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [companion/package.json:1-19](file://companion/package.json#L1-L19)
- [companion/start-companion.bat:1-6](file://companion/start-companion.bat#L1-L6)

## Architecture Overview
The installation flow connects your terminal, the installer, Node.js, Git, optional Graphify, and Claude Code settings.

```mermaid
sequenceDiagram
participant User as "User"
participant Bat as "install-agent.bat"
participant Node as "Node.js"
participant Script as ".agent/tools/install-agent.js"
participant FS as "Target Project Files"
participant Git as "Git"
participant Graphify as "Graphify (optional)"
participant Claude as "Claude Code"
User->>Bat : Double-click or run from terminal
Bat->>Script : Pass target folder path
Script->>FS : Copy .agent/* and merge CLAUDE.md
Script->>FS : Merge .claude/settings.json hooks
Script->>FS : Update .gitignore entries
alt Graph enabled
Script->>Graphify : Run "graphify update ."
Graphify-->>Script : Build graphify-out/graph.json
end
Script-->>User : Summary and next steps
User->>Claude : Open project and start session
Claude->>Claude : Load .claude/settings.json hooks and permissions
```

**Diagram sources**
- [install-agent.bat:1-14](file://install-agent.bat#L1-L14)
- [.agent/tools/install-agent.js:17-196](file://.agent/tools/install-agent.js#L17-L196)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)

## Detailed Component Analysis

### Prerequisites
- Operating system: Windows.
- Runtime: Node.js 20 or newer.
- Agent runtime: Claude Code installed and logged in.
- Version control: Git.
- Optional: Graphify installed and available on PATH.

Verification commands:
- Check Node.js version.
- Check Graphify availability.

Notes:
- The README specifies Windows and Node.js 20+.
- The user guide describes checking Node.js and Graphify via CLI.

**Section sources**
- [README.md:17-23](file://README.md#L17-L23)
- [AGENT_GUIDE.md:40-53](file://AGENT_GUIDE.md#L40-L53)

### Step-by-step Installation Using install-agent.bat
1. Ensure prerequisites are met: Windows, Node.js 20+, Claude Code logged in, Git installed. Optionally install Graphify.
2. Open a terminal at the repository root.
3. Run `install-agent.bat`.
4. When prompted, paste the absolute path to the target project folder.
5. The script invokes `.agent/tools/install-agent.js` with the target path.
6. The installer:
   - Copies `.agent/` contents into the target project.
   - Merges `.claude/settings.json` hooks into the target’s existing settings if present.
   - Updates `.gitignore` with generated and private entries.
   - Optionally builds the knowledge graph using Graphify.
7. Review the output summary. If Graphify was skipped, you can build the graph later inside the target project.

Installer behavior highlights:
- Prompts for the target directory.
- Calls the Node.js installer script.
- Uses `graphify update .` when available.

**Section sources**
- [install-agent.bat:1-14](file://install-agent.bat#L1-L14)
- [.agent/tools/install-agent.js:17-196](file://.agent/tools/install-agent.js#L17-L196)

### Initial Configuration: .claude/settings.json, Hook Permissions, and Environment Variables
After installation, Claude Code must load the hooks and permissions defined in `.claude/settings.json`.

What the settings file configures:
- Hook registrations:
  - `PostToolUse` for file edits to refresh the graph.
  - `PreToolUse` for Bash/PowerShell to run compatibility checks and companion events.
  - `UserPromptSubmit` and `SessionStart` to process requests inbox and companion events.
  - `Stop` and `Notification` to notify completion and update companion state.
- Permission allowlist:
  - Allowed Bash commands include git operations, npm test, and graphify.
  - Read/Edit/Write permissions are granted for project files.
- Permission denylist:
  - Disallows dangerous git operations like merge, rebase, reset --hard, recursive deletes.
  - Denies reading `.env` and `.pem` files.
  - Blocks direct Edit/Write to decision memory file.

Environment variables:
- `ELECTRON_RUN_AS_NODE` must not be set for the companion to show a window. The launcher clears it before starting Electron.
- Other environment variables such as `AGENT_ROOT` and `AGENT_UI_PORT` affect the control panel, but they are not required for basic installation.

Hook validation:
- Validate JSON syntax after editing `.claude/settings.json`.
- Restart Claude Code or open `/hooks` to reload hooks.

**Section sources**
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [companion/start-companion.bat:1-6](file://companion/start-companion.bat#L1-L6)
- [AGENT_GUIDE.md:149-154](file://AGENT_GUIDE.md#L149-L154)
- [AGENT_GUIDE.md:197-206](file://AGENT_GUIDE.md#L197-L206)

### Companion Application Setup and Startup
The companion is a separate Electron app that visualizes agent activity.

Setup:
- Navigate to `companion/`.
- Install dependencies once: `npm install`.
- Start the app:
  - Double-click `start-companion.bat`, or
  - Run `node scripts/start.js`, or
  - Use `--demo` to preview states, or `--log-state` to print transitions.

Startup notes:
- The launcher clears `ELECTRON_RUN_AS_NODE` so Electron shows a window.
- The app reads `.agent/state/events.jsonl` and `.agent/state/requests.json` from the agent project.
- Tests can be run with `node test/run-all.js`.

**Section sources**
- [companion/package.json:1-19](file://companion/package.json#L1-L19)
- [companion/start-companion.bat:1-6](file://companion/start-companion.bat#L1-L6)
- [companion/README.md:1-114](file://companion/README.md#L1-L114)

### Security Considerations
File permissions and cryptographic signing:
- The settings file denies dangerous git operations and prevents reading sensitive files like `.env` and `.pem`.
- Direct Edit/Write to decision memory is denied in settings.
- Approved rules are signed with a key stored outside the project.
- The agent runs under the current Windows user; safeguards prevent accidental self-approval but do not stop determined processes.

Operational guidance:
- Keep `.env` and `.pem` out of tracked files.
- Do not grant broad Bash permissions beyond what is needed.
- Validate `.claude/settings.json` after changes.
- Use the control panel to manage hooks and permissions safely.

Signing details:
- Decisions are signed with a key located outside the project.
- Lines written to decisions by other means are ignored and counted.

**Section sources**
- [.claude/settings.json:101-130](file://.claude/settings.json#L101-L130)
- [AGENT_GUIDE.md:371-378](file://AGENT_GUIDE.md#L371-L378)

### Verification Steps
Verify the installation and configuration:
- Confirm Node.js and Graphify versions.
- Validate `.claude/settings.json` JSON syntax.
- Start Claude Code in the target project and confirm hooks load.
- Trigger a small edit to ensure PostToolUse refreshes the graph.
- Run a harmless command to confirm PreToolUse compatibility check.
- Start the companion and confirm it reads agent state.

Verification references:
- Node.js and Graphify checks.
- JSON validation command.
- Hook testing instructions.
- Companion startup and demo mode.

**Section sources**
- [AGENT_GUIDE.md:40-53](file://AGENT_GUIDE.md#L40-L53)
- [AGENT_GUIDE.md:111-132](file://AGENT_GUIDE.md#L111-L132)
- [AGENT_GUIDE.md:197-206](file://AGENT_GUIDE.md#L197-L206)
- [companion/README.md:1-114](file://companion/README.md#L1-L114)

## Dependency Analysis
The installer depends on Node.js and optionally Graphify. Claude Code depends on `.claude/settings.json` for hooks and permissions. The companion depends on Electron and Three.js.

```mermaid
graph LR
Installer["install-agent.bat"] --> Node["Node.js"]
Installer --> Script[".agent/tools/install-agent.js"]
Script --> FS["Target Project Files"]
Script --> Graphify["Graphify (optional)"]
Claude["Claude Code"] --> Settings[".claude/settings.json"]
Companion["Companion App"] --> NPM["npm dependencies"]
Companion --> State[".agent/state/*"]
```

**Diagram sources**
- [install-agent.bat:1-14](file://install-agent.bat#L1-L14)
- [.agent/tools/install-agent.js:17-196](file://.agent/tools/install-agent.js#L17-L196)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [companion/package.json:1-19](file://companion/package.json#L1-L19)

**Section sources**
- [install-agent.bat:1-14](file://install-agent.bat#L1-L14)
- [.agent/tools/install-agent.js:17-196](file://.agent/tools/install-agent.js#L17-L196)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [companion/package.json:1-19](file://companion/package.json#L1-L19)

## Performance Considerations
- Graph rebuilds can be slow in large repositories. The post-edit hook runs `graphify update .`; increase the timeout in `.claude/settings.json` if needed.
- Hook loading adds overhead per tool call. The companion documentation notes this cost.
- Model routing and prompt caching reduce token usage during builds and reviews.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and fixes:
- Hook never fires:
  - Cause: Settings created after session start or invalid JSON.
  - Fix: Open `/hooks` or restart Claude Code; validate JSON.
- Graph not found:
  - Cause: Graph not built.
  - Fix: Run `graphify update .`.
- Commit blocked:
  - Cause: Compatibility checker found errors.
  - Fix: Address flagged patterns and retry.
- Obsidian vault missing:
  - Cause: Graphify export failed.
  - Fix: Run export manually and read error.
- Companion does not show window:
  - Cause: `ELECTRON_RUN_AS_NODE` set.
  - Fix: Clear the variable; the launcher already clears it.

Additional diagnostics:
- Pipe sample payloads into hooks to test exit codes and side effects.
- Use companion demo mode to preview all states.

**Section sources**
- [AGENT_GUIDE.md:220-233](file://AGENT_GUIDE.md#L220-L233)
- [AGENT_GUIDE.md:111-132](file://AGENT_GUIDE.md#L111-L132)
- [companion/README.md:1-114](file://companion/README.md#L1-L114)

## Conclusion
You now have the prerequisites, installation steps, configuration guidance, companion setup, security notes, and troubleshooting strategies to get MySubAgent running on Windows. Verify each step, validate settings, and use the control panel and companion to monitor agent activity. For advanced workflows, consult the full user guide for modes, skills, hooks, model routing, memory, and unattended worker runs.