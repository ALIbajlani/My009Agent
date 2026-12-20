# Security Model

<cite>
**Referenced Files in This Document**
- [companion/src/main/main.js](file://companion/src/main/main.js)
- [companion/src/preload/bridge.js](file://companion/src/preload/bridge.js)
- [companion/src/renderer/app.js](file://companion/src/renderer/app.js)
- [companion/src/main/settings.js](file://companion/src/main/settings.js)
- [.agent/hooks/companion-events.js](file://.agent/hooks/companion-events.js)
- [.agent/hooks/pre-commit-check.js](file://.agent/hooks/pre-commit-check.js)
- [.claude/settings.json](file://.claude/settings.json)
- [.agent/ui/server.js](file://.agent/ui/server.js)
- [.agent/tools/isolated-worktree-manager.js](file://.agent/tools/isolated-worktree-manager.js)
- [.agent/modes/execute-mode.md](file://.agent/modes/execute-mode.md)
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

## Introduction
This document explains MySubAgent’s security model across the agent runtime, hooks, permissions, and the desktop companion. It covers:
- User approval requirements for critical operations
- Cryptographic signing of learned rules
- Permission controls for tool execution
- Hook system security with pre/post validation
- IPC bridge security between main and renderer processes
- Git isolation strategy using separate branches
- Credential management, file access permissions, and command injection prevention
- Best practices for extending the system securely
- Secure configuration patterns and common pitfalls

## Project Structure
Security-relevant parts are organized into:
- Agent configuration and hooks under `.agent` and `.claude`
- Desktop companion Electron app under `companion`
- Control panel server under `.agent/ui`
- Isolation utilities under `.agent/tools`

```mermaid
graph TB
subgraph "Agent Runtime"
A[".claude/settings.json"]
B[".agent/hooks/*"]
C[".agent/ui/server.js"]
end
subgraph "Desktop Companion"
D["companion/src/main/main.js"]
E["companion/src/preload/bridge.js"]
F["companion/src/renderer/app.js"]
end
subgraph "Isolation & Controls"
G[".agent/tools/isolated-worktree-manager.js"]
H[".agent/modes/execute-mode.md"]
end
A --> B
C --> B
D --> E
E --> F
C --> A
G --> A
H --> A
```

**Diagram sources**
- [.claude/settings.json:1-132](file://.claude/settings.json#L1-L132)
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [.agent/hooks/pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [.agent/ui/server.js:412-900](file://.agent/ui/server.js#L412-L900)
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [.agent/tools/isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)
- [.agent/modes/execute-mode.md:1-35](file://.agent/modes/execute-mode.md#L1-L35)

**Section sources**
- [.claude/settings.json:1-132](file://.claude/settings.json#L1-L132)
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [.agent/hooks/pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [.agent/ui/server.js:412-900](file://.agent/ui/server.js#L412-L900)
- [.agent/tools/isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)
- [.agent/modes/execute-mode.md:1-35](file://.agent/modes/execute-mode.md#L1-L35)

## Core Components
- Permissions and allow/deny lists control which tools and files the agent may use.
- Hooks run before or after tools to validate, block, or observe actions.
- The UI server enforces session-based approvals and validates inputs.
- The desktop companion isolates the renderer from system access via a strict preload bridge.
- Git worktrees isolate development on per-request branches.
- Learned rules are signed and stored outside the project.

Key responsibilities:
- `.claude/settings.json`: defines allowed and denied Bash/file operations.
- `.agent/hooks/*`: implement pre/post validations and logging.
- `.agent/ui/server.js`: hosts the local control panel, enforces host headers, session tokens, and input sanitization.
- `companion/src/main/main.js`, `companion/src/preload/bridge.js`, `companion/src/renderer/app.js`: secure IPC boundary and minimal renderer API.
- `.agent/tools/isolated-worktree-manager.js`: creates and removes isolated git worktrees safely.
- `.agent/modes/execute-mode.md`: operational constraints for executing approved plans.

**Section sources**
- [.claude/settings.json:101-132](file://.claude/settings.json#L101-L132)
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [.agent/hooks/pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [.agent/ui/server.js:755-771](file://.agent/ui/server.js#L755-L771)
- [.agent/ui/server.js:872-900](file://.agent/ui/server.js#L872-L900)
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [.agent/tools/isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)
- [.agent/modes/execute-mode.md:1-35](file://.agent/modes/execute-mode.md#L1-L35)

## Architecture Overview
The security architecture is layered:
- Policy layer: permissions in `.claude/settings.json`.
- Enforcement layer: hooks (pre/post), mode constraints, and UI server validations.
- Process isolation: Electron main owns system access; renderer has a narrow bridge.
- Repository isolation: per-request branches via worktrees.
- Credential protection: signed decisions stored outside the project.

```mermaid
sequenceDiagram
participant User as "User"
participant Panel as "UI Server (.agent/ui/server.js)"
participant Agent as "Claude Code + Hooks"
participant Git as "Git Worktrees"
participant Companion as "Companion Main/Renderer"
User->>Panel : Open http : //127.0.0.1 : 4317/?k=...
Panel-->>User : Session token set in cookie
User->>Panel : Approve plan/rule (decision endpoint)
Panel->>Panel : Validate host header and session cookie
Panel-->>Agent : Persist signed decision to .agent/memory/decisions.jsonl
Agent->>Agent : PreToolUse hook runs (e.g., pre-commit-check.js)
Agent->>Git : Create worktree branch agent/<id>
Agent->>Agent : PostToolUse hook updates graph
Agent->>Companion : Emit events via .agent/state/events.jsonl
Companion->>Companion : Renderer receives state via validated bridge
```

**Diagram sources**
- [.agent/ui/server.js:872-900](file://.agent/ui/server.js#L872-L900)
- [.agent/hooks/pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [.agent/tools/isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [companion/src/main/main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)

## Detailed Component Analysis

### Permissions and Tool Execution Controls
- Allow/deny rules restrict Bash commands and file operations.
- Dangerous operations like `git merge`, `git rebase`, `git reset --hard`, recursive deletes, and reading `.env`/`.pem` are explicitly denied.
- Allowed Bash commands include safe git queries and project-specific scripts.

```mermaid
flowchart TD
Start(["Tool invocation"]) --> CheckAllow{"Allowed by allow list?"}
CheckAllow --> |No| Deny["Deny operation"]
CheckAllow --> |Yes| CheckDeny{"Matches deny list?"}
CheckDeny --> |Yes| Deny
CheckDeny --> |No| Run["Execute tool"]
Run --> PostHook["Run PostToolUse hooks"]
PostHook --> End(["Done"])
Deny --> End
```

**Diagram sources**
- [.claude/settings.json:101-132](file://.claude/settings.json#L101-L132)

**Section sources**
- [.claude/settings.json:101-132](file://.claude/settings.json#L101-L132)

### Hook System Security Model
Hooks run at key lifecycle points:
- PreToolUse: can block dangerous operations (e.g., compatibility checks before commit).
- PostToolUse: cannot block but can update artifacts (e.g., rebuild graph).
- SessionStart/UserPromptSubmit/Stop/Notification: log activity and surface user needs.

Validation mechanisms:
- Input parsing with JSON.parse and defensive defaults.
- Strict matchers and conditions limit when hooks run.
- Exit codes: 0 allows, 2 blocks (PreToolUse only).
- Output sanitization and truncation prevent oversized payloads.

```mermaid
sequenceDiagram
participant Agent as "Agent"
participant Hook as "PreToolUse Hook"
participant FS as "Filesystem"
participant Git as "Git"
Agent->>Hook : stdin payload {tool_name, tool_input, cwd}
Hook->>Hook : parse JSON, validate fields
alt Commit detected
Hook->>Git : diff --cached / diff HEAD
Git-->>Hook : staged files
Hook->>FS : read files, apply rules
FS-->>Hook : findings
Hook-->>Agent : exit 0 (warnings) or exit 2 (errors)
else Non-matching command
Hook-->>Agent : exit 0 (no-op)
end
```

**Diagram sources**
- [.agent/hooks/pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)

**Section sources**
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [.agent/hooks/pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [AGENT_GUIDE.md:168-206](file://AGENT_GUIDE.md#L168-L206)

### IPC Bridge Security (Main vs Renderer)
The renderer cannot access Node APIs, filesystem, or network directly. All interactions go through a typed bridge:
- Main process validates sender identity and message types.
- Renderer exposes a minimal API surface: update listener, interactive toggle, drag, menu open, ready, and error reporting.
- BrowserWindow options disable nodeIntegration, enable contextIsolation and sandbox.

```mermaid
classDiagram
class MainProcess {
+createWindow()
+ipcMain handlers
+validateSender(event)
}
class PreloadBridge {
+onUpdate(callback)
+setInteractive(on)
+drag(phase)
+openMenu()
+ready()
+reportModelError(message)
}
class RendererApp {
+useCharacter(character)
+syncModel(url)
+updateOverlay()
}
MainProcess --> PreloadBridge : "exposes via contextBridge"
RendererApp --> PreloadBridge : "calls limited API"
```

**Diagram sources**
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [companion/src/main/main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

**Section sources**
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [companion/src/main/main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

### Approval Workflow and Session Security
- Approvals require a session cookie set only by the link printed in the UI server console.
- Host header validation ensures requests come from localhost or configured host.
- Decision endpoints accept only paths under `/api/memory/` or `/api/requests/<id>/decision`.
- Timing-safe comparison prevents timing attacks on secret comparisons.

```mermaid
flowchart TD
Start(["Request to /api/..."]) --> HostCheck{"Host allowed?"}
HostCheck --> |No| Reject["Reject request"]
HostCheck --> |Yes| PathCheck{"Path matches approval pattern?"}
PathCheck --> |No| Reject
PathCheck --> |Yes| CookieCheck{"Session cookie present?"}
CookieCheck --> |No| Reject
CookieCheck --> |Yes| Validate["Validate body and sanitize inputs"]
Validate --> Persist["Persist signed decision"]
Persist --> Respond["Return result"]
Reject --> End(["End"])
Respond --> End
```

**Diagram sources**
- [.agent/ui/server.js:755-771](file://.agent/ui/server.js#L755-L771)
- [.agent/ui/server.js:872-900](file://.agent/ui/server.js#L872-L900)

**Section sources**
- [.agent/ui/server.js:755-771](file://.agent/ui/server.js#L755-L771)
- [.agent/ui/server.js:872-900](file://.agent/ui/server.js#L872-L900)

### Git Isolation Strategy
- Each request works on its own branch `agent/<id>` inside an isolated worktree.
- Worktree creation requires a valid branch name and resolves baseRef to an immutable commit.
- Removal validates ownership, branch match, and clean tree status.
- Worker refuses to commit outside the expected branch.

```mermaid
flowchart TD
Start(["Create worktree"]) --> ValidateBranch{"Valid branch name?"}
ValidateBranch --> |No| Error["Throw invalid arguments"]
ValidateBranch --> |Yes| ResolveCommit["Resolve baseRef to commit"]
ResolveCommit --> AddWorktree["git worktree add -b branch -- <dir> commit"]
AddWorktree --> Return["Return worktree path and branch"]
Return --> Cleanup{"Remove worktree?"}
Cleanup --> |Yes| VerifyOwnership{"Registered and branch matches?"}
VerifyOwnership --> |No| Error
VerifyOwnership --> |Yes| CleanTree{"Uncommitted changes?"}
CleanTree --> |Yes| Error
CleanTree --> |No| Remove["git worktree remove"]
Cleanup --> |No| End(["Done"])
Remove --> End
Error --> End
```

**Diagram sources**
- [.agent/tools/isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)

**Section sources**
- [.agent/tools/isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)
- [AGENT_GUIDE.md:296-315](file://AGENT_GUIDE.md#L296-L315)

### Credential Management and File Access Permissions
- Decisions are signed with a key located outside the project (`~/.agent009/memory.key`).
- Direct Edit/Write to `decisions.jsonl` is denied in permissions.
- `.env` and `.pem` files are blocked from Read.
- Settings file contains no secrets and falls back to defaults if corrupted.

Best practices:
- Keep secrets out of project directories.
- Use explicit allow/deny rules to minimize exposure.
- Validate settings on load and save atomically.

**Section sources**
- [.claude/settings.json:118-132](file://.claude/settings.json#L118-L132)
- [companion/src/main/settings.js:1-78](file://companion/src/main/settings.js#L1-L78)
- [AGENT_GUIDE.md:353-379](file://AGENT_GUIDE.md#L353-L379)

### Command Injection Prevention
- UI server validates host headers and rejects non-local hosts.
- File paths passed to check endpoints are resolved against ROOT and must exist within the project.
- Hook inputs are parsed defensively; unknown or malformed payloads are ignored without blocking the agent.
- Pre-commit hook parses stdin JSON and checks specific fields before acting.

```mermaid
flowchart TD
Start(["POST /api/check"]) --> ParseFiles["Parse files array"]
ParseFiles --> Resolve["Resolve each file to absolute path"]
Resolve --> InsideRoot{"Inside ROOT?"}
InsideRoot --> |No| Fail["Fail with 400"]
InsideRoot --> |Yes| Exists{"File exists?"}
Exists --> |No| Fail
Exists --> |Yes| RunChecker["Run checker with resolved files"]
RunChecker --> Result["Return result"]
Fail --> End(["End"])
Result --> End
```

**Diagram sources**
- [.agent/ui/server.js:872-900](file://.agent/ui/server.js#L872-L900)

**Section sources**
- [.agent/ui/server.js:872-900](file://.agent/ui/server.js#L872-L900)
- [.agent/hooks/pre-commit-check.js:128-154](file://.agent/hooks/pre-commit-check.js#L128-L154)

### Mode Constraints for Executing Plans
- Execute mode limits edits to files listed in the approved plan.
- Steps must be verified before proceeding; failures stop execution.
- No committing, pushing, or installing unless explicitly requested.

**Section sources**
- [.agent/modes/execute-mode.md:1-35](file://.agent/modes/execute-mode.md#L1-L35)

## Dependency Analysis
- `.claude/settings.json` governs tool permissions consumed by hooks and agent runtime.
- Hooks depend on environment variables (`CLAUDE_PROJECT_DIR`) and git availability.
- UI server depends on crypto for session tokens and timing-safe comparisons.
- Companion main process depends on preload bridge for secure IPC.
- Worktree manager depends on git CLI and validates branch names rigorously.

```mermaid
graph LR
S[".claude/settings.json"] --> H1[".agent/hooks/pre-commit-check.js"]
S --> H2[".agent/hooks/companion-events.js"]
U[".agent/ui/server.js"] --> S
U --> H1
M["companion/src/main/main.js"] --> P["companion/src/preload/bridge.js"]
P --> R["companion/src/renderer/app.js"]
W[".agent/tools/isolated-worktree-manager.js"] --> S
```

**Diagram sources**
- [.claude/settings.json:1-132](file://.claude/settings.json#L1-L132)
- [.agent/hooks/pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [.agent/ui/server.js:755-771](file://.agent/ui/server.js#L755-L771)
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [.agent/tools/isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)

**Section sources**
- [.claude/settings.json:1-132](file://.claude/settings.json#L1-L132)
- [.agent/hooks/pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [.agent/ui/server.js:755-771](file://.agent/ui/server.js#L755-L771)
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [companion/src/preload/bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [.agent/tools/isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)

## Performance Considerations
- Hooks should be lightweight; long-running tasks increase latency and risk timeouts.
- The post-edit hook rebuilds the graph; consider increasing timeout for large repos.
- Renderer frames adapt FPS based on state to reduce CPU usage during idle/sleep states.
- Event logs rotate to keep size bounded.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and mitigations:
- Hook never fires: ensure `.claude/settings.json` is valid JSON and loaded at session start.
- Commit blocked: fix compatibility errors reported by the pre-commit hook.
- Graph not updated: confirm graph build and that edits are non-whitespace code changes.
- Companion shows offline: verify event log exists and companion is running.

**Section sources**
- [AGENT_GUIDE.md:220-239](file://AGENT_GUIDE.md#L220-L239)
- [.agent/hooks/pre-commit-check.js:1-154](file://.agent/hooks/pre-commit-check.js#L1-L154)
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)

## Conclusion
MySubAgent employs a defense-in-depth strategy:
- Explicit permission allow/deny lists constrain tool and file access.
- Hooks enforce pre/post validations with clear exit semantics.
- The UI server secures approvals with host validation and session cookies.
- The renderer is isolated from system resources via a strict preload bridge.
- Git worktrees isolate development per request, preventing accidental merges or pushes.
- Credentials and decisions are protected outside the project and signed.
Following the best practices and avoiding common pitfalls ensures robust, auditable, and safe agent behavior.

[No sources needed since this section summarizes without analyzing specific files]