# Hook System

<cite>
**Referenced Files in This Document**
- [settings.json](file://.claude/settings.json)
- [pre-commit-check.js](file://.agent/hooks/pre-commit-check.js)
- [post-file-edit.js](file://.agent/hooks/post-file-edit.js)
- [companion-events.js](file://.agent/hooks/companion-events.js)
- [notify-done.js](file://.agent/hooks/notify-done.js)
- [requests-inbox.js](file://.agent/hooks/requests-inbox.js)
- [server.js](file://.agent/ui/server.js)
- [index.html](file://.agent/ui/index.html)
- [install-agent.js](file://.agent/tools/install-agent.js)
- [hook.test.js](file://companion/test/hook.test.js)
- [control-panel.test.js](file://.agent/ui/test/control-panel.test.js)
- [CLAUDE.md](file://CLAUDE.md)
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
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
10. [Appendices](#appendices)

## Introduction
This document explains the Claude Code integration hook system used by this project. It covers hook types, events, lifecycle, input and output contracts, security and permission models, registration through configuration, debugging techniques, and practical examples for pre-commit checks, post-file edit handlers, and custom tool execution hooks. The goal is to help you implement secure, reliable hooks with proper error handling and logging while avoiding common pitfalls.

## Project Structure
Hooks are Node scripts under `.agent/hooks`. They are registered in `.claude/settings.json` and can be managed through the control panel UI. Built-in hooks are defined in the UI server and imported from existing settings during installation.

```mermaid
graph TB
A["Claude Code Runtime"] --> B[".claude/settings.json<br/>hooks registry"]
B --> C["PreToolUse: Bash|PowerShell<br/>node .agent/hooks/pre-commit-check.js"]
B --> D["PostToolUse: Edit|Write|MultiEdit<br/>node .agent/hooks/post-file-edit.js"]
B --> E["UserPromptSubmit / SessionStart<br/>node .agent/hooks/requests-inbox.js"]
B --> F["Stop<br/>node .agent/hooks/notify-done.js"]
B --> G["Notification / PreToolUse / UserPromptSubmit / Stop<br/>node .agent/hooks/companion-events.js"]
H["Control Panel UI"] --> I[".agent/ui/server.js<br/>validation + buildHooksSection()"]
I --> B
J["Installer"] --> B
```

**Diagram sources**
- [settings.json:2-99](file://.claude/settings.json#L2-L99)
- [server.js:44-50](file://.agent/ui/server.js#L44-L50)
- [install-agent.js:100-136](file://.agent/tools/install-agent.js#L100-L136)

**Section sources**
- [settings.json:1-133](file://.claude/settings.json#L1-L133)
- [CLAUDE.md:31-47](file://CLAUDE.md#L31-L47)
- [server.js:44-50](file://.agent/ui/server.js#L44-L50)
- [install-agent.js:100-136](file://.agent/tools/install-agent.js#L100-L136)

## Core Components
- Event-driven hooks run external commands at specific moments in the agent lifecycle.
- Events include `PreToolUse`, `PostToolUse`, `UserPromptSubmit`, `SessionStart`, `Stop`, and `Notification`.
- Each event can have one or more matcher groups that filter tools or conditions.
- Hooks read JSON from stdin, perform work, and exit with a status code. For `PreToolUse`, exit code 2 blocks execution; other hooks should generally exit 0.
- Hooks may emit structured messages via stdout for the host to display as status or system messages.

Key behaviors:
- `pre-commit-check.js`: Validates staged files against compatibility rules before committing. Exits 2 on errors to block commits.
- `post-file-edit.js`: Rebuilds graphs and exports documentation after structural edits. Never blocks (always exits 0).
- `companion-events.js`: Appends lightweight events to a log file without blocking the agent.
- `notify-done.js`: Shows a desktop notification when a task ends after editing files.
- `requests-inbox.js`: Injects context about active mode, approved rules, and pending requests into the agent’s context.

**Section sources**
- [pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [post-file-edit.js:1-86](file://.agent/hooks/post-file-edit.js#L1-L86)
- [companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [notify-done.js:1-78](file://.agent/hooks/notify-done.js#L1-L78)
- [requests-inbox.js:1-87](file://.agent/hooks/requests-inbox.js#L1-L87)

## Architecture Overview
The hook system integrates with Claude Code through configuration and command execution. The control panel validates and persists hook definitions, which are then translated into the settings format consumed by the runtime.

```mermaid
sequenceDiagram
participant User as "User"
participant UI as "Control Panel UI"
participant Server as ".agent/ui/server.js"
participant Settings as ".claude/settings.json"
participant Runtime as "Claude Code Runtime"
participant Hook as "Hook Script"
User->>UI : Create/Edit Hook
UI->>Server : POST/PUT /api/hooks
Server->>Server : cleanHook() validation
Server->>Settings : writeHooks()
Note over Settings : Persists hooks object
Runtime->>Settings : Read hooks registry
Runtime->>Hook : Execute command with stdin payload
Hook-->>Runtime : Exit code + optional stdout
Runtime-->>User : Status message / block (PreToolUse)
```

**Diagram sources**
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [server.js:429-441](file://.agent/ui/server.js#L429-L441)
- [server.js:852-862](file://.agent/ui/server.js#L852-L862)
- [settings.json:2-99](file://.claude/settings.json#L2-L99)

## Detailed Component Analysis

### PreToolUse: Pre-commit Compatibility Check
This hook runs before `Bash` or `PowerShell` tools when the matcher matches commit-related commands. It inspects staged files (or tracked changes for `-a`) and enforces compatibility rules for legacy targets. Errors set exit code 2 to block the commit; warnings do not block.

```mermaid
flowchart TD
Start(["Hook Entry"]) --> Parse["Parse stdin JSON"]
Parse --> ToolCheck{"tool_name is Bash/PowerShell?"}
ToolCheck --> |No| EndSilent["Exit silently"]
ToolCheck --> |Yes| ExtractCmd["Extract command and root dir"]
ExtractCmd --> CommitMatch{"Matches git commit?"}
CommitMatch --> |No| EndSilent
CommitMatch --> |Yes| ListFiles["List staged or tracked files"]
ListFiles --> Scan["Scan files with rule patterns"]
Scan --> Format["Format findings"]
Format --> Errors{"Any errors?"}
Errors --> |Yes| Block["Set exitCode=2 and report"]
Errors --> |No| Warnings{"Any warnings?"}
Warnings --> |Yes| ReportWarnings["Report warnings"]
Warnings --> |No| Clean["Clean result"]
Block --> End(["Exit"])
ReportWarnings --> End
Clean --> End
```

**Diagram sources**
- [pre-commit-check.js:128-154](file://.agent/hooks/pre-commit-check.js#L128-L154)
- [pre-commit-check.js:17-57](file://.agent/hooks/pre-commit-check.js#L17-L57)
- [pre-commit-check.js:82-101](file://.agent/hooks/pre-commit-check.js#L82-L101)

**Section sources**
- [pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [settings.json:16-37](file://.claude/settings.json#L16-L37)

### PostToolUse: Post-file Edit Handler
This hook runs after `Edit`, `Write`, or `MultiEdit` operations. It detects structural changes to code files, rebuilds the dependency graph, updates a marker for completion notifications, and exports documentation. It never blocks edits.

```mermaid
flowchart TD
Start(["Hook Entry"]) --> Parse["Parse stdin JSON"]
Parse --> HasPath{"Has file_path?"}
HasPath --> |No| EndSilent["Exit silently"]
HasPath --> Resolve["Resolve relative path and validate scope"]
Resolve --> Mark["Mark edit-pending state"]
Mark --> IsCode{"Is code file?"}
IsCode --> |No| EndSilent
IsCode --> |Yes| Ignored{"In ignored dirs?"}
Ignored --> |Yes| EndSilent
Ignored --> |No| Structural{"Structural change?"}
Structural --> |No| EndSilent
Structural --> |Yes| UpdateGraph["Run graphify update"]
UpdateGraph --> ExportObsidian["Run graphify export obsidian"]
ExportObsidian --> End(["Exit 0"])
```

**Diagram sources**
- [post-file-edit.js:60-86](file://.agent/hooks/post-file-edit.js#L60-L86)
- [post-file-edit.js:25-43](file://.agent/hooks/post-file-edit.js#L25-L43)

**Section sources**
- [post-file-edit.js:1-86](file://.agent/hooks/post-file-edit.js#L1-L86)
- [settings.json:3-15](file://.claude/settings.json#L3-L15)

### Companion Events Logger
This hook appends lightweight events to a JSONL file for the desktop companion. It filters sensitive data, rotates logs, and always exits 0 to avoid blocking the agent.

```mermaid
flowchart TD
Start(["Hook Entry"]) --> Parse["Parse stdin JSON"]
Parse --> BuildEvent["Build event based on name"]
BuildEvent --> Valid{"Event valid?"}
Valid --> |No| EndSilent["Exit silently"]
Valid --> Rotate{"File too large?"}
Rotate --> |Yes| Truncate["Keep newest lines"]
Rotate --> |No| Append["Append event line"]
Truncate --> Append
Append --> End(["Exit 0"])
```

**Diagram sources**
- [companion-events.js:19-36](file://.agent/hooks/companion-events.js#L19-L36)
- [companion-events.js:38-57](file://.agent/hooks/companion-events.js#L38-L57)

**Section sources**
- [companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)

### Stop Notification
This hook shows a desktop notification when a task ends after editing files. It spawns a detached PowerShell process and returns immediately.

```mermaid
flowchart TD
Start(["Hook Entry"]) --> MarkerExists{"edit-pending exists?"}
MarkerExists --> |No| EndSilent["Exit silently"]
MarkerExists --> |Yes| RemoveMarker["Remove marker"]
RemoveMarker --> Platform{"Windows?"}
Platform --> |No| EndSilent
Platform --> |Yes| Spawn["Spawn detached PowerShell"]
Spawn --> End(["Exit 0"])
```

**Diagram sources**
- [notify-done.js:59-78](file://.agent/hooks/notify-done.js#L59-L78)

**Section sources**
- [notify-done.js:1-78](file://.agent/hooks/notify-done.js#L1-L78)

### Requests Inbox Context Injector
This hook injects context about active mode, approved rules, and pending requests into the agent’s context. It prints structured output only when there is new information.

```mermaid
flowchart TD
Start(["Hook Entry"]) --> DrainStdin["Drain stdin"]
DrainStdin --> ModeLine["Compute mode line"]
ModeLine --> RulesPart["Compute rules part"]
RulesPart --> RequestLines["Compute request lines"]
RequestLines --> AnyParts{"Any parts?"}
AnyParts --> |No| EndSilent["Exit silently"]
AnyParts --> |Yes| Emit["Emit structured output"]
Emit --> End(["Exit 0"])
```

**Diagram sources**
- [requests-inbox.js:72-87](file://.agent/hooks/requests-inbox.js#L72-L87)

**Section sources**
- [requests-inbox.js:1-87](file://.agent/hooks/requests-inbox.js#L1-L87)

## Dependency Analysis
Hooks depend on:
- Configuration in `.claude/settings.json` for event registration, matchers, timeouts, and status messages.
- Control panel validation and persistence via `.agent/ui/server.js`.
- Installer import logic to migrate existing settings into the control panel registry.
- External tools such as `git` and `graphify`.

```mermaid
graph LR
Settings[".claude/settings.json"] --> Runtime["Claude Code Runtime"]
Server[".agent/ui/server.js"] --> Settings
Installer[".agent/tools/install-agent.js"] --> Settings
Runtime --> PreCommit[".agent/hooks/pre-commit-check.js"]
Runtime --> PostEdit[".agent/hooks/post-file-edit.js"]
Runtime --> Companion[".agent/hooks/companion-events.js"]
Runtime --> NotifyDone[".agent/hooks/notify-done.js"]
Runtime --> Inbox[".agent/hooks/requests-inbox.js"]
PreCommit --> Git["git"]
PostEdit --> Graphify["graphify"]
```

**Diagram sources**
- [settings.json:2-99](file://.claude/settings.json#L2-L99)
- [server.js:44-50](file://.agent/ui/server.js#L44-L50)
- [install-agent.js:100-136](file://.agent/tools/install-agent.js#L100-L136)

**Section sources**
- [settings.json:1-133](file://.claude/settings.json#L1-L133)
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [install-agent.js:100-136](file://.agent/tools/install-agent.js#L100-L136)

## Performance Considerations
- Keep hooks fast and non-blocking. Use short timeouts for lightweight tasks and longer timeouts only where necessary.
- Avoid heavy I/O in hot paths like `PreToolUse`; prefer quick validations and defer expensive work to `PostToolUse`.
- Log rotation prevents unbounded growth in event logs.
- Skip unnecessary work by checking file scopes, ignored directories, and whitespace-only changes.
- Prefer structured stdout messages for minimal overhead and clear reporting.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Hook failures: Ensure scripts parse stdin safely and handle malformed JSON without crashing. Always set an explicit exit code.
- Permission errors: Review allow/deny lists in permissions. Restrict dangerous commands and sensitive reads/writes.
- Silent hook failures: Validate JSON in `.claude/settings.json` and test hooks using the control panel’s test endpoint.
- Long-running hooks: Adjust timeouts and consider moving heavy work to background processes or separate tools.
- Debugging: Use the control panel’s test feature to run hooks with sample payloads and inspect exit codes and outputs.

Practical steps:
- Validate settings JSON before use.
- Trigger hooks manually where possible (for example, running the pre-commit check directly).
- Inspect generated outputs and logs in `.agent/state`.
- Confirm matchers and conditions target the intended tools and commands.

**Section sources**
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)
- [control-panel.test.js:294-318](file://.agent/ui/test/control-panel.test.js#L294-L318)
- [settings.json:101-131](file://.claude/settings.json#L101-L131)

## Conclusion
The hook system provides a flexible, configurable way to enforce policies, enrich context, and integrate external tools around Claude Code’s lifecycle. By following the input/output contracts, respecting permissions, and implementing robust error handling and logging, you can create reliable hooks that enhance safety and productivity without impeding the agent’s workflow.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Hook Lifecycle and Contracts
- Input: JSON payload on stdin containing event-specific fields such as `tool_name`, `tool_input`, `cwd`, and `session_id`.
- Output: Optional structured JSON on stdout for status or additional context; exit code determines behavior (especially for `PreToolUse`).
- Lifecycle:
  - `PreToolUse`: Runs before tool execution; can block with exit code 2.
  - `PostToolUse`: Runs after tool execution; cannot block.
  - `UserPromptSubmit` / `SessionStart`: Enrich context at prompt/session boundaries.
  - `Stop`: Run at end of turn; notify or finalize side effects.
  - `Notification`: React to permission prompts or informational messages.

**Section sources**
- [pre-commit-check.js:128-154](file://.agent/hooks/pre-commit-check.js#L128-L154)
- [post-file-edit.js:60-86](file://.agent/hooks/post-file-edit.js#L60-L86)
- [companion-events.js:19-36](file://.agent/hooks/companion-events.js#L19-L36)
- [notify-done.js:59-78](file://.agent/hooks/notify-done.js#L59-L78)
- [requests-inbox.js:72-87](file://.agent/hooks/requests-inbox.js#L72-L87)

### Security and Permission Model
- Permissions define allowed and denied commands and file access patterns.
- Deny entries take precedence to prevent risky operations.
- Hooks should respect these constraints and avoid reading or writing sensitive files unless explicitly permitted.

**Section sources**
- [settings.json:101-131](file://.claude/settings.json#L101-L131)

### Registration and Configuration
- Register hooks in `.claude/settings.json` under the `hooks` object grouped by event.
- Each group includes `matcher` and `hooks` array with `type`, `command`, `timeout`, and optional `statusMessage` and `if` condition.
- The control panel validates inputs and builds the settings structure automatically.
- The installer imports existing settings into the panel registry.

**Section sources**
- [settings.json:2-99](file://.claude/settings.json#L2-L99)
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [server.js:429-441](file://.agent/ui/server.js#L429-L441)
- [install-agent.js:100-136](file://.agent/tools/install-agent.js#L100-L136)

### Practical Examples
- Pre-commit checks: Use `PreToolUse` with matcher `Bash|PowerShell` to validate staged files before committing. See the compatibility checker implementation.
- Post-file edit handlers: Use `PostToolUse` with matcher `Edit|Write|MultiEdit` to rebuild graphs and export documentation after structural changes.
- Custom tool execution hooks: Add a new event group in settings pointing to your script; ensure it parses stdin, performs checks, and exits appropriately.

**Section sources**
- [pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [post-file-edit.js:1-86](file://.agent/hooks/post-file-edit.js#L1-L86)
- [settings.json:3-37](file://.claude/settings.json#L3-L37)

### Debugging Techniques
- Use the control panel’s test endpoint to run hooks with sample payloads and inspect exit codes and outputs.
- Validate settings JSON to ensure hooks are recognized.
- Trigger hooks manually where applicable (for example, running the pre-commit check directly).
- Monitor `.agent/state` for markers and logs produced by hooks.

**Section sources**
- [index.html:460-470](file://.agent/ui/index.html#L460-L470)
- [index.html:816-824](file://.agent/ui/index.html#L816-L824)
- [server.js:852-862](file://.agent/ui/server.js#L852-L862)
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)

### Guidelines for Secure Hook Development
- Treat all stdin input as untrusted; parse safely and handle errors.
- Respect permissions; avoid reading or writing sensitive files.
- Keep hooks deterministic and idempotent where possible.
- Provide clear, concise status messages and structured outputs.
- Test thoroughly with edge cases and malformed inputs.

[No sources needed since this section provides general guidance]