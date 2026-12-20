# Modes System

<cite>
**Referenced Files in This Document**
- [CLAUDE.md](file://CLAUDE.md)
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
- [.agent/modes/plan-mode.md](file://.agent/modes/plan-mode.md)
- [.agent/modes/code-mode.md](file://.agent/modes/code-mode.md)
- [.agent/modes/execute-mode.md](file://.agent/modes/execute-mode.md)
- [.claude/settings.json](file://.claude/settings.json)
- [.agent/ui/server.js](file://.agent/ui/server.js)
- [.agent/ui/index.html](file://.agent/ui/index.html)
- [.agent/ui/test/control-panel.test.js](file://.agent/ui/test/control-panel.test.js)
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
The Modes System defines operational constraint configurations that control how the agent behaves during a session. Modes are human-readable Markdown documents under `.agent/modes/` that specify activation triggers, allowed and forbidden actions, scope rules, procedures, and related skills. The active mode is surfaced to the agent at session start and whenever it changes, and it is stored in `.agent/state/agent.json`. Modes are not enforced by Claude Code itself; they are instructions the agent follows. Hard enforcement can be added via hooks when needed.

## Project Structure
Modes live as Markdown files in `.agent/modes/`. The control panel lists them, reads their content, and exposes endpoints for reading individual modes. Mode activation is performed through the UI or by the agent based on user intent. CLAUDE.md includes a managed block listing available modes and instructs the agent to read the active mode from `.agent/state/agent.json`.

```mermaid
graph TB
subgraph "Agent Workspace"
A["CLAUDE.md<br/>Managed modes block"]
M1[".agent/modes/plan-mode.md"]
M2[".agent/modes/code-mode.md"]
M3[".agent/modes/execute-mode.md"]
S[".agent/state/agent.json<br/>active mode field"]
end
subgraph "Control Panel"
U[".agent/ui/index.html"]
SV[".agent/ui/server.js"]
end
C[".claude/settings.json<br/>hooks and permissions"]
U --> SV
SV --> M1
SV --> M2
SV --> M3
SV --> S
SV --> C
A --> S
```

**Diagram sources**
- [.agent/ui/server.js:184-193](file://.agent/ui/server.js#L184-L193)
- [.agent/ui/server.js:204-221](file://.agent/ui/server.js#L204-L221)
- [.agent/ui/server.js:806-828](file://.agent/ui/server.js#L806-L828)
- [CLAUDE.md:9-17](file://CLAUDE.md#L9-L17)

**Section sources**
- [CLAUDE.md:9-17](file://CLAUDE.md#L9-L17)
- [.agent/ui/server.js:184-193](file://.agent/ui/server.js#L184-L193)
- [.agent/ui/server.js:204-221](file://.agent/ui/server.js#L204-L221)

## Core Components
- Plan mode: Read-only analysis and design. Allowed tools include read operations, graph queries, and read-only shell commands. Forbidden actions include editing project files and state-changing shell commands.
- Code mode: Targeted code changes limited to an explicit target list derived from user input or graph lookup. Requires impact checks and verification before stopping at commit.
- Execute mode: Step-by-step execution of an approved plan with per-step verification. Inherits code mode’s file scope rule and adds strict sequencing and reporting requirements.

Key behaviors:
- Activation is triggered by natural language cues (e.g., “plan mode”, “code mode”, “execute”).
- Scope rules constrain edits to explicitly named or graph-derived targets.
- Verification steps run compatibility checks and project checks as defined in each mode.
- Hooks enforce compatibility constraints on commits and refresh graphs after edits.

**Section sources**
- [.agent/modes/plan-mode.md:1-25](file://.agent/modes/plan-mode.md#L1-L25)
- [.agent/modes/code-mode.md:1-31](file://.agent/modes/code-mode.md#L1-L31)
- [.agent/modes/execute-mode.md:1-41](file://.agent/modes/execute-mode.md#L1-L41)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)

## Architecture Overview
The Modes System integrates three layers:
- Instruction layer: Markdown mode files define behavior.
- State layer: `.agent/state/agent.json` stores the active mode and model selection.
- Enforcement layer: `.claude/settings.json` registers hooks and permissions; the control panel provides UI and API for activation and management.

```mermaid
sequenceDiagram
participant User as "User"
participant UI as ".agent/ui/index.html"
participant Server as ".agent/ui/server.js"
participant Agent as "Claude Code Agent"
participant Settings as ".claude/settings.json"
participant State as ".agent/state/agent.json"
User->>UI : Select or request mode change
UI->>Server : POST /api/agent { name, mode, model }
Server->>State : Write active mode
Server->>Settings : Sync hooks/model if needed
Server-->>UI : Updated state
UI-->>Agent : Active mode provided at session start
Agent->>Agent : Follow mode rules and constraints
Note over Agent,Settings : PreToolUse hook enforces compatibility checks on commits
```

**Diagram sources**
- [.agent/ui/index.html:661-680](file://.agent/ui/index.html#L661-L680)
- [.agent/ui/server.js:806-828](file://.agent/ui/server.js#L806-L828)
- [.agent/ui/server.js:444-456](file://.agent/ui/server.js#L444-L456)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)

## Detailed Component Analysis

### Plan Mode
Plan mode is the default and read-only mode. It allows:
- Reading files, grep, glob.
- Querying the dependency graph.
- Running read-only shell commands.
- Writing to scratchpad outside the project.

It forbids:
- Editing or creating project files.
- State-changing shell commands.
- Running build or tests that write output into the project.

Procedure emphasizes goal restatement, graph-based location, impact assessment, constraint naming, and producing a structured plan with target files, impacted dependents, applicable constraints, open questions, and verification commands.

```mermaid
flowchart TD
Start(["Start Plan Mode"]) --> Restate["Restate Goal"]
Restate --> Locate["Locate Code via Graph"]
Locate --> Impact["Assess Impact (--in)"]
Impact --> Constraints["Name Compatibility Rules"]
Constraints --> Plan["Write Plan Format"]
Plan --> Output["Output Plan in Chat"]
Output --> End(["End"])
```

**Diagram sources**
- [.agent/modes/plan-mode.md:27-68](file://.agent/modes/plan-mode.md#L27-L68)

**Section sources**
- [.agent/modes/plan-mode.md:1-68](file://.agent/modes/plan-mode.md#L1-L68)

### Code Mode
Code mode enables targeted code changes constrained to a known target list. Before editing any file not on the list, the agent must stop and ask for approval. The procedure requires confirming the target list, reading only necessary parts, making minimal changes, respecting compatibility constraints while editing, checking impacts for exported symbols, verifying with the pre-commit check, and stopping at commit unless asked.

```mermaid
flowchart TD
Start(["Start Code Mode"]) --> Confirm["Confirm Target List"]
Confirm --> ReadTargets["Read Each Target"]
ReadTargets --> EditMinimal["Make Minimal Change"]
EditMinimal --> RespectConstraints["Apply Compatibility Checker"]
RespectConstraints --> CheckImpact["Check Dependents (--in)"]
CheckImpact --> Verify["Run pre-commit-check.js"]
Verify --> StopCommit{"User Asked to Commit?"}
StopCommit --> |No| End(["Stop"])
StopCommit --> |Yes| HookRuns["PreToolUse Hook Runs Check"]
HookRuns --> End
```

**Diagram sources**
- [.agent/modes/code-mode.md:1-31](file://.agent/modes/code-mode.md#L1-L31)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)

**Section sources**
- [.agent/modes/code-mode.md:1-31](file://.agent/modes/code-mode.md#L1-L31)

### Execute Mode
Execute mode carries out an approved plan step by step with verification. It inherits code mode’s file scope rule and adds:
- Sequential step execution.
- Per-step verification using checks listed in the plan.
- Reporting after each step.
- Stopping on failure and reporting required changes outside the plan.

```mermaid
flowchart TD
Start(["Start Execute Mode"]) --> ConfirmPlan["Confirm Plan Steps and Targets"]
ConfirmPlan --> LoopStep{"Next Step?"}
LoopStep --> |Yes| ReadTarget["Read Target File"]
ReadTarget --> ApplyChange["Apply Smallest Change"]
ApplyChange --> RunChecks["Run Plan Checks"]
RunChecks --> Success{"Checks Pass?"}
Success --> |Yes| Report["Report Step Results"]
Report --> LoopStep
Success --> |No| FixOrStop{"Fix Within Step?"}
FixOrStop --> |Yes| ApplyChange
FixOrStop --> |No| Stop["Stop and Report"]
LoopStep --> |No| Finish["Finish Report"]
```

**Diagram sources**
- [.agent/modes/execute-mode.md:1-41](file://.agent/modes/execute-mode.md#L1-L41)

**Section sources**
- [.agent/modes/execute-mode.md:1-41](file://.agent/modes/execute-mode.md#L1-L41)

### Mode Configuration Syntax and Constraint Definitions
Mode files follow a consistent structure:
- Title: `# Mode: <name>`
- Activation: Triggers such as user phrases or conditions.
- Allowed: Tools and actions permitted in this mode.
- Forbidden: Actions disallowed in this mode.
- Scope rule: Explicit constraints on which files may be edited.
- Procedure: Ordered steps the agent must follow.
- Output: Expected deliverables and where to place them.
- Related: Cross-references to other modes or skills.

Constraint definitions are embedded within Allowed/Forbidden sections and referenced via skills like compatibility-checker. The plan format includes a dedicated section for constraints that apply, mapping rule IDs to how changes respect them.

**Section sources**
- [.agent/modes/plan-mode.md:1-68](file://.agent/modes/plan-mode.md#L1-L68)
- [.agent/modes/code-mode.md:1-31](file://.agent/modes/code-mode.md#L1-L31)
- [.agent/modes/execute-mode.md:1-41](file://.agent/modes/execute-mode.md#L1-L41)

### Activation Mechanisms
Activation occurs through:
- Natural language cues in chat (“plan mode”, “code mode”, “execute”).
- Control panel UI actions that call `/api/agent` to set the active mode.
- CLAUDE.md instructs the agent to read the active mode from `.agent/state/agent.json` at session start and on changes.

The control panel validates the mode name against existing mode files and rejects invalid selections.

**Section sources**
- [AGENT_GUIDE.md:77-93](file://AGENT_GUIDE.md#L77-L93)
- [.agent/ui/index.html:661-680](file://.agent/ui/index.html#L661-L680)
- [.agent/ui/server.js:417-425](file://.agent/ui/server.js#L417-L425)
- [CLAUDE.md:9-17](file://CLAUDE.md#L9-L17)

### Practical Examples for Custom Modes
To create a custom mode:
- Add a new Markdown file under `.agent/modes/<name>.md`.
- Use the standard sections: title, activation, allowed, forbidden, scope rule, procedure, output, related.
- Reference relevant skills and tools in the procedure and constraints.
- Ensure the mode name matches the validation regex used by the control panel.

Creating or editing modes should go through requests processed by the agent rather than direct writes from the UI. Tests assert that mode files remain untouched until a request is processed and that PUT/POST to modes endpoints are rejected.

**Section sources**
- [.agent/ui/test/control-panel.test.js:229-244](file://.agent/ui/test/control-panel.test.js#L229-L244)
- [.agent/ui/server.js:198-200](file://.agent/ui/server.js#L198-L200)

### Mode Switching, Context Preservation, and State Management
- Switching: Users switch modes by speaking or via the control panel. The agent states the active mode when starting a code-changing task.
- Context preservation: The active mode is persisted in `.agent/state/agent.json`. CLAUDE.md directs the agent to read this field at session start and on changes.
- State management: The control panel writes the agent state and syncs settings and CLAUDE.md managed blocks. Only the panel decides plans and approvals; the agent cannot approve its own plan.

```mermaid
sequenceDiagram
participant User as "User"
participant UI as "Control Panel"
participant Server as "server.js"
participant State as "agent.json"
participant CLAUDE as "CLAUDE.md"
User->>UI : Request mode change
UI->>Server : POST /api/agent { mode }
Server->>State : Save active mode
Server->>CLAUDE : Sync managed modes block
Server-->>UI : Updated state
CLAUDE-->>Agent : Provide active mode at session start
```

**Diagram sources**
- [.agent/ui/server.js:806-828](file://.agent/ui/server.js#L806-L828)
- [.agent/ui/server.js:444-456](file://.agent/ui/server.js#L444-L456)
- [CLAUDE.md:9-17](file://CLAUDE.md#L9-L17)

**Section sources**
- [AGENT_GUIDE.md:77-93](file://AGENT_GUIDE.md#L77-L93)
- [.agent/ui/server.js:204-221](file://.agent/ui/server.js#L204-L221)
- [.agent/ui/server.js:444-456](file://.agent/ui/server.js#L444-L456)

### Mode Inheritance, Composition, and Conflict Resolution
- Inheritance: Execute mode inherits code mode’s file scope rule and builds upon it with sequential verification.
- Composition: Modes compose with skills (e.g., compatibility-checker, graphify-lookup) referenced in their procedures and constraints.
- Conflict resolution: If a task requires a forbidden action, the agent stops, names the action, explains why, and asks the user to switch modes. For hard enforcement, add a PreToolUse hook that blocks edits outside an allowlist.

**Section sources**
- [.agent/modes/execute-mode.md:1-41](file://.agent/modes/execute-mode.md#L1-L41)
- [.agent/modes/plan-mode.md:1-25](file://.agent/modes/plan-mode.md#L1-L25)
- [AGENT_GUIDE.md:90-93](file://AGENT_GUIDE.md#L90-L93)

### Guidelines for Designing Effective Modes
- Keep scope rules explicit and tight; enumerate allowed and forbidden actions clearly.
- Define activation triggers precisely to avoid ambiguity.
- Include a procedure with ordered steps and verification commands.
- Reference compatible skills and tools in the procedure.
- Provide a plan format or output specification to ensure consistent results.
- Cross-reference related modes and skills for composition.
- Test mode behavior by asserting that mode files are not modified through the UI and that activation flows work end-to-end.

[No sources needed since this section provides general guidance]

## Dependency Analysis
Modes depend on:
- Skills: graphify-lookup and compatibility-checker are referenced by plan and code modes.
- Hooks: PreToolUse runs compatibility checks on commits; PostToolUse refreshes the graph after edits.
- Permissions: `.claude/settings.json` grants or denies specific Bash patterns and tool access.

```mermaid
graph TB
PM[".agent/modes/plan-mode.md"]
CM[".agent/modes/code-mode.md"]
EM[".agent/modes/execute-mode.md"]
SK1["Skill: graphify-lookup"]
SK2["Skill: compatibility-checker"]
H1["Hook: PreToolUse (Bash|PowerShell)"]
H2["Hook: PostToolUse (Edit|Write|MultiEdit)"]
P[".claude/settings.json"]
PM --> SK1
PM --> SK2
CM --> SK2
EM --> CM
EM --> SK1
H1 --> P
H2 --> P
```

**Diagram sources**
- [.agent/modes/plan-mode.md:1-68](file://.agent/modes/plan-mode.md#L1-L68)
- [.agent/modes/code-mode.md:1-31](file://.agent/modes/code-mode.md#L1-L31)
- [.agent/modes/execute-mode.md:1-41](file://.agent/modes/execute-mode.md#L1-L41)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)

**Section sources**
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)

## Performance Considerations
- Graph freshness affects mode workflows that rely on dependency queries. Rebuild the graph when code changes significantly.
- Hooks have timeouts; ensure commands complete within limits to avoid blocking mode procedures.
- Keep mode procedures minimal and focused to reduce context size and improve reliability.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Mode file not updated: Mode changes go through requests; direct UI writes are rejected. Submit a mode request and let the agent process it.
- Invalid mode selection: The control panel validates mode names; ensure the file exists and matches the naming rules.
- Commit blocked: PreToolUse hook enforces compatibility checks; fix reported errors before committing.
- Graph stale: Rebuild the graph via the control panel to keep dependency queries accurate.

**Section sources**
- [.agent/ui/test/control-panel.test.js:229-244](file://.agent/ui/test/control-panel.test.js#L229-L244)
- [.agent/ui/server.js:417-425](file://.agent/ui/server.js#L417-L425)
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)

## Conclusion
The Modes System provides clear, instruction-driven operational boundaries for the agent. Plan mode ensures safe, read-only exploration; code mode constrains edits to verified targets; execute mode sequences approved steps with verification. Activation is straightforward via natural language or the control panel, with state persisted in agent.json. While modes are instructions rather than hard enforcement, hooks and permissions provide additional safeguards. Design effective modes with explicit activation, scope, procedures, and constraints, and test behavior through the control panel’s request flow.