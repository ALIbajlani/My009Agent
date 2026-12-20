# Claude Code Integration

<cite>
**Referenced Files in This Document**
- [CLAUDE.md](file://CLAUDE.md)
- [settings.json](file://.claude/settings.json)
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
- [pre-commit-check.js](file://.agent/hooks/pre-commit-check.js)
- [post-file-edit.js](file://.agent/hooks/post-file-edit.js)
- [companion-events.js](file://.agent/hooks/companion-events.js)
- [notify-done.js](file://.agent/hooks/notify-done.js)
- [plan-mode.md](file://.agent/modes/plan-mode.md)
- [code-mode.md](file://.agent/modes/code-mode.md)
- [graphify-lookup.md](file://.agent/skills/graphify-lookup.md)
- [compatibility-checker.md](file://.agent/skills/compatibility-checker.md)
- [server.js](file://.agent/ui/server.js)
- [hook.test.js](file://companion/test/hook.test.js)
- [workflow.test.js](file://.agent/ui/test/workflow.test.js)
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
This document explains the Claude Code integration for hook-based operational constraints, skill definitions, and mode configuration. It focuses on:
- Hook types and events for pre/post tool execution
- Security and permission models
- Skill definition format and mode configuration
- Plan-only mode and commit checking hooks
- Implementation details for custom hooks, skills, and modes
- Practical examples and integration patterns with Claude Code sessions
- Security model to prevent unauthorized operations

## Project Structure
The integration is organized around plain files that shape how Claude Code behaves:
- Instructions and session context live in CLAUDE.md
- Hooks are Node scripts under .agent/hooks
- Modes are Markdown documents under .agent/modes
- Skills are Markdown documents under .agent/skills
- Settings (hooks and permissions) are stored in .claude/settings.json
- A local control panel server manages UI-driven changes under .agent/ui

```mermaid
graph TB
subgraph "Claude Code Session"
CC["Claude Code"]
end
subgraph "Configuration"
S[".claude/settings.json<br/>hooks + permissions"]
C["CLAUDE.md<br/>rules, modes, skills, hooks index"]
end
subgraph "Hooks"
H1[".agent/hooks/pre-commit-check.js"]
H2[".agent/hooks/post-file-edit.js"]
H3[".agent/hooks/companion-events.js"]
H4[".agent/hooks/notify-done.js"]
end
subgraph "Modes"
M1[".agent/modes/plan-mode.md"]
M2[".agent/modes/code-mode.md"]
end
subgraph "Skills"
K1[".agent/skills/graphify-lookup.md"]
K2[".agent/skills/compatibility-checker.md"]
end
subgraph "Control Panel"
U[".agent/ui/server.js"]
end
CC --> S
CC --> C
CC --> H1
CC --> H2
CC --> H3
CC --> H4
C --> M1
C --> M2
C --> K1
C --> K2
U --> S
U --> C
```

**Diagram sources**
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)
- [settings.json:1-132](file://.claude/settings.json#L1-L132)
- [server.js:43-48](file://.agent/ui/server.js#L43-L48)

**Section sources**
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)
- [settings.json:1-132](file://.claude/settings.json#L1-L132)

## Core Components
- Hook system: PreToolUse can block tools; PostToolUse runs after tools and cannot block. Additional lifecycle events include SessionStart, Stop, Notification, and UserPromptSubmit.
- Permission model: Allow/deny rules restrict Bash commands and file access.
- Mode system: plan-mode enforces read-only behavior; code-mode scopes edits to a target list.
- Skills: graphify-lookup guides dependency analysis; compatibility-checker defines runtime constraints enforced by the commit hook.
- Control panel: Manages hooks, skills, modes, and settings without manual editing.

Key behaviors:
- The PostToolUse hook refreshes the knowledge graph after structural edits.
- The PreToolUse hook blocks commits that violate compatibility constraints.
- Companion events log activity without blocking or storing sensitive data.
- Notify-done provides a desktop notification when a task ends after editing project files.

**Section sources**
- [AGENT_GUIDE.md:104-148](file://AGENT_GUIDE.md#L104-L148)
- [settings.json:101-132](file://.claude/settings.json#L101-L132)
- [pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [post-file-edit.js:1-86](file://.agent/hooks/post-file-edit.js#L1-L86)
- [companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [notify-done.js:1-78](file://.agent/hooks/notify-done.js#L1-L78)

## Architecture Overview
The hook system integrates with Claude Code at key moments:
- SessionStart: load inbox and state
- UserPromptSubmit: update inbox and companion events
- PreToolUse: run compatibility checks and companion events
- PostToolUse: rebuild graph and export vault
- Stop: notify completion

```mermaid
sequenceDiagram
participant Client as "User"
participant Claude as "Claude Code"
participant Hooks as "Hook Runner"
participant Pre as "PreToolUse"
participant Post as "PostToolUse"
participant Git as "git"
participant Graph as "Graphify"
Client->>Claude : Start session
Claude->>Hooks : SessionStart
Hooks-->>Claude : Done
Client->>Claude : Submit prompt
Claude->>Hooks : UserPromptSubmit
Hooks-->>Claude : Done
Client->>Claude : Edit/Write/MultiEdit
Claude->>Post : PostToolUse(Edit|Write|MultiEdit)
Post->>Graph : update . / export obsidian
Graph-->>Post : Result
Post-->>Claude : systemMessage
Client->>Claude : git commit
Claude->>Pre : PreToolUse(Bash|PowerShell)
Pre->>Git : diff --cached / diff HEAD
Git-->>Pre : staged files
Pre->>Pre : check compatibility rules
alt errors found
Pre-->>Claude : exit 2 (block)
else clean
Pre-->>Claude : exit 0 (allow)
end
Client->>Claude : End turn
Claude->>Hooks : Stop
Hooks-->>Claude : Done
```

**Diagram sources**
- [settings.json:1-100](file://.claude/settings.json#L1-L100)
- [pre-commit-check.js:128-154](file://.agent/hooks/pre-commit-check.js#L128-L154)
- [post-file-edit.js:60-86](file://.agent/hooks/post-file-edit.js#L60-L86)
- [companion-events.js:49-66](file://.agent/hooks/companion-events.js#L49-L66)
- [notify-done.js:59-78](file://.agent/hooks/notify-done.js#L59-L78)

## Detailed Component Analysis

### Hook System and Events
- Events:
  - PreToolUse: runs before a tool; can block via exit code 2
  - PostToolUse: runs after a tool; cannot block
  - SessionStart, Stop, Notification, UserPromptSubmit: lifecycle and status events
- Input payload:
  - tool_name, tool_input, tool_response (PostToolUse only), session_id
- Exit codes:
  - 0: allow (or no effect for PostToolUse)
  - 2: block (PreToolUse only)
- Windows notes:
  - command runs in Git Bash if available, otherwise PowerShell
  - use forward slashes in paths

Practical guidance:
- Choose event and matcher (tool name or pipe-separated list)
- Write script in .agent/hooks/
- Pipe-test with sample JSON payload
- Register in .claude/settings.json under hooks
- Validate JSON and trigger real usage
- Document in CLAUDE.md and user guide

```mermaid
flowchart TD
Start(["Hook Entry"]) --> ReadStdin["Read stdin JSON"]
ReadStdin --> Parse{"Parse OK?"}
Parse --> |No| ExitAllow["Exit 0 (no-op)"]
Parse --> |Yes| MatchEvent{"Match event/matcher?"}
MatchEvent --> |No| ExitAllow
MatchEvent --> |Yes| RunLogic["Run hook logic"]
RunLogic --> Decision{"PreToolUse?"}
Decision --> |Yes| BlockCheck{"Errors found?"}
BlockCheck --> |Yes| ExitBlock["Exit 2 (block)"]
BlockCheck --> |No| ExitAllow
Decision --> |No| ExitAllow
```

**Diagram sources**
- [AGENT_GUIDE.md:168-206](file://AGENT_GUIDE.md#L168-L206)
- [pre-commit-check.js:128-154](file://.agent/hooks/pre-commit-check.js#L128-L154)

**Section sources**
- [AGENT_GUIDE.md:168-206](file://AGENT_GUIDE.md#L168-L206)
- [settings.json:1-100](file://.claude/settings.json#L1-L100)

### Commit Checking Hook (PreToolUse)
- Purpose: Enforce compatibility constraints before committing
- Triggers: Bash or PowerShell commands containing git commit (including git -C ...)
- Behavior:
  - Collects staged files (or diff against HEAD for -a/--all)
  - Applies pattern-based rules for ES5, React 15, Fabric v5, IE11 CSS, RTL
  - Exits 2 on errors; warnings do not block
  - Outputs systemMessage for warnings in hook mode

```mermaid
flowchart TD
A(["Commit Command"]) --> B["Parse payload tool_input.command"]
B --> C{"Matches git commit?"}
C --> |No| D["Return (no-op)"]
C --> |Yes| E["Resolve root from CLAUDE_PROJECT_DIR or -C"]
E --> F["Collect staged files"]
F --> G["Apply rule set per file type"]
G --> H{"Any error?"}
H --> |Yes| I["Exit 2 (block) + stderr"]
H --> |No| J{"Warnings?"}
J --> |Yes| K["systemMessage with warnings"]
J --> |No| L["Exit 0 (allow)"]
```

**Diagram sources**
- [pre-commit-check.js:17-57](file://.agent/hooks/pre-commit-check.js#L17-L57)
- [pre-commit-check.js:82-118](file://.agent/hooks/pre-commit-check.js#L82-L118)
- [pre-commit-check.js:128-154](file://.agent/hooks/pre-commit-check.js#L128-L154)

**Section sources**
- [pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [workflow.test.js:260-271](file://.agent/ui/test/workflow.test.js#L260-L271)

### Post-Edit Hook (PostToolUse)
- Purpose: Rebuild knowledge graph and refresh Obsidian vault after structural edits
- Triggers: Edit, Write, MultiEdit
- Behavior:
  - Skips whitespace-only edits
  - Ignores node_modules, graphify-out, .agent, .git, lib, dist
  - Runs graphify update . and export obsidian
  - Always exits 0 (never blocks)
  - Leaves an edit marker for notify-done

```mermaid
flowchart TD
A(["PostToolUse"]) --> B["Parse payload"]
B --> C{"Has file_path?"}
C --> |No| Z["Exit 0"]
C --> |Yes| D["Compute relative path"]
D --> E{"In ignored dirs?"}
E --> |Yes| Z
E --> |No| F{"Structural change?"}
F --> |No| Z
F --> |Yes| G["Mark edit-pending"]
G --> H["graphify update ."]
H --> I["graphify export obsidian"]
I --> J["Write graph-checked timestamp"]
J --> K["systemMessage with result"]
K --> Z
```

**Diagram sources**
- [post-file-edit.js:21-33](file://.agent/hooks/post-file-edit.js#L21-L33)
- [post-file-edit.js:60-86](file://.agent/hooks/post-file-edit.js#L60-L86)

**Section sources**
- [post-file-edit.js:1-86](file://.agent/hooks/post-file-edit.js#L1-L86)

### Companion Events Hook
- Purpose: Log agent activity to .agent/state/events.jsonl without blocking
- Events: UserPromptSubmit, PreToolUse, Notification, Stop
- Privacy: Never stores prompt text; truncates message fields
- Rotation: Keeps newest portion of log within size limits

```mermaid
sequenceDiagram
participant Claude as "Claude Code"
participant Hook as "companion-events.js"
participant FS as ".agent/state/events.jsonl"
Claude->>Hook : UserPromptSubmit(payload)
Hook->>FS : Append task.started
Claude->>Hook : PreToolUse(payload)
Hook->>FS : Append agent.status
Claude->>Hook : Notification(payload)
Hook->>FS : Append agent.needs_input (only permission messages)
Claude->>Hook : Stop(payload)
Hook->>FS : Append task.ended
```

**Diagram sources**
- [companion-events.js:19-36](file://.agent/hooks/companion-events.js#L19-L36)
- [companion-events.js:49-66](file://.agent/hooks/companion-events.js#L49-L66)

**Section sources**
- [companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [hook.test.js:31-53](file://companion/test/hook.test.js#L31-L53)

### Notify-Done Hook (Stop)
- Purpose: Show a desktop notification when a task ends after editing project files
- Behavior:
  - Checks edit-pending marker
  - On Windows, spawns a detached PowerShell process to show a card and play a sound
  - Returns immediately; never blocks the session

**Section sources**
- [notify-done.js:1-78](file://.agent/hooks/notify-done.js#L1-L78)

### Mode Configuration
- plan-mode:
  - Read-only analysis and design
  - Allowed: Read, Grep, Glob, graph queries, read-only shell commands
  - Forbidden: Edit/Write/MultiEdit, state-changing shell commands, builds/tests that write output
- code-mode:
  - Targeted edits limited to a known target list
  - Requires confirmation of targets before editing
  - Verifies compatibility using the checker; stops at commit unless requested

```mermaid
stateDiagram-v2
[*] --> Plan
Plan --> Code : "user requests implementation"
Code --> Plan : "user asks for analysis"
Plan --> Plan : "read-only tasks"
Code --> Code : "scoped edits"
```

**Diagram sources**
- [plan-mode.md:1-68](file://.agent/modes/plan-mode.md#L1-L68)
- [code-mode.md:1-54](file://.agent/modes/code-mode.md#L1-L54)

**Section sources**
- [plan-mode.md:1-68](file://.agent/modes/plan-mode.md#L1-L68)
- [code-mode.md:1-54](file://.agent/modes/code-mode.md#L1-L54)

### Skill Definition Format
- graphify-lookup:
  - When to use: dependency, impact, location questions
  - Inputs: graph.json, graph layout structure
  - Procedure: ensure graph current, resolve names, get dependencies, open only needed files, report findings
  - Rules: graph stores structure, not line content; cost considerations
- compatibility-checker:
  - When to use: writing/editing/reviewing code for target runtime
  - Target profile: ES5 output, IE11, React 15.6.2, Fabric v5, RTL/LTR
  - Hard rules: IDs mapped to forbidden patterns and alternatives
  - Soft rules: warnings for RTL logical properties
  - Procedure: note applicable rules, avoid forbidden APIs while editing, run checker, report results

**Section sources**
- [graphify-lookup.md:1-62](file://.agent/skills/graphify-lookup.md#L1-L62)
- [compatibility-checker.md:1-69](file://.agent/skills/compatibility-checker.md#L1-L69)

### Security and Permission Model
- Permissions:
  - allow: specific Bash commands (e.g., git status, diff, log, branch, checkout, add, init, graphify, npm test) and Read/Edit/Write
  - deny: destructive git operations (merge, rebase, reset --hard), recursive deletes, reading .env/.pem files, and direct edits to decisions.jsonl
- Controls:
  - Installer avoids granting broad permissions
  - Commit check covers PowerShell and git -C scenarios
  - Hook failures are surfaced; silent failures are avoided

```mermaid
graph TB
P["Permissions.allow"] --> R1["Bash(git status*)"]
P --> R2["Bash(git diff*)"]
P --> R3["Bash(graphify *)"]
P --> R4["Read/Edit/Write"]
D["Permissions.deny"] --> X1["Bash(git merge *)"]
D --> X2["Bash(git rebase *)"]
D --> X3["Bash(rm -rf *)"]
D --> X4["Read(./.env)"]
D --> X5["Edit/Write(decisions.jsonl)"]
```

**Diagram sources**
- [settings.json:101-132](file://.claude/settings.json#L101-L132)
- [workflow.test.js:250-271](file://.agent/ui/test/workflow.test.js#L250-L271)

**Section sources**
- [settings.json:101-132](file://.claude/settings.json#L101-L132)
- [workflow.test.js:250-271](file://.agent/ui/test/workflow.test.js#L250-L271)

### Control Panel Integration
- Manages hooks, skills, modes, and settings
- Writes to:
  - .agent/state/agent.json
  - .agent/state/hooks.json
  - .claude/settings.json (hooks section rebuilt)
  - .agent/skills/*.md and .agent/modes/*.md
  - CLAUDE.md managed sections regenerated
- Validation:
  - JSON validation prevents silent ignore
  - Built-in hooks can be disabled but not deleted
  - Custom hook scripts inside custom/ are removed on delete

**Section sources**
- [server.js:43-48](file://.agent/ui/server.js#L43-L48)
- [server.js:412-441](file://.agent/ui/server.js#L412-L441)
- [server.js:726-751](file://.agent/ui/server.js#L726-L751)
- [AGENT_GUIDE.md:281-294](file://AGENT_GUIDE.md#L281-L294)

## Dependency Analysis
- Hook registration:
  - PostToolUse: Edit|Write|MultiEdit → post-file-edit.js
  - PreToolUse: Bash|PowerShell → pre-commit-check.js
  - UserPromptSubmit → requests-inbox.js and companion-events.js
  - SessionStart → requests-inbox.js
  - Stop → notify-done.js and companion-events.js
  - Notification → companion-events.js
- External tools:
  - graphify: invoked by post-file-edit.js
  - git: invoked by pre-commit-check.js
- Control panel:
  - Reads/writes settings and registry; regenerates CLAUDE.md managed sections

```mermaid
graph LR
S[".claude/settings.json"] --> H1["post-file-edit.js"]
S --> H2["pre-commit-check.js"]
S --> H3["companion-events.js"]
S --> H4["notify-done.js"]
H1 --> G["graphify"]
H2 --> GIT["git"]
U[".agent/ui/server.js"] --> S
U --> C["CLAUDE.md"]
```

**Diagram sources**
- [settings.json:1-100](file://.claude/settings.json#L1-L100)
- [server.js:43-48](file://.agent/ui/server.js#L43-L48)

**Section sources**
- [settings.json:1-100](file://.claude/settings.json#L1-L100)
- [server.js:43-48](file://.agent/ui/server.js#L43-L48)

## Performance Considerations
- Graph updates:
  - Post-edit hook runs graphify update . on structural changes; consider timeout for large repos
- Hook timeouts:
  - Configure appropriate timeouts in settings.json for long-running hooks
- Prompt cache stability:
  - Avoid editing CLAUDE.md, skills, and prompts mid-task to keep cached prefix stable
- Token efficiency:
  - Use graph queries instead of scanning many files
  - Route tasks to cheaper models where possible

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Hook never fires:
  - Settings created after session start: open /hooks once or restart Claude Code
  - Invalid JSON in settings.json: validate JSON
- Graph issues:
  - graph.json missing: run graphify update .
  - graph-deps.js lists nothing: verify path and indexing; rebuild graph
- Compatibility check:
  - Commit blocked with es5-array-methods: rewrite with indexOf or loop
  - Silent check outside git repo or nothing staged: stage files or run manually
- Output cut off:
  - Terminal truncation: run script by hand to see full output

**Section sources**
- [AGENT_GUIDE.md:220-239](file://AGENT_GUIDE.md#L220-L239)

## Conclusion
The hook system provides robust operational constraints for Claude Code:
- PreToolUse enforces compatibility and security boundaries
- PostToolUse maintains a fresh knowledge graph and vault
- Modes define safe operating contexts (plan vs code)
- Skills standardize workflows and constraints
- Permissions limit dangerous operations
- The control panel centralizes management and validation

Adhering to these patterns ensures secure, predictable, and efficient agent behavior across sessions.