# Configuration Management

<cite>
**Referenced Files in This Document**
- [CLAUDE.md](file://CLAUDE.md)
- [.claude/settings.json](file://.claude/settings.json)
- [companion settings module](file://companion/src/main/settings.js)
- [companion README](file://companion/README.md)
- [control panel server](file://.agent/ui/server.js)
- [install agent script](file://.agent/tools/install-agent.js)
- [requests inbox hook](file://.agent/hooks/requests-inbox.js)
- [agent events reader](file://companion/src/main/agent-events.js)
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
This document explains the system-wide configuration management for this agent workspace. It covers:
- The master configuration loaded by Claude Code sessions, including identity, modes, skills, hooks, tools, and standing rules.
- The companion application’s settings schema, persistence layer, validation rules, and fallback behavior.
- Settings organization, environment variables, and how the control panel validates and merges configuration.
- Practical customization examples for agent behavior, companion appearance, and system preferences.
- Migration paths, version compatibility, and troubleshooting guidance.

## Project Structure
Configuration is split between two layers:
- Agent session configuration:
  - Master instructions are defined in `CLAUDE.md`.
  - Hook registration and permissions live in `.claude/settings.json`.
  - Runtime state such as active mode and pending requests lives under `.agent/state/`.
- Companion desktop application configuration:
  - A validated JSON schema defines size, motion, model, sound, and other UI/runtime options.
  - Settings are persisted to Electron’s user data folder and always validated before use.

```mermaid
graph TB
subgraph "Agent Session"
CLAUDE["CLAUDE.md"]
SETTINGS[".claude/settings.json"]
STATE[".agent/state/"]
HOOKS[".agent/hooks/"]
SKILLS[".agent/skills/"]
MODES[".agent/modes/"]
end
subgraph "Companion App"
COMP_SETTINGS["companion settings.json"]
COMP_EVENTS[".agent/state/events.jsonl"]
COMP_REQUESTS[".agent/state/requests.json"]
end
CLAUDE --> SETTINGS
SETTINGS --> HOOKS
CLAUDE --> STATE
STATE --> COMP_EVENTS
STATE --> COMP_REQUESTS
COMP_SETTINGS --> COMP_EVENTS
COMP_SETTINGS --> COMP_REQUESTS
```

**Diagram sources**
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [companion settings module:1-78](file://companion/src/main/settings.js#L1-L78)
- [agent events reader:92-138](file://companion/src/main/agent-events.js#L92-L138)

**Section sources**
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [companion README:1-114](file://companion/README.md#L1-L114)

## Core Components
- Master configuration (`CLAUDE.md`):
  - Identity, modes, skills, hooks, tools, and standing rules.
  - Declares where the active mode is read from and how hooks are registered.
- Hook and permission configuration (`.claude/settings.json`):
  - Defines hook groups, matchers, commands, timeouts, and status messages.
  - Grants or denies specific Bash patterns and file access.
- Companion settings schema and persistence (`companion/src/main/settings.js`):
  - Validates numeric ranges, boolean flags, enumerated values, and safe model names.
  - Loads from a JSON file with robust fallback to defaults.
  - Saves atomically using a temporary file and rename.
- Control panel server (`.agent/ui/server.js`):
  - Reads and writes `.claude/settings.json`, manages managed blocks in `CLAUDE.md`, and ensures runtime state files exist.
- Installer (`.agent/tools/install-agent.js`):
  - Merges permissions into `.claude/settings.json`, imports existing project hooks, adds a managed section to `CLAUDE.md`, and updates ignore rules.

**Section sources**
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [companion settings module:1-78](file://companion/src/main/settings.js#L1-L78)
- [control panel server:1-200](file://.agent/ui/server.js#L1-L200)
- [install agent script:1-233](file://.agent/tools/install-agent.js#L1-L233)

## Architecture Overview
The configuration architecture has three main flows:
- Session bootstrap:
  - Claude Code loads `CLAUDE.md` and reads `.claude/settings.json` for hooks and permissions.
  - The active mode is read from `.agent/state/agent.json` at session start.
- Hook execution:
  - Hooks run on events like `UserPromptSubmit`, `PreToolUse`, `Notification`, and `Stop`.
  - Some hooks append events to `.agent/state/events.jsonl` and update request status in `.agent/state/requests.json`.
- Companion synchronization:
  - The companion app polls `.agent/state/events.jsonl` and `.agent/state/requests.json`.
  - Its own settings are validated and saved locally, independent of the agent’s code path.

```mermaid
sequenceDiagram
participant User as "User"
participant Claude as "Claude Code Session"
participant Hooks as "Hook Registry"
participant Inbox as "requests-inbox.js"
participant Events as ".agent/state/events.jsonl"
participant Requests as ".agent/state/requests.json"
participant Companion as "Companion App"
User->>Claude : Start session
Claude->>Claude : Load CLAUDE.md
Claude->>Hooks : Read .claude/settings.json
Claude->>Inbox : Run SessionStart hook
Inbox-->>Events : Append event lines
Claude->>Requests : Update request status
Companion->>Events : Poll events
Companion->>Requests : Poll requests
Companion-->>User : Show current state
```

**Diagram sources**
- [CLAUDE.md:31-45](file://CLAUDE.md#L31-L45)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [requests inbox hook:1-27](file://.agent/hooks/requests-inbox.js#L1-L27)
- [agent events reader:92-138](file://companion/src/main/agent-events.js#L92-L138)

## Detailed Component Analysis

### Master Configuration: CLAUDE.md
- Purpose:
  - Provides identity, modes, skills, hooks, tools, and standing rules for every session.
  - Points to the active mode location and declares that hooks are registered in `.claude/settings.json`.
- Key behaviors:
  - Active mode is read from `.agent/state/agent.json`.
  - Hooks must not be bypassed; failures should be fixed rather than skipped.
  - Tools include graph dependency lookup, companion launcher, and control panel server.
  - Standing rules enforce minimal changes, graph-first reads, and controlled commits.

Practical customization:
- Change the agent name by updating the referenced identity file.
- Add or edit modes and skills through the control panel; do not edit them mid-task.
- Use the control panel to manage hooks and ensure they are applied in a new session.

**Section sources**
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)

### Hook and Permission Configuration: .claude/settings.json
- Purpose:
  - Registers hooks per event with matcher patterns, command invocations, timeouts, and status messages.
  - Grants or denies specific Bash patterns and file access permissions.
- Important fields:
  - `hooks`: grouped by event, each group contains one or more hook commands.
  - `permissions.allow`: explicit allowlist for Bash patterns and tool permissions.
  - `permissions.deny`: explicit denylist for dangerous operations and sensitive files.

Customization examples:
- Add a new hook for a custom event by adding a group under the event key.
- Tighten permissions by adding deny rules for risky Bash commands or sensitive paths.
- Adjust timeouts per hook to balance responsiveness and safety.

Validation and merging:
- The control panel reads `.claude/settings.json`, rebuilds the managed hooks section, and writes back only when changed.
- The installer merges permissions from the source repository while preserving project-specific rules.

**Section sources**
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [control panel server:444-456](file://.agent/ui/server.js#L444-L456)
- [install agent script:138-165](file://.agent/tools/install-agent.js#L138-L165)

### Companion Settings Schema and Persistence
- Schema:
  - Numeric fields are clamped to allowed ranges.
  - Boolean fields fall back to defaults if invalid.
  - Enumerated fields accept only predefined values.
  - Model names are validated against a strict pattern and reject path traversal or unsafe extensions.
- Persistence:
  - Loaded from a JSON file in Electron’s user data folder.
  - On load failure or missing file, defaults are used.
  - Save uses atomic write via a temporary file and rename.

```mermaid
flowchart TD
Start(["Load companion settings"]) --> ReadFile["Read JSON file"]
ReadFile --> Parse{"Parse OK?"}
Parse --> |No| Defaults["Use DEFAULTS"]
Parse --> |Yes| Validate["Validate each field"]
Validate --> ClampNum["Clamp numbers to min/max"]
Validate --> CheckBool["Coerce booleans"]
Validate --> CheckEnum["Accept only allowed enums"]
Validate --> CheckModel["Reject unsafe model names"]
ClampNum --> Build["Build clean settings object"]
CheckBool --> Build
CheckEnum --> Build
CheckModel --> Build
Defaults --> Build
Build --> Save["Save atomically via temp + rename"]
Save --> End(["Ready for use"])
```

**Diagram sources**
- [companion settings module:7-78](file://companion/src/main/settings.js#L7-L78)

Practical customization:
- Adjust character scale, walking speed, motion level, wandering, pinned position, idle sleep behavior, visibility, model, success notifications, and sound volume.
- Invalid values are safely ignored and replaced with defaults, so the companion never breaks due to bad settings.

**Section sources**
- [companion settings module:1-78](file://companion/src/main/settings.js#L1-L78)
- [companion README:71-79](file://companion/README.md#L71-L79)

### Environment Variables and Root Resolution
- Agent root resolution:
  - The control panel resolves the project root from `AGENT_ROOT`, falling back to the directory containing the server script.
  - The requests inbox hook resolves the root from `AGENT_ROOT`, then `CLAUDE_PROJECT_DIR`, then the current working directory.
- Port configuration:
  - The control panel binds to a host and port derived from environment variables, defaulting to a local address and standard port.

Implications:
- Running the control panel or hooks in different directories requires setting `AGENT_ROOT` appropriately.
- Avoid relying on the current working directory when launching from IDE terminals or scripts.

**Section sources**
- [control panel server:17-19](file://.agent/ui/server.js#L17-L19)
- [requests inbox hook:13-16](file://.agent/hooks/requests-inbox.js#L13-L16)

### Configuration Loading, Merging, and Fallback Mechanisms
- Loading:
  - `CLAUDE.md` is read by the session at startup.
  - `.claude/settings.json` is parsed and validated by the control panel and installer.
  - Companion settings are parsed and validated on load, with immediate fallback to defaults.
- Merging:
  - The installer merges permissions from the source repository into the target project’s `.claude/settings.json`, preserving existing rules.
  - Existing project hooks are imported into the registry without overwriting project-owned entries.
- Fallback:
  - Missing or malformed companion settings result in defaults being used.
  - The control panel refuses to write if `.claude/settings.json` is invalid JSON.

```mermaid
flowchart TD
Install["Install agent into project"] --> MergePerm["Merge permissions into .claude/settings.json"]
Install --> ImportHooks["Import project hooks into registry"]
Install --> AddSection["Add managed section to CLAUDE.md"]
Panel["Control panel starts"] --> EnsureState["Ensure state files exist"]
Panel --> SyncSettings["Sync hooks and optional model into .claude/settings.json"]
Panel --> SyncBlocks["Update managed blocks in CLAUDE.md"]
Companion["Companion starts"] --> LoadSettings["Load JSON settings"]
LoadSettings --> Validate["Validate and clamp fields"]
Validate --> Persist["Atomic save"]
```

**Diagram sources**
- [install agent script:100-165](file://.agent/tools/install-agent.js#L100-L165)
- [control panel server:444-456](file://.agent/ui/server.js#L444-L456)
- [companion settings module:60-75](file://companion/src/main/settings.js#L60-L75)

**Section sources**
- [install agent script:1-233](file://.agent/tools/install-agent.js#L1-L233)
- [control panel server:444-456](file://.agent/ui/server.js#L444-L456)
- [companion settings module:60-75](file://companion/src/main/settings.js#L60-L75)

### State Management and Event Flow
- Agent state:
  - Active mode is stored in `.agent/state/agent.json`.
  - Pending requests are stored in `.agent/state/requests.json`.
  - Events are appended to `.agent/state/events.jsonl`.
- Companion polling:
  - The companion app polls both the event log and request list.
  - Connection status is determined by whether the state directory exists and is readable.

```mermaid
sequenceDiagram
participant Agent as "Agent Hooks"
participant State as ".agent/state/"
participant Companion as "Companion Poller"
Agent->>State : Append event line
Agent->>State : Update request status
Companion->>State : Read events.jsonl
Companion->>State : Read requests.json
Companion->>Companion : Compute visible state
Companion-->>User : Render character state
```

**Diagram sources**
- [requests inbox hook:1-27](file://.agent/hooks/requests-inbox.js#L1-L27)
- [agent events reader:92-138](file://companion/src/main/agent-events.js#L92-L138)

**Section sources**
- [requests inbox hook:1-27](file://.agent/hooks/requests-inbox.js#L1-L27)
- [agent events reader:92-138](file://companion/src/main/agent-events.js#L92-L138)

## Dependency Analysis
Key dependencies:
- `CLAUDE.md` depends on `.agent/state/agent.json` for active mode and references `.claude/settings.json` for hooks.
- `.claude/settings.json` drives hook execution and permission checks.
- The control panel server depends on `.agent/state/*` files and writes `.claude/settings.json` and `CLAUDE.md` managed blocks.
- The installer depends on `.claude/settings.json` and the control panel server to import hooks and merge permissions.
- The companion app depends on `.agent/state/events.jsonl` and `.agent/state/requests.json`, plus its own validated settings.

```mermaid
graph LR
CLAUDE["CLAUDE.md"] --> SETTINGS[".claude/settings.json"]
SETTINGS --> HOOKS[".agent/hooks/*"]
CLAUDE --> STATE[".agent/state/*"]
PANEL[".agent/ui/server.js"] --> SETTINGS
PANEL --> STATE
INSTALLER[".agent/tools/install-agent.js"] --> SETTINGS
INSTALLER --> PANEL
COMP["Companion"] --> STATE
COMP --> COMPSETTINGS["companion settings.json"]
```

**Diagram sources**
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [control panel server:27-39](file://.agent/ui/server.js#L27-L39)
- [install agent script:100-165](file://.agent/tools/install-agent.js#L100-L165)
- [agent events reader:92-138](file://companion/src/main/agent-events.js#L92-L138)

**Section sources**
- [control panel server:27-39](file://.agent/ui/server.js#L27-L39)
- [install agent script:100-165](file://.agent/tools/install-agent.js#L100-L165)

## Performance Considerations
- Hook overhead:
  - Each `PreToolUse` hook spawns Node, adding tens of milliseconds per tool call.
  - Keep hook commands fast and avoid heavy work in hooks.
- File I/O:
  - Companion settings save uses atomic write to prevent corruption.
  - Control panel writes only when content changes, reducing disk churn.
- Polling intervals:
  - Companion polls events and requests at configured intervals; adjust only if necessary to balance freshness and CPU usage.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Invalid `.claude/settings.json`:
  - The control panel refuses to write if the file is not valid JSON. Fix the JSON syntax before saving.
- Missing or unreadable state directory:
  - The companion reports disconnected status if `.agent/state/` cannot be read. Ensure the directory exists and is accessible.
- Broken companion settings:
  - If the settings file is malformed or missing, the companion falls back to defaults. Correct the file or delete it to regenerate defaults.
- Hook blocking:
  - Do not bypass hooks. Fix the reported issue instead of skipping verification.
- Environment root mismatch:
  - Set `AGENT_ROOT` explicitly when launching the control panel or hooks from unexpected directories.

**Section sources**
- [control panel server:444-456](file://.agent/ui/server.js#L444-L456)
- [agent events reader:130-138](file://companion/src/main/agent-events.js#L130-L138)
- [companion settings module:60-66](file://companion/src/main/settings.js#L60-L66)
- [CLAUDE.md:47-47](file://CLAUDE.md#L47-L47)

## Conclusion
This configuration system separates concerns clearly:
- `CLAUDE.md` defines session behavior and references runtime state.
- `.claude/settings.json` registers hooks and controls permissions.
- The control panel and installer provide safe merging and validation.
- The companion app enforces a strict settings schema with robust fallbacks.

For customization:
- Use the control panel to manage hooks, modes, and skills.
- Adjust companion settings for appearance and behavior.
- Set environment variables to control root resolution and ports.
- Follow migration steps to keep permissions and managed blocks consistent across versions.

[No sources needed since this section summarizes without analyzing specific files]