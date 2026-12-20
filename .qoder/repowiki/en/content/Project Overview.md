# Project Overview

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [CLAUDE.md](file://CLAUDE.md)
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
- [companion/README.md](file://companion/README.md)
- [.agent/ui/server.js](file://.agent/ui/server.js)
- [.agent/ui/index.html](file://.agent/ui/index.html)
- [.agent/memory/README.md](file://.agent/memory/README.md)
- [install-agent.bat](file://install-agent.bat)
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
MySubAgent is a local-first AI agent system built on top of Claude Code. It gives you a control panel to create requests, plan work with human approval, build changes on isolated git branches, gate merges behind reviews, route tasks to the right model by difficulty, and learn from failures through lessons and approved rules. Nothing is merged or pushed without your decision. The desktop companion shows the agent’s real-time activity as a small 3D character on the taskbar.

Key features:
- Local control panel for managing requests, modes, skills, hooks, and settings
- Plan approval workflow: request → plan → your approval → branch build → review → finish
- Isolated git branches per request (agent/<id>)
- Review gate that blocks unsafe changes
- Model routing by difficulty with escalation after failure
- Learning memory: lessons become proposals; only approved rules are applied

This overview explains both the concepts for beginners and the technical details for experienced developers.

**Section sources**
- [README.md:1-75](file://README.md#L1-L75)
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)

## Project Structure
The project organizes behavior into plain files under .agent, plus a desktop companion app and a few scripts.

```mermaid
graph TB
subgraph "Agent Workspace"
A["CLAUDE.md<br/>Session instructions"]
B[".agent/modes/*.md<br/>Operating limits"]
C[".agent/skills/*.md<br/>Task procedures"]
D[".agent/hooks/*.js<br/>Tool event hooks"]
E[".agent/tools/*.js<br/>Helper scripts"]
F[".agent/state/*<br/>Agent state, requests, hooks"]
G[".agent/memory/*<br/>Lessons, proposals, decisions"]
H["graphify-out/graph.json<br/>Code graph"]
end
subgraph "Control Panel"
U["server.js<br/>Local HTTP server"]
V["index.html<br/>UI tabs"]
end
subgraph "Desktop Companion"
W["Electron app<br/>src/main + src/renderer"]
end
X["Claude Code<br/>CLI / Desktop / VS Code"]
X --> A
X --> B
X --> C
X --> D
X --> E
X --> H
X --> F
X --> G
U --> V
U --> F
U --> E
U --> G
W --> F
W --> G
```

**Diagram sources**
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)
- [.agent/ui/server.js:1-200](file://.agent/ui/server.js#L1-L200)
- [.agent/ui/index.html:1-121](file://.agent/ui/index.html#L1-L121)
- [.agent/memory/README.md:1-8](file://.agent/memory/README.md#L1-L8)

**Section sources**
- [README.md:46-56](file://README.md#L46-L56)
- [AGENT_GUIDE.md:1-39](file://AGENT_GUIDE.md#L1-L39)

## Core Components
- Control panel: a local web UI at http://127.0.0.1:4317 for managing modes, skills, hooks, settings, checks, and requests. It writes the same files you would edit manually and regenerates managed sections in CLAUDE.md.
- Desktop companion: an Electron app that reads agent events and request status to show a live 3D character on the taskbar.
- Agent core: Claude Code session governed by CLAUDE.md, modes, skills, hooks, tools, and memory.

What each part does:
- Control panel exposes endpoints for state, telemetry, and request decisions. It enforces a security header and binds to localhost.
- Desktop companion reads .agent/state/events.jsonl and .agent/state/requests.json to reflect real activity.
- Agent core uses hooks to refresh the code graph, check compatibility before commits, and feed inbox requests into sessions.

Practical examples:
- Start the panel: node .agent/ui/server.js, then open http://127.0.0.1:4317
- Create a new request in the Requests tab; the agent will write a plan and wait for your approval
- Configure default mode and model in Settings; the panel updates .agent/state/agent.json and .claude/settings.json

**Section sources**
- [AGENT_GUIDE.md:241-295](file://AGENT_GUIDE.md#L241-L295)
- [.agent/ui/server.js:1-200](file://.agent/ui/server.js#L1-L200)
- [.agent/ui/index.html:33-42](file://.agent/ui/index.html#L33-L42)
- [companion/README.md:39-59](file://companion/README.md#L39-L59)

## Architecture Overview
High-level flow: you submit a request via the control panel; the agent plans it; you approve; the worker builds on an isolated branch; a review gate decides OK or BLOCKER; only after OK can you finish and commit.

```mermaid
sequenceDiagram
participant User as "You"
participant Panel as "Control Panel"
participant Agent as "Claude Code Session"
participant Worker as "Worker Scripts"
participant Git as "Git Branches"
participant Review as "Review Gate"
participant Memory as "Memory (lessons/proposals)"
User->>Panel : "Create request"
Panel->>Agent : "Inbox hook adds pending request"
Agent->>Agent : "Plan (plan-mode)"
Agent-->>Panel : "Plan saved, awaiting_approval"
User->>Panel : "Approve plan"
Panel-->>Agent : "Decision recorded"
Agent->>Worker : "run-once on branch agent/<id>"
Worker->>Git : "Build on isolated branch"
Worker->>Review : "review"
Review-->>Worker : "OK or BLOCKER"
alt OK
Worker->>Git : "finish (commit on branch)"
Worker->>Memory : "Record token use, lessons if any"
else BLOCKER
Worker->>Memory : "Distill lesson(s)"
end
```

**Diagram sources**
- [AGENT_GUIDE.md:296-326](file://AGENT_GUIDE.md#L296-L326)
- [.agent/ui/test/workflow.test.js:85-117](file://.agent/ui/test/workflow.test.js#L85-L117)

## Detailed Component Analysis

### Control Panel
The control panel is a Node HTTP server serving static HTML and JSON APIs. It manages:
- Modes, skills, hooks, and settings
- Requests lifecycle: list, plan, approve/reject, done, reject
- Telemetry and state snapshots
- Compatibility checker runs

Security:
- Binds to 127.0.0.1
- Requires X-Agent-UI header for non-GET endpoints
- Writes atomically using temp files and rename

Tabs include Overview, Modes, Skills, Hooks, Requests, Memory, Settings, Check.

```mermaid
classDiagram
class Server {
+start()
+handle(req, res)
+buildState()
+decideRequest(id, decision)
}
class State {
+agent
+hooks
+requests
+skills
+modes
}
class Telemetry {
+build(root)
+tailJsonl(path)
}
class Memory {
+loadDecisions()
+loadProposals()
+saveDecision(line)
}
Server --> State : "reads/writes"
Server --> Telemetry : "uses"
Server --> Memory : "uses"
```

**Diagram sources**
- [.agent/ui/server.js:1-200](file://.agent/ui/server.js#L1-L200)
- [.agent/ui/server.js:924-957](file://.agent/ui/server.js#L924-L957)

**Section sources**
- [.agent/ui/server.js:1-200](file://.agent/ui/server.js#L1-L200)
- [.agent/ui/server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [.agent/ui/index.html:33-42](file://.agent/ui/index.html#L33-L42)

### Desktop Companion
A separate Electron app that visualizes agent activity:
- Reads .agent/state/events.jsonl written by companion-events hooks
- Reads .agent/state/requests.json for request status
- Shows thinking, working, typing, waiting, needs input, success, or failure states
- No network calls; no commands executed for the agent

```mermaid
flowchart TD
Start(["Companion start"]) --> ReadEvents["Read events.jsonl"]
ReadEvents --> ReadRequests["Read requests.json"]
ReadRequests --> MapState["Map to one companion state"]
MapState --> Render["Render character animation"]
Render --> Idle{"Idle?"}
Idle --> |Yes| Sleep["Sleep after idle time"]
Idle --> |No| Continue["Continue polling"]
Continue --> ReadEvents
```

**Diagram sources**
- [companion/README.md:39-59](file://companion/README.md#L39-L59)
- [companion/README.md:71-95](file://companion/README.md#L71-L95)

**Section sources**
- [companion/README.md:1-114](file://companion/README.md#L1-L114)

### Agent Core: Modes, Skills, Hooks, Tools
- Modes: plan (read-only) and code (scoped edits). Default is plan.
- Skills: step-by-step procedures for tasks like graphify lookup, compatibility checking, test-driven development, UI design, etc.
- Hooks: run automatically on tool events. Examples:
  - PostToolUse Edit|Write|MultiEdit: refresh graph
  - PreToolUse Bash|PowerShell: pre-commit compatibility check
  - SessionStart/UserPromptSubmit: inbox requests
  - Companion events: log activity for the desktop companion
- Tools: helper scripts for graph dependencies, routing, memory distillation, install, and request orchestration.

```mermaid
flowchart TD
SessionStart["SessionStart"] --> Inbox["Load pending requests"]
ToolCall["Tool call"] --> HookCheck{"PreToolUse?"}
HookCheck --> |Bash| CommitCheck["Compatibility check"]
HookCheck --> |Edit/Write/MultiEdit| GraphRefresh["PostToolUse: refresh graph"]
CommitCheck --> |Pass| RunTool["Run tool"]
CommitCheck --> |Fail| Block["Block commit"]
GraphRefresh --> Done["Done"]
RunTool --> Done
```

**Diagram sources**
- [CLAUDE.md:31-45](file://CLAUDE.md#L31-L45)
- [AGENT_GUIDE.md:104-148](file://AGENT_GUIDE.md#L104-L148)

**Section sources**
- [CLAUDE.md:9-45](file://CLAUDE.md#L9-L45)
- [AGENT_GUIDE.md:68-148](file://AGENT_GUIDE.md#L68-L148)

### Request Workflow: Plans, Approval, Branches, Review
- Request states: pending → awaiting_approval → approved → running/built → reviewed → done
- Approval only happens in the control panel; the agent cannot approve its own plan
- Work happens on branch agent/<id>; worker refuses to commit elsewhere
- Review verdict must be OK to finish; BLOCKER triggers lesson extraction

```mermaid
stateDiagram-v2
[*] --> Pending
Pending --> AwaitingApproval : "agent writes plan"
AwaitingApproval --> Approved : "panel approves"
AwaitingApproval --> Rejected : "panel rejects"
Approved --> Running : "worker run-once"
Running --> Built : "branch build"
Built --> Reviewed : "worker review"
Reviewed --> Done : "verdict OK"
Reviewed --> Lesson : "verdict BLOCKER"
Lesson --> AwaitingApproval : "revise plan"
```

**Diagram sources**
- [AGENT_GUIDE.md:296-326](file://AGENT_GUIDE.md#L296-L326)
- [.agent/ui/test/workflow.test.js:85-117](file://.agent/ui/test/workflow.test.js#L85-L117)

**Section sources**
- [AGENT_GUIDE.md:296-326](file://AGENT_GUIDE.md#L296-L326)

### Model Routing
- Route by difficulty: Haiku for small mechanical edits, Sonnet for ordinary features, Opus for architecture/security/planning/review
- Escalate one step after a failed attempt; never skip straight to Opus for simple work
- Worker records the routed model on the request

```mermaid
flowchart TD
Task["Task description"] --> Route["route.js selects model"]
Route --> Build["Build with selected model"]
Build --> Success{"Success?"}
Success --> |Yes| Record["Record model on request"]
Success --> |No| Escalate["Escalate one step"]
Escalate --> Build
```

**Diagram sources**
- [CLAUDE.md:55-60](file://CLAUDE.md#L55-L60)
- [.agent/ui/test/routing.test.js:120-143](file://.agent/ui/test/routing.test.js#L120-L143)

**Section sources**
- [CLAUDE.md:55-60](file://CLAUDE.md#L55-L60)

### Learning Memory: Lessons, Proposals, Rules
- Lessons: what blocking reviews or failed checks taught; not sent to the agent as rules
- Proposals: when a lesson repeats, a rule proposal appears in the Memory tab for your decision
- Decisions: approved rules, signed outside the project; enforced scope and limits

Safeguards:
- Rules cannot change permissions, plan approval, or review
- Decisions are signed with a key outside the project
- Approving requires the panel’s secure link

```mermaid
flowchart TD
Failure["BLOCKER or failed check"] --> Distill["memory-distiller extracts lessons"]
Distill --> Repeat{"Lesson repeated?"}
Repeat --> |Yes| Proposal["Proposal in Memory tab"]
Repeat --> |No| Track["Track file difficulty"]
Proposal --> Decision{"User approves?"}
Decision --> |Yes| Rule["Approved rule (signed)"]
Decision --> |No| Discard["Discard proposal"]
Rule --> Apply["Apply within scope during session/build"]
```

**Diagram sources**
- [AGENT_GUIDE.md:353-379](file://AGENT_GUIDE.md#L353-L379)
- [.agent/memory/README.md:1-8](file://.agent/memory/README.md#L1-L8)

**Section sources**
- [AGENT_GUIDE.md:353-379](file://AGENT_GUIDE.md#L353-L379)
- [.agent/memory/README.md:1-8](file://.agent/memory/README.md#L1-L8)

## Dependency Analysis
- Control panel depends on:
  - Filesystem access to .agent/state, .agent/skills, .agent/modes, .agent/hooks/custom, .claude/settings.json, CLAUDE.md
  - Telemetry builder for state snapshots
  - Memory module for decisions and proposals
- Desktop companion depends on:
  - .agent/state/events.jsonl and .agent/state/requests.json
- Agent core depends on:
  - CLAUDE.md for rules, modes, skills, hooks
  - Hooks for graph refresh, compatibility checks, inbox, companion events
  - Tools for routing, memory distillation, install, and request orchestration

```mermaid
graph LR
Panel["Control Panel"] --> StateFiles[".agent/state/*"]
Panel --> Skills[".agent/skills/*"]
Panel --> Modes[".agent/modes/*"]
Panel --> Hooks[".agent/hooks/*"]
Panel --> Settings[".claude/settings.json"]
Panel --> ClaudeMd["CLAUDE.md"]
Companion["Desktop Companion"] --> Events[".agent/state/events.jsonl"]
Companion --> Requests[".agent/state/requests.json"]
Agent["Agent Core"] --> ClaudeMd
Agent --> Hooks
Agent --> Tools[".agent/tools/*"]
Agent --> Memory[".agent/memory/*"]
```

**Diagram sources**
- [.agent/ui/server.js:1-200](file://.agent/ui/server.js#L1-L200)
- [companion/README.md:39-59](file://companion/README.md#L39-L59)
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)

**Section sources**
- [.agent/ui/server.js:1-200](file://.agent/ui/server.js#L1-L200)
- [companion/README.md:39-59](file://companion/README.md#L39-L59)
- [CLAUDE.md:1-67](file://CLAUDE.md#L1-L67)

## Performance Considerations
- Prompt cache: keep fixed context stable by avoiding edits to CLAUDE.md, skills, and prompts during coding tasks; batch such changes between tasks
- Model routing: choose the cheapest model that fits the task; escalate only after failure
- Graph-based lookups: use graphify to read only relevant files instead of scanning the repo
- Hook cost: PreToolUse hooks add overhead per tool call; keep them fast and necessary

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and fixes:
- Hook never fires: settings created after session start; open /hooks once or restart Claude Code
- Invalid settings JSON: validate with node -e "JSON.parse(require('fs').readFileSync('.claude/settings.json','utf8')); console.log('ok')"
- Graph not found: run graphify update .
- Commit blocked: fix compatibility errors reported by the pre-commit hook
- Companion not showing activity: ensure events.jsonl exists and is readable; verify hooks are registered

**Section sources**
- [AGENT_GUIDE.md:220-239](file://AGENT_GUIDE.md#L220-L239)
- [companion/README.md:105-114](file://companion/README.md#L105-L114)

## Conclusion
MySubAgent combines a local control panel, a desktop companion, and a disciplined agent core to deliver safe, transparent, and efficient AI-assisted development. With plan approvals, isolated branches, review gates, model routing, and learning memory, it keeps you in control while reducing repetitive mistakes and costs.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Installation Prerequisites
- Windows
- Node.js 20 or newer
- Claude Code installed and logged in
- Git
- Optional: graphify for code graph

Quick start:
- Start the control panel: node .agent/ui/server.js
- Open http://127.0.0.1:4317
- Start the desktop companion: companion/start-companion.bat
- In Claude Code, open the project folder and type a request in the Requests tab

To install the agent into another project: run install-agent.bat and paste the target path.

**Section sources**
- [README.md:17-36](file://README.md#L17-L36)
- [install-agent.bat:1-14](file://install-agent.bat#L1-L14)

### Practical Examples
- Create a new request: open the Requests tab, describe what you want, and submit. The agent writes a plan and waits for your approval.
- Approve a plan: click Approve in the Requests tab; the worker may start building on an isolated branch.
- Configure the system: switch modes, add or edit skills and hooks, set default model, and run the compatibility checker from the panel.

**Section sources**
- [AGENT_GUIDE.md:241-295](file://AGENT_GUIDE.md#L241-L295)
- [.agent/ui/index.html:697-704](file://.agent/ui/index.html#L697-L704)