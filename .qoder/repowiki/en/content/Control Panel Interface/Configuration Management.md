# Configuration Management

<cite>
**Referenced Files in This Document**
- [server.js](file://.agent/ui/server.js)
- [index.html](file://.agent/ui/index.html)
- [agent.json](file://.agent/state/agent.json)
- [hooks.json](file://.agent/state/hooks.json)
- [memory.js](file://.agent/tools/memory.js)
- [install-agent.js](file://.agent/tools/install-agent.js)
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
This document explains how the control panel manages agent configuration. It covers editing modes, skills, hooks, and global settings; validation and schema enforcement; change tracking; synchronization with JSON files; backup and restore strategies; versioning and migration; and security considerations for sensitive values and user permissions.

The control panel is a local HTTP server that exposes browser-editable resources and writes to well-known project files. It validates all inputs, persists changes atomically, regenerates derived outputs, and enforces session-based approvals for sensitive operations.

## Project Structure
Configuration-related assets are organized as follows:
- Control panel UI and server: `.agent/ui/`
- Agent runtime state: `.agent/state/`
- Hooks registry: `.agent/state/hooks.json`
- Global Claude settings: `.claude/settings.json`
- Memory and decisions (outside project): `~/.agent009/`
- Installer merges project-level settings and permissions: `.agent/tools/install-agent.js`

```mermaid
graph TB
subgraph "Control Panel"
UI["Browser UI<br/>.agent/ui/index.html"]
Server["HTTP Server<br/>.agent/ui/server.js"]
end
subgraph "Agent State"
AgentJSON[".agent/state/agent.json"]
HooksJSON[".agent/state/hooks.json"]
end
subgraph "Derived Outputs"
SettingsJSON[".claude/settings.json"]
ClaudeMD["CLAUDE.md"]
end
subgraph "Memory"
Decisions["decisions.jsonl"]
KeyFile["memory.key"]
end
UI --> Server
Server --> AgentJSON
Server --> HooksJSON
Server --> SettingsJSON
Server --> ClaudeMD
Server --> Decisions
Server --> KeyFile
```

**Diagram sources**
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- [server.js:444-518](file://.agent/ui/server.js#L444-L518)
- [server.js:292-305](file://.agent/ui/server.js#L292-L305)

**Section sources**
- [server.js:1-41](file://.agent/ui/server.js#L1-L41)
- [index.html:33-41](file://.agent/ui/index.html#L33-L41)

## Core Components
- Agent settings editor: name, active mode, model selection.
- Skills manager: create, read, update, delete Markdown skills.
- Modes reader: read mode content; activation goes through agent settings.
- Hooks registry: create, update, delete, test hooks; sync to `.claude/settings.json`.
- Requests and plan approval: create requests, approve/reject plans.
- Memory and decisions: signed append-only decisions, proposals, lessons.
- Graph freshness and checks: code map status and pre-commit checker integration.

Key responsibilities:
- Validate all inputs against strict schemas.
- Persist changes atomically using temp files and rename.
- Regenerate derived outputs after mutations.
- Enforce host, header, and session controls for sensitive endpoints.

**Section sources**
- [server.js:417-425](file://.agent/ui/server.js#L417-L425)
- [server.js:683-702](file://.agent/ui/server.js#L683-L702)
- [server.js:717-751](file://.agent/ui/server.js#L717-L751)
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [server.js:301-353](file://.agent/ui/server.js#L301-L353)
- [server.js:564-658](file://.agent/ui/server.js#L564-L658)

## Architecture Overview
The control panel provides REST-like endpoints served by a Node HTTP server. The UI calls these endpoints to edit configuration. After each mutation, the server synchronizes derived outputs and returns the current state to refresh the UI.

```mermaid
sequenceDiagram
participant Browser as "Browser UI"
participant Server as "Control Panel Server"
participant FS as "Filesystem"
participant Derived as "Derived Outputs"
Browser->>Server : POST /api/agent {name, mode, model}
Server->>FS : Write .agent/state/agent.json (atomic)
Server->>Derived : Sync .claude/settings.json and CLAUDE.md
Server-->>Browser : {ok : true, state : {...}}
```

**Diagram sources**
- [server.js:803-808](file://.agent/ui/server.js#L803-L808)
- [server.js:662-664](file://.agent/ui/server.js#L662-L664)
- [server.js:444-518](file://.agent/ui/server.js#L444-L518)

## Detailed Component Analysis

### Agent Settings Editor
- Fields: name, mode, model.
- Validation:
  - Name must be non-empty, ≤40 chars, no line breaks.
  - Mode must exist on disk.
  - Model must be one of the allowed choices.
- Persistence:
  - Writes `.agent/state/agent.json`.
  - On success, regenerates `.claude/settings.json` and `CLAUDE.md`.

```mermaid
flowchart TD
Start(["Edit Agent Settings"]) --> ValidateName["Validate name"]
ValidateName --> ValidateMode{"Mode exists?"}
ValidateMode --> |No| ErrorMode["Return error: invalid mode"]
ValidateMode --> |Yes| ValidateModel{"Model allowed?"}
ValidateModel --> |No| ErrorModel["Return error: unsupported model"]
ValidateModel --> |Yes| SaveAgent["Write agent.json"]
SaveAgent --> SyncOutputs["Sync settings.json and CLAUDE.md"]
SyncOutputs --> ReturnState["Return updated state"]
ErrorMode --> End(["Done"])
ErrorModel --> End
ReturnState --> End
```

**Diagram sources**
- [server.js:417-425](file://.agent/ui/server.js#L417-L425)
- [server.js:662-664](file://.agent/ui/server.js#L662-L664)
- [server.js:444-518](file://.agent/ui/server.js#L444-L518)

**Section sources**
- [server.js:417-425](file://.agent/ui/server.js#L417-L425)
- [server.js:803-808](file://.agent/ui/server.js#L803-L808)
- [agent.json:1-6](file://.agent/state/agent.json#L1-L6)

### Skills Manager
- Create: generates a template if content is not provided; enforces name format and uniqueness.
- Read/Update/Delete: validates existence and content size limits.
- Content stored as Markdown under `.agent/skills/<name>.md`.

```mermaid
flowchart TD
Start(["Create Skill"]) --> CheckName["Validate name"]
CheckName --> Exists{"Exists?"}
Exists --> |Yes| Conflict["Return conflict"]
Exists --> |No| EnsureContent["Ensure description present"]
EnsureContent --> WriteFile["Write skill file"]
WriteFile --> SyncAll["Regenerate derived outputs"]
SyncAll --> Done(["Done"])
Conflict --> Done
```

**Diagram sources**
- [server.js:683-690](file://.agent/ui/server.js#L683-L690)
- [server.js:692-702](file://.agent/ui/server.js#L692-L702)

**Section sources**
- [server.js:683-702](file://.agent/ui/server.js#L683-L702)

### Modes Reader
- Modes are Markdown files under `.agent/modes/<name>.md`.
- The UI reads mode content via API; activation is done by updating agent settings.

**Section sources**
- [server.js:184-193](file://.agent/ui/server.js#L184-L193)
- [server.js:825-828](file://.agent/ui/server.js#L825-L828)

### Hooks Registry
- Schema-enforced fields: event, matcher, condition, command, timeout, statusMessage, enabled.
- Allowed events are enumerated; lengths and formats are validated.
- Mutations write `.agent/state/hooks.json`; then `.claude/settings.json` is regenerated from enabled hooks.
- Built-in hooks cannot be deleted; they can only be disabled.

```mermaid
classDiagram
class Hook {
+string id
+boolean builtin
+boolean enabled
+string event
+string matcher
+string condition
+string command
+number timeout
+string statusMessage
}
class HooksRegistry {
+readHooks() Hook[]
+createHook(body) void
+updateHook(id, body) void
+deleteHook(id) void
+buildHooksSection(registry) object
}
HooksRegistry --> Hook : "manages"
```

**Diagram sources**
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [server.js:429-442](file://.agent/ui/server.js#L429-L442)
- [server.js:717-751](file://.agent/ui/server.js#L717-L751)

**Section sources**
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [server.js:717-751](file://.agent/ui/server.js#L717-L751)
- [hooks.json:1-102](file://.agent/state/hooks.json#L1-L102)

### Requests and Plan Approval
- Requests track ideas and work items; plans are approved or rejected by the user.
- Only the control panel can decide; the agent cannot self-approve.
- Approvals require a secure session cookie set by the server’s startup link.

```mermaid
sequenceDiagram
participant UI as "UI"
participant Server as "Server"
participant FS as "requests.json"
UI->>Server : POST /api/requests {kind, text, ...}
Server->>FS : Append request
UI->>Server : POST /api/requests/ : id/decision {decision}
Server->>FS : Update status and timestamps
Server-->>UI : Updated state
```

**Diagram sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [server.js:830-838](file://.agent/ui/server.js#L830-L838)

**Section sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [server.js:830-838](file://.agent/ui/server.js#L830-L838)

### Memory and Decisions
- Signed, append-only decisions stored outside the project.
- A per-user key protects signatures; key file has restrictive permissions.
- Proposals allow editing rule, scope, and duration before approval.
- Lessons track repeated issues; ineffective decisions are flagged.

```mermaid
flowchart TD
Start(["Add Decision"]) --> Sign["Sign decision with memory key"]
Sign --> Append["Append to decisions.jsonl"]
Append --> Return["Return created decision"]
```

**Diagram sources**
- [server.js:292-305](file://.agent/ui/server.js#L292-L305)
- [memory.js:11-34](file://.agent/tools/memory.js#L11-L34)

**Section sources**
- [server.js:292-353](file://.agent/ui/server.js#L292-L353)
- [memory.js:11-34](file://.agent/tools/memory.js#L11-L34)

### Graph Freshness and Checks
- Tracks whether the code graph is fresh, behind, stale, or missing.
- Provides rebuild endpoint and marks graph checked when successful.
- Integrates with a pre-commit checker script.

**Section sources**
- [server.js:564-635](file://.agent/ui/server.js#L564-L635)
- [server.js:864-884](file://.agent/ui/server.js#L864-L884)

## Dependency Analysis
- The server depends on filesystem paths defined at startup.
- Derived outputs depend on the current registry and agent settings.
- Memory module isolates sensitive keys and decisions outside the project tree.
- Installer merges project-level permissions into `.claude/settings.json`.

```mermaid
graph LR
Server["server.js"] --> Paths["FILES constants"]
Server --> State["agent.json, hooks.json"]
Server --> Derived["settings.json, CLAUDE.md"]
Server --> Memory["memory.js"]
Installer["install-agent.js"] --> Settings[".claude/settings.json"]
```

**Diagram sources**
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- [server.js:444-518](file://.agent/ui/server.js#L444-L518)
- [memory.js:11-34](file://.agent/tools/memory.js#L11-L34)
- [install-agent.js:134-165](file://.agent/tools/install-agent.js#L134-L165)

**Section sources**
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- [install-agent.js:134-165](file://.agent/tools/install-agent.js#L134-L165)

## Performance Considerations
- Atomic writes prevent partial files during crashes.
- Derived output regeneration runs once per mutation batch.
- Graph scanning caps file count and skips large directories to avoid slowdowns.
- Request bodies are limited to prevent oversized payloads.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Invalid input errors: check field lengths, allowed values, and required fields.
- Host or header rejection: ensure requests originate from the panel URL and include the required header.
- Session-required endpoints: open the panel from the server’s printed link to obtain the session cookie.
- File permission errors: verify ownership and permissions for memory key and decision files.
- Graph out-of-date: use the rebuild endpoint and confirm the freshness status.

**Section sources**
- [server.js:755-767](file://.agent/ui/server.js#L755-L767)
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)
- [server.js:564-635](file://.agent/ui/server.js#L564-L635)

## Conclusion
The control panel centralizes configuration management with strong validation, atomic persistence, and safe synchronization of derived outputs. It enforces session-based approvals for sensitive actions and keeps secrets isolated. By following the documented patterns, teams can extend configuration safely, maintain consistency across files, and operate securely on local machines.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Practical Examples

#### Adding a New Configuration Option
- Define defaults and allowed values in the server.
- Add validation in the corresponding clean function.
- Include the option in state building and derived output generation.
- Wire the new field into the UI tab and API dispatch.

**Section sources**
- [server.js:21-25](file://.agent/ui/server.js#L21-L25)
- [server.js:417-425](file://.agent/ui/server.js#L417-L425)
- [server.js:637-658](file://.agent/ui/server.js#L637-L658)
- [server.js:803-808](file://.agent/ui/server.js#L803-L808)

#### Implementing Validation Rules
- Use strict regexes for names and commands.
- Enforce length limits and single-line constraints where appropriate.
- Validate enums against known sets.
- Return structured errors with HTTP status codes.

**Section sources**
- [server.js:102-111](file://.agent/ui/server.js#L102-L111)
- [server.js:392-415](file://.agent/ui/server.js#L392-L415)
- [server.js:676-681](file://.agent/ui/server.js#L676-L681)

#### Creating Custom Configuration Editors
- Extend the UI tabs to render new forms.
- Add API handlers in the dispatcher.
- Persist changes atomically and trigger synchronization.
- Provide feedback via toast messages and state updates.

**Section sources**
- [index.html:33-41](file://.agent/ui/index.html#L33-L41)
- [index.html:83-106](file://.agent/ui/index.html#L83-L106)
- [server.js:793-801](file://.agent/ui/server.js#L793-L801)
- [server.js:803-887](file://.agent/ui/server.js#L803-L887)

### Backup and Restore Strategy
- Back up `.agent/state/agent.json`, `.agent/state/hooks.json`, and `.claude/settings.json`.
- For memory, back up `decisions.jsonl` and the per-user key file separately due to restricted permissions.
- Restore by copying backups back and running the sync mode to regenerate derived outputs.

**Section sources**
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- [server.js:979-993](file://.agent/ui/server.js#L979-L993)

### Configuration Versioning and Migration
- Keep managed blocks within `CLAUDE.md` delimited by markers so older versions can be removed automatically.
- When changing schemas, update defaults and validation functions, then run the sync mode to normalize existing files.
- Preserve user data by reading existing JSON and merging with defaults rather than overwriting.

**Section sources**
- [server.js:458-510](file://.agent/ui/server.js#L458-L510)
- [server.js:204-221](file://.agent/ui/server.js#L204-L221)

### Security Considerations
- Sensitive values:
  - Memory key is generated and written with restrictive permissions.
  - Decisions are signed and appended; never rewritten.
- Access controls:
  - Host whitelist restricts binding to localhost.
  - Required header prevents cross-site writes.
  - Session cookie required for approval endpoints.
- Installer:
  - Merges permissions carefully, avoiding shared rules that should remain project-local.

**Section sources**
- [server.js:292-305](file://.agent/ui/server.js#L292-L305)
- [server.js:755-767](file://.agent/ui/server.js#L755-L767)
- [server.js:894-922](file://.agent/ui/server.js#L894-L922)
- [install-agent.js:134-165](file://.agent/tools/install-agent.js#L134-L165)