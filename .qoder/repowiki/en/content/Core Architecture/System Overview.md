# System Overview

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
- [.agent/ui/server.js](file://.agent/ui/server.js)
- [.agent/hooks/companion-events.js](file://.agent/hooks/companion-events.js)
- [companion/README.md](file://companion/README.md)
- [companion/package.json](file://companion/package.json)
- [companion/src/main/main.js](file://companion/src/main/main.js)
- [companion/src/main/agent-events.js](file://companion/src/main/agent-events.js)
- [companion/src/main/state-controller.js](file://companion/src/main/state-controller.js)
- [companion/src/shared/events.js](file://companion/src/shared/events.js)
- [companion/src/renderer/app.js](file://companion/src/renderer/app.js)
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
MySubAgent is a local-first agent system built on top of Claude Code. It provides:
- A local control panel for creating requests, reviewing plans, managing modes, skills, hooks, and memory rules.
- An agent workflow that waits for human approval before building work on an isolated Git branch.
- A desktop companion application that visualizes the agent’s real-time activity as a 3D character near the taskbar.

The system separates user-facing control, agent orchestration, and visualization into distinct components. Communication between them uses local files rather than network services, keeping the agent’s runtime safe and predictable.

**Section sources**
- [README.md:1-75](file://README.md#L1-L75)
- [AGENT_GUIDE.md:353-386](file://AGENT_GUIDE.md#L353-L386)

## Project Structure
The repository organizes responsibilities by feature and layer:
- `.agent/ui/` hosts the Node.js control panel server, its HTML/CSS, and tests.
- `.agent/hooks/` contains Claude Code hooks that observe sessions and write events.
- `companion/` is a separate Electron application with Three.js rendering, IPC, settings, movement, and state logic.
- Shared event contracts live under `companion/src/shared/`.
- Agent tools, modes, skills, memory, and prompts are under `.agent/`.

```mermaid
graph TB
User["User"]
Panel["Control Panel<br/>Node.js HTTP server<br/>.agent/ui/server.js"]
Hooks["Claude Code Hooks<br/>.agent/hooks/companion-events.js"]
StateFiles[".agent/state/<br/>events.jsonl<br/>requests.json"]
CompanionMain["Electron Main<br/>companion/src/main/main.js"]
EventSource["Event Reader<br/>companion/src/main/agent-events.js"]
StateController["State Controller<br/>companion/src/main/state-controller.js"]
Renderer["Renderer Page<br/>companion/src/renderer/app.js"]
Model["Three.js Scene<br/>renderer scene + animator"]
User --> Panel
Panel --> StateFiles
Hooks --> StateFiles
StateFiles --> EventSource
EventSource --> StateController
StateController --> CompanionMain
CompanionMain --> Renderer
Renderer --> Model
```

**Diagram sources**
- [.agent/ui/server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [.agent/hooks/companion-events.js:1-47](file://.agent/hooks/companion-events.js#L1-L47)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

**Section sources**
- [README.md:46-56](file://README.md#L46-L56)
- [companion/README.md:81-95](file://companion/README.md#L81-L95)

## Core Components
- Control panel server: Serves the UI, manages requests, hooks, modes, skills, memory decisions, and project graph status. It binds to localhost only and requires a custom header for writes.
- Claude Code hooks: Append lightweight JSONL events during session turns without blocking the agent or storing prompt text.
- Desktop companion: Reads local event and request files, computes a single visible state, and renders a 3D character with animations, sounds, and tray controls.
- Shared event contract: Validates and normalizes events exchanged between producer and consumer.

Key separation of concerns:
- The control panel owns user decisions and file mutations.
- The hooks observe and record events.
- The companion reads and visualizes; it never changes agent state.
- The renderer draws what the main process tells it through a restricted preload bridge.

**Section sources**
- [.agent/ui/server.js:1-25](file://.agent/ui/server.js#L1-L25)
- [.agent/ui/server.js:924-957](file://.agent/ui/server.js#L924-L957)
- [.agent/hooks/companion-events.js:1-47](file://.agent/hooks/companion-events.js#L1-L47)
- [companion/src/main/main.js:1-49](file://companion/src/main/main.js#L1-L49)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)

## Architecture Overview
The end-to-end flow starts with a user request in the control panel, proceeds through plan approval and isolated Git branches, and ends with review and completion. Meanwhile, the desktop companion shows real-time progress by reading local event and request files.

```mermaid
sequenceDiagram
participant U as "User"
participant P as "Control Panel Server<br/>.agent/ui/server.js"
participant C as "Claude Code Session"
participant H as "Hook<br/>.agent/hooks/companion-events.js"
participant F as "Local Files<br/>.agent/state/"
participant E as "Event Reader<br/>companion/src/main/agent-events.js"
participant S as "State Controller<br/>companion/src/main/state-controller.js"
participant M as "Electron Main<br/>companion/src/main/main.js"
participant R as "Renderer<br/>companion/src/renderer/app.js"
U->>P : Create request
P->>F : Write requests.json
P-->>U : Show plan for approval
U->>P : Approve plan
P->>F : Update requests.json (approved)
C->>H : Tool use / notification / stop
H->>F : Append events.jsonl
E->>F : Poll events.jsonl and requests.json
E-->>S : Normalized events
S-->>M : View update
M-->>R : IPC update
R-->>U : Character animation and overlays
```

**Diagram sources**
- [.agent/ui/server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [.agent/hooks/companion-events.js:19-47](file://.agent/hooks/companion-events.js#L19-L47)
- [companion/src/main/agent-events.js:10-158](file://companion/src/main/agent-events.js#L10-L158)
- [companion/src/main/state-controller.js:61-113](file://companion/src/main/state-controller.js#L61-L113)
- [companion/src/main/main.js:371-403](file://companion/src/main/main.js#L371-L403)
- [companion/src/renderer/app.js:168-189](file://companion/src/renderer/app.js#L168-L189)

## Detailed Component Analysis

### Control Panel Server
Responsibilities:
- Serve static UI pages and API endpoints.
- Manage agent configuration, hooks registry, skills, modes, requests, and memory decisions.
- Generate CLAUDE.md blocks and Claude settings from the hook registry.
- Enforce input validation, path safety, and host restrictions.
- Protect approval endpoints with a per-session token.

Security and permissions:
- Binds to `127.0.0.1` and requires the `X-Agent-UI` header for non-GET requests.
- Approval endpoints require a session cookie set only by the link printed in the panel console.
- Memory decisions are signed with a key stored outside the project with restrictive file mode.
- Request decisions can only be made when the request is awaiting approval.

Technology choices:
- Plain Node.js HTTP server with minimal dependencies.
- File-based persistence using atomic writes via temporary files and rename.
- Optional Graphify integration for code map freshness.

```mermaid
flowchart TD
Start(["HTTP Request"]) --> HostCheck{"Host allowed?"}
HostCheck --> |No| Deny["Return 403"]
HeaderCheck{"Non-GET has X-Agent-UI?"} --> |No| Deny
HeaderCheck --> |Yes| Route["Route to handler"]
Route --> Validate["Validate inputs"]
Validate --> Mutate["Mutate state files"]
Mutate --> Sync["Sync settings and CLAUDE.md"]
Sync --> Response["Return updated state"]
```

**Diagram sources**
- [.agent/ui/server.js:753-800](file://.agent/ui/server.js#L753-L800)
- [.agent/ui/server.js:872-900](file://.agent/ui/server.js#L872-L900)
- [.agent/ui/server.js:924-957](file://.agent/ui/server.js#L924-L957)

**Section sources**
- [.agent/ui/server.js:1-25](file://.agent/ui/server.js#L1-L25)
- [.agent/ui/server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [.agent/ui/server.js:285-353](file://.agent/ui/server.js#L285-L353)
- [.agent/ui/server.js:427-518](file://.agent/ui/server.js#L427-L518)
- [.agent/ui/server.js:753-800](file://.agent/ui/server.js#L753-L800)
- [.agent/ui/server.js:872-900](file://.agent/ui/server.js#L872-L900)
- [.agent/ui/server.js:924-957](file://.agent/ui/server.js#L924-L957)

### Claude Code Hook for Companion Events
Responsibilities:
- Run on specific Claude Code lifecycle events.
- Produce one JSON line per meaningful moment.
- Avoid storing prompt text and never block the agent.
- Rotate the log to keep it under a fixed size.

Data produced:
- Task start on user prompt submission.
- Working state with tool name on tool use.
- Needs-input signal when permission is requested.
- Turn end on stop.

```mermaid
flowchart TD
HookStart(["Hook invoked"]) --> Map["Map event to payload"]
Map --> Decide{"Is event relevant?"}
Decide --> |No| Exit0(["Exit 0"])
Decide --> |Yes| Build["Build event object"]
Build --> Append["Append to events.jsonl"]
Append --> Rotate{"File too large?"}
Rotate --> |Yes| Trim["Keep newest lines"]
Rotate --> |No| Exit0
```

**Diagram sources**
- [.agent/hooks/companion-events.js:1-47](file://.agent/hooks/companion-events.js#L1-L47)

**Section sources**
- [.agent/hooks/companion-events.js:1-47](file://.agent/hooks/companion-events.js#L1-L47)

### Desktop Companion: Main Process
Responsibilities:
- Own window, tray, settings, walker, and IPC.
- Start the event source and state controller.
- Apply settings, manage walking, dragging, and visibility.
- Send view updates to the renderer page.

Security model:
- Context isolation and sandbox enabled.
- Only whitelisted IPC messages accepted.
- Click-through behavior controlled by the renderer’s hover state.

```mermaid
classDiagram
class MainProcess {
+createWindow()
+startAgent()
+applySettings()
+setInteractive(on)
+onView(view)
}
class AgentEventSource {
+start()
+pollEvents()
+pollRequests()
+stop()
}
class CompanionStateController {
+handle(event)
+view()
+tick()
+onChange(listener)
}
class Settings {
+loadSettings()
+saveSettings()
+validateSettings()
}
MainProcess --> AgentEventSource : "creates and starts"
MainProcess --> CompanionStateController : "creates and subscribes"
MainProcess --> Settings : "loads and applies"
```

**Diagram sources**
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)

**Section sources**
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)

### Desktop Companion: Event Source and Contract
Responsibilities:
- Read new lines from `events.jsonl` since last offset.
- Diff `requests.json` snapshots to derive lifecycle events.
- Normalize and validate events against the shared contract.

Contract highlights:
- Strict event types and allowed states.
- Field length limits and type checks.
- Clear distinction between turn end and success.

```mermaid
flowchart TD
ReadEvents["Read new lines from events.jsonl"] --> Parse["Parse each line"]
Parse --> Normalize["Normalize and validate"]
Normalize --> Valid{"Valid event?"}
Valid --> |No| Skip["Skip line"]
Valid --> |Yes| Emit["Emit to controller"]
DiffRequests["Diff requests.json snapshots"] --> Lifecycle["Derive lifecycle events"]
Lifecycle --> Emit
```

**Diagram sources**
- [companion/src/main/agent-events.js:10-158](file://companion/src/main/agent-events.js#L10-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)

### Desktop Companion: State Controller
Responsibilities:
- Convert raw events into a single visible state.
- Deduplicate events and ignore stale ones.
- Prioritize tasks needing input, then newest running task, then waiting tasks.
- Manage transient success/error animations and sleeping after idle time.

Complexity considerations:
- Task tracking uses maps keyed by task ID.
- Primary task selection scans active tasks once per view computation.
- Transient states expire based on timestamps.

```mermaid
flowchart TD
Handle(["Incoming event"]) --> Normalize["Normalize event"]
Normalize --> Dedupe{"Duplicate or stale?"}
Dedupe --> |Yes| Ignore["Ignore"]
Dedupe --> |No| Classify["Classify by type"]
Classify --> UpdateTask["Update or create task"]
UpdateTask --> Transient{"Success or error?"}
Transient --> |Yes| SetTransient["Set transient animation"]
Transient --> |No| Keep["Keep current anim"]
SetTransient --> Emit["Emit if changed"]
Keep --> Emit
```

**Diagram sources**
- [companion/src/main/state-controller.js:61-113](file://companion/src/main/state-controller.js#L61-L113)
- [companion/src/main/state-controller.js:147-228](file://companion/src/main/state-controller.js#L147-L228)

**Section sources**
- [companion/src/main/state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)

### Desktop Companion: Renderer Page
Responsibilities:
- Draw the Three.js scene and animate the character.
- Compute hit area over the character and bubble.
- Request click-through only while hovering.
- Receive updates from the main process and play appropriate sounds.

Interaction pattern:
- Mouse move sets hover state.
- Dragging sends start/end to the main process.
- Menu open and interactive toggles go through IPC.

```mermaid
sequenceDiagram
participant R as "Renderer Page"
participant M as "Electron Main"
R->>R : Track mouse position
R->>R : Compute hit area
R->>M : companion : interactive(hover)
R->>M : companion : drag(start)
R->>M : companion : menu()
M-->>R : companion : update(view)
R->>R : Update scene and overlay
```

**Diagram sources**
- [companion/src/renderer/app.js:106-189](file://companion/src/renderer/app.js#L106-L189)
- [companion/src/main/main.js:427-455](file://companion/src/main/main.js#L427-L455)

**Section sources**
- [companion/src/renderer/app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

## Dependency Analysis
Component coupling:
- The control panel writes to shared state files consumed by both the worker and the companion.
- The companion depends on the shared event contract and reads two local files.
- The renderer depends only on the main process IPC channel.

External technologies:
- Node.js powers the control panel and hooks.
- Electron and Three.js power the desktop companion.
- Git is used for isolated branches and review gates managed by the broader agent workflow.

```mermaid
graph LR
Panel[".agent/ui/server.js"]
Hooks[".agent/hooks/companion-events.js"]
Events[".agent/state/events.jsonl"]
Requests[".agent/state/requests.json"]
Reader["companion/src/main/agent-events.js"]
Controller["companion/src/main/state-controller.js"]
Main["companion/src/main/main.js"]
Renderer["companion/src/renderer/app.js"]
Panel --> Requests
Hooks --> Events
Reader --> Events
Reader --> Requests
Reader --> Controller
Controller --> Main
Main --> Renderer
```

**Diagram sources**
- [.agent/ui/server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [.agent/hooks/companion-events.js:19-47](file://.agent/hooks/companion-events.js#L19-L47)
- [companion/src/main/agent-events.js:10-158](file://companion/src/main/agent-events.js#L10-L158)
- [companion/src/main/state-controller.js:61-113](file://companion/src/main/state-controller.js#L61-L113)
- [companion/src/main/main.js:371-403](file://companion/src/main/main.js#L371-L403)
- [companion/src/renderer/app.js:168-189](file://companion/src/renderer/app.js#L168-L189)

**Section sources**
- [companion/package.json:1-19](file://companion/package.json#L1-L19)
- [companion/README.md:39-59](file://companion/README.md#L39-L59)

## Performance Considerations
- Event polling intervals balance responsiveness and CPU usage.
- Success and error animations have short durations to avoid long-lived transient states.
- Idle sleeping reduces animation cost after inactivity.
- Frame rate adapts per state to save resources.
- Hook invocation adds small overhead per tool call; the log rotation bounds disk usage.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and remedies:
- Companion shows “not connected”: ensure the agent’s state directory exists and is readable.
- No events appear: verify the hook is registered and `events.jsonl` is being written.
- Plan approval fails: confirm the request is in `awaiting_approval` and you opened the panel from the printed session link.
- Renderer does not receive clicks: check hover state and that click-through is disabled only temporarily.
- Model loading errors: the renderer reports model errors to the main process and falls back to the built-in character.

**Section sources**
- [companion/src/main/agent-events.js:130-138](file://companion/src/main/agent-events.js#L130-L138)
- [.agent/ui/server.js:270-283](file://.agent/ui/server.js#L270-L283)
- [companion/src/renderer/app.js:43-54](file://companion/src/renderer/app.js#L43-L54)
- [companion/src/main/main.js:451-455](file://companion/src/main/main.js#L451-L455)

## Conclusion
MySubAgent cleanly separates control, observation, and visualization:
- The control panel enforces user decisions and secure mutations.
- Claude Code hooks produce lightweight, validated events.
- The desktop companion consumes those events and presents a clear, animated status.

The system relies on local files for inter-process communication, which keeps the agent’s runtime simple and auditable. Security is layered through host restrictions, headers, session tokens, signed decisions, and strict input validation. Technology choices align with platform needs: Node.js for server-side logic, Electron and Three.js for rich desktop visualization, and Git for isolated development workflows.

[No sources needed since this section summarizes without analyzing specific files]