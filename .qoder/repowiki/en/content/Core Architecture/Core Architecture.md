# Core Architecture

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [ARCHITECTURE_AR.md](file://ARCHITECTURE_AR.md)
- [.agent/ui/server.js](file://.agent/ui/server.js)
- [.agent/tools/worker.js](file://.agent/tools/worker.js)
- [.agent/tools/requests.js](file://.agent/tools/requests.js)
- [.agent/tools/route.js](file://.agent/tools/route.js)
- [.agent/tools/memory.js](file://.agent/tools/memory.js)
- [.agent/tools/memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [companion/src/main/main.js](file://companion/src/main/main.js)
- [companion/src/main/agent-events.js](file://companion/src/main/agent-events.js)
- [companion/src/shared/events.js](file://companion/src/shared/events.js)
- [.agent/hooks/companion-events.js](file://.agent/hooks/companion-events.js)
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
MySubAgent is a local-first agent system layered on top of Claude Code. It provides:
- A local control panel for managing requests, modes, skills, hooks, and settings.
- A plan-then-approval workflow with isolated branches, review gates, and model routing.
- A learning memory that converts repeated failures into proposals, which become signed rules only after user approval.
- A desktop companion that visualizes real-time agent state using an event-driven JSONL pipeline.

The system separates responsibilities across three layers:
- Control Panel UI Server: HTTP server bound to localhost for configuration, request management, and memory approvals.
- Desktop Companion Application: Electron app that reads events from local files and renders the agent’s live status.
- Core Agent Logic: Worker scripts that build, review, and finish work on isolated Git branches while enforcing security and quality gates.

## Project Structure
The repository organizes functionality by feature and layer:
- `.agent/ui/` hosts the control panel server and its assets.
- `.agent/tools/` contains worker logic, model routing, task planning, memory, and integration helpers.
- `.agent/hooks/` registers Claude Code lifecycle hooks.
- `companion/` implements the Electron-based desktop companion.
- Configuration and prompts live under `.agent/modes`, `.agent/skills`, `.agent/prompts`, and `.claude/settings.json`.

```mermaid
graph TB
subgraph "Control Panel"
UI["UI Server<br/>.agent/ui/server.js"]
end
subgraph "Core Tools"
Worker["Worker<br/>.agent/tools/worker.js"]
Route["Model Router<br/>.agent/tools/route.js"]
Requests["Requests CLI<br/>.agent/tools/requests.js"]
Memory["Memory API<br/>.agent/tools/memory.js"]
Distill["Distiller<br/>.agent/tools/memory-distiller.js"]
end
subgraph "Claude Code Integration"
Hooks["Hooks<br/>.agent/hooks/*"]
Settings[".claude/settings.json"]
CLAUDE["CLAUDE.md"]
end
subgraph "Desktop Companion"
Main["Electron Main<br/>companion/src/main/main.js"]
Events["Event Source<br/>companion/src/main/agent-events.js"]
Contract["Event Contract<br/>companion/src/shared/events.js"]
end
UI --> Worker
UI --> Memory
Worker --> Route
Worker --> Distill
Worker --> Memory
Requests --> UI
Hooks --> Events
Events --> Main
Main --> Contract
Hooks --> Settings
Hooks --> CLAUDE
```

**Diagram sources**
- [.agent/ui/server.js:1-800](file://.agent/ui/server.js#L1-L800)
- [.agent/tools/worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [.agent/tools/route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [.agent/tools/requests.js:1-125](file://.agent/tools/requests.js#L1-L125)
- [.agent/tools/memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [.agent/tools/memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)

**Section sources**
- [README.md:1-75](file://README.md#L1-L75)
- [ARCHITECTURE_AR.md:1-249](file://ARCHITECTURE_AR.md#L1-L249)

## Core Components
- Control Panel UI Server: Provides endpoints to manage requests, skills, modes, hooks, and memory decisions. It writes atomic state files and regenerates managed settings and CLAUDE.md blocks.
- Worker: Executes approved requests on isolated branches, runs builds, optional parallel builds, reviews, and finalization. It enforces review verdicts and file integrity checks.
- Model Router: Selects the cheapest capable model based on task text, affected files, and failure history, with escalation on retries.
- Learning Memory: Stores signed decisions, lessons, and proposals. Only the UI server can write signed decisions; readers validate signatures and scope.
- Desktop Companion: Reads JSONL events and request snapshots to render agent state and animations without network access.

**Section sources**
- [.agent/ui/server.js:1-800](file://.agent/ui/server.js#L1-L800)
- [.agent/tools/worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [.agent/tools/route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [.agent/tools/memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)

## Architecture Overview
The system uses a clear separation between UI, core logic, and visualization. Inter-process communication relies on local files:
- JSONL event stream for real-time agent activity.
- JSON request registry for workflow state.
- Signed decision log for approved rules.

```mermaid
sequenceDiagram
participant User as "User"
participant UI as "UI Server<br/>.agent/ui/server.js"
participant Worker as "Worker<br/>.agent/tools/worker.js"
participant Route as "Router<br/>.agent/tools/route.js"
participant Memory as "Memory<br/>.agent/tools/memory.js"
participant Claude as "Claude Code"
participant Hook as "Companion Hook<br/>.agent/hooks/companion-events.js"
participant Companion as "Companion<br/>companion/src/main/main.js"
User->>UI : Create request (kind, text, folder)
UI->>UI : Validate and append to requests.json
Note over UI : Plan written by Claude session; approval required here
User->>UI : Approve plan
UI->>Worker : run-once (approved request)
Worker->>Route : route({ kind : 'build', text, affectedFiles })
Route-->>Worker : { model, tier, reason }
Worker->>Claude : Build step with selected model
Claude-->>Hook : Tool events (PreToolUse, Notification, Stop)
Hook-->>Companion : Append events.jsonl
Companion->>Companion : Normalize and render state
Worker->>Worker : review(id)
Worker->>Claude : Review with Opus
Claude-->>Worker : VERDICT OK or BLOCKER
alt Verdict OK
Worker->>Worker : finish(id)
Worker->>Memory : learn('finish')
else Verdict BLOCKER
Worker->>Memory : distill(reviewText, diff)
end
```

**Diagram sources**
- [.agent/ui/server.js:223-353](file://.agent/ui/server.js#L223-L353)
- [.agent/tools/worker.js:264-533](file://.agent/tools/worker.js#L264-L533)
- [.agent/tools/route.js:79-99](file://.agent/tools/route.js#L79-L99)
- [.agent/tools/memory.js:94-156](file://.agent/tools/memory.js#L94-L156)
- [.agent/hooks/companion-events.js:19-57](file://.agent/hooks/companion-events.js#L19-L57)
- [companion/src/main/main.js:386-403](file://companion/src/main/main.js#L386-L403)

## Detailed Component Analysis

### Control Panel UI Server
Responsibilities:
- Manage requests, skills, modes, hooks, and memory decisions.
- Generate and sync `.claude/settings.json` and CLAUDE.md blocks.
- Enforce input validation, safe paths, and atomic writes.
- Provide memory signing key management and decision lifecycle.

Key behaviors:
- Request creation validates kind, text length, and name patterns.
- Plan approval restricts transitions to awaiting_approval states.
- Memory decisions are signed with a key outside the project; invalid lines are ignored by readers.
- Hook registry is validated and synced into Claude settings.

```mermaid
flowchart TD
Start(["HTTP Request"]) --> Validate["Validate Input<br/>kind, text, name, hook fields"]
Validate --> Valid{"Valid?"}
Valid --> |No| Error["Return 4xx with reason"]
Valid --> |Yes| Mutate["Mutate State<br/>requests.json, hooks.json, agent.json"]
Mutate --> Sync["Sync Settings & CLAUDE.md Blocks"]
Sync --> Atomic["Atomic Write<br/>tmp + rename"]
Atomic --> Respond["Return updated state"]
Error --> End(["Exit"])
Respond --> End
```

**Diagram sources**
- [.agent/ui/server.js:223-353](file://.agent/ui/server.js#L223-L353)
- [.agent/ui/server.js:392-425](file://.agent/ui/server.js#L392-L425)
- [.agent/ui/server.js:429-518](file://.agent/ui/server.js#L429-L518)
- [.agent/ui/server.js:753-800](file://.agent/ui/server.js#L753-L800)

**Section sources**
- [.agent/ui/server.js:1-800](file://.agent/ui/server.js#L1-L800)

### Worker System
Responsibilities:
- Execute approved requests on isolated branches (`agent/<id>`).
- Run sequential or parallel builds, optional quality gates, and model routing.
- Perform independent review with a strict verdict parser.
- Enforce post-review integrity and finalize safely.

Key behaviors:
- `runOnce()` selects a model via router, escalates on failure, records usage, and updates request state.
- `review()` computes diff, invokes Claude with review rules, parses first-line verdict, and triggers distillation on blockers.
- `finish()` refuses commits if files changed after review or branch mismatch; returns to base branch afterward.
- Parallel build requires Node 18+, hashed DAG, and staged integration; it does not merge automatically.

```mermaid
flowchart TD
Entry(["worker command"]) --> CheckStatus{"Request status"}
CheckStatus --> |approved| RunBuild["run-once()<br/>branch agent/<id>"]
CheckStatus --> |built| Review["review(id)<br/>parse VERDICT"]
CheckStatus --> |reviewed & OK| Finish["finish(id)<br/>commit guard"]
RunBuild --> Route["route({kind:'build'})"]
Route --> ClaudeRun["runClaude(prompt, model)"]
ClaudeRun --> Escalate{"Failed?"}
Escalate --> |Yes| Upgrade["escalate(model)"]
Escalate --> |No| Quality{"taskCheck enabled?"}
Upgrade --> ClaudeRun
Quality --> |Fail| Repair["repair prompt + retry"]
Quality --> |Pass| Done["status 'built'"]
Review --> Verdict{"OK or BLOCKER"}
Verdict --> |BLOCKER| Distill["distill(review,diff)"]
Verdict --> |OK| Finish
Finish --> Guard{"Tree matches reviewed tree?"}
Guard --> |No| Abort["die('Files changed after review')"]
Guard --> |Yes| Commit["commit on branch"]
Commit --> ReturnBase["checkout baseBranch"]
```

**Diagram sources**
- [.agent/tools/worker.js:264-533](file://.agent/tools/worker.js#L264-L533)
- [.agent/tools/route.js:79-99](file://.agent/tools/route.js#L79-L99)
- [.agent/tools/memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

**Section sources**
- [.agent/tools/worker.js:1-571](file://.agent/tools/worker.js#L1-L571)

### Request Management
Responsibilities:
- Provide CLI utilities to list, watch, set plans, and mark statuses.
- Bridge between UI-managed requests and worker execution.

Key behaviors:
- `watch()` polls `requests.json` and announces new pending or approved requests.
- `setPlan()` attaches folder and plan path, then moves request to awaiting_approval.
- `setStatus()` prevents direct closure of project requests; worker handles completion.

```mermaid
sequenceDiagram
participant Operator as "Operator"
participant Requests as "requests.js"
participant UI as "server.js"
participant FS as "requests.json"
Operator->>Requests : list | all | watch | plan <id> <folder> | done/reject
Requests->>UI : readRequests() / writeRequests()
UI->>FS : Atomic write
Requests-->>Operator : Status output or announcements
```

**Diagram sources**
- [.agent/tools/requests.js:20-125](file://.agent/tools/requests.js#L20-L125)
- [.agent/ui/server.js:223-283](file://.agent/ui/server.js#L223-L283)

**Section sources**
- [.agent/tools/requests.js:1-125](file://.agent/tools/requests.js#L1-L125)

### Model Routing
Responsibilities:
- Choose the cheapest capable model per task.
- Apply deterministic scoring based on topic complexity, file count, text length, and failure history.
- Provide escalation to a stronger model on retries.

Key behaviors:
- Planning and review always use the strongest model.
- Score thresholds map to Haiku, Sonnet, or Opus tiers.
- Repeated lesson presence increases difficulty score.

```mermaid
flowchart TD
Task["Task context<br/>text, affectedFiles, failedAttempts"] --> Score["score(task)"]
Score --> Tier{"Points <= 1 ?"}
Tier --> |Yes| Haiku["Haiku"]
Tier --> |No| Tier2{"Points <= 3 ?"}
Tier2 --> |Yes| Sonnet["Sonnet"]
Tier2 --> |No| Opus["Opus"]
Opus --> Choice["{model, tier, reason}"]
Sonnet --> Choice
Haiku --> Choice
```

**Diagram sources**
- [.agent/tools/route.js:58-99](file://.agent/tools/route.js#L58-L99)

**Section sources**
- [.agent/tools/route.js:1-112](file://.agent/tools/route.js#L1-L112)

### Learning Memory
Responsibilities:
- Store signed decisions, lessons, and proposals.
- Validate signatures and enforce forbidden rule patterns.
- Match active rules by scope specificity and recency.

Key behaviors:
- Decisions are signed with a key stored outside the project; invalid lines are counted and ignored.
- Lessons aggregate occurrences and suggest rules after repeated failures.
- Proposals require user approval before becoming signed decisions.

```mermaid
classDiagram
class Memory {
+decisions(now)
+activeRules(ctx, limit)
+rulesBlock(rules)
+lessons()
+saveLessons(list)
+proposals()
+saveProposals(list)
+repeatedLessonFor(files)
+cleanRule(text)
+cleanScope(input)
+sign(d, key)
}
class Distiller {
+afterReview(request, reviewText, diff, run)
+checkFailed(request, step, output)
+afterFinish(request)
+parse(raw)
}
Memory <.. Distiller : "reads/writes lessons and proposals"
```

**Diagram sources**
- [.agent/tools/memory.js:94-187](file://.agent/tools/memory.js#L94-L187)
- [.agent/tools/memory-distiller.js:25-128](file://.agent/tools/memory-distiller.js#L25-L128)

**Section sources**
- [.agent/tools/memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [.agent/tools/memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)

### Desktop Companion
Responsibilities:
- Render agent state visually and provide tray controls.
- Read events from JSONL and request snapshots without network access.
- Validate IPC messages and enforce click-through safety.

Key behaviors:
- `AgentEventSource` polls `events.jsonl` and `requests.json`, normalizing events through a shared contract.
- `CompanionStateController` maps events to animation states and idle sleep behavior.
- Preload bridge limits renderer capabilities; main process owns system access.

```mermaid
sequenceDiagram
participant Hook as "companion-events.js"
participant EventsFile as "events.jsonl"
participant Source as "AgentEventSource"
participant Controller as "CompanionStateController"
participant Renderer as "Renderer (Three.js)"
Hook->>EventsFile : Append normalized event
Source->>EventsFile : Read new lines
Source->>Source : normalizeEvent()
Source->>Controller : handle(event)
Controller->>Renderer : update view (anim, walking, sound)
```

**Diagram sources**
- [.agent/hooks/companion-events.js:19-57](file://.agent/hooks/companion-events.js#L19-L57)
- [companion/src/main/agent-events.js:10-158](file://companion/src/main/agent-events.js#L10-L158)
- [companion/src/shared/events.js:16-56](file://companion/src/shared/events.js#L16-L56)
- [companion/src/main/main.js:386-403](file://companion/src/main/main.js#L386-L403)

**Section sources**
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)
- [companion/src/shared/events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)

## Dependency Analysis
Component coupling and cohesion:
- UI Server depends on Memory and exposes mutation endpoints; it also generates Claude settings and CLAUDE.md blocks.
- Worker depends on Router, Memory, Distiller, and Claude Code binaries; it orchestrates build, review, and finish phases.
- Companion depends on Event File Reader and Shared Event Contract; it has no network dependencies.
- Hooks bridge Claude Code lifecycle events into the JSONL stream consumed by the Companion.

```mermaid
graph LR
UI["UI Server"] --> Memory["Memory"]
UI --> Settings[".claude/settings.json"]
UI --> CLAUDE["CLAUDE.md"]
Worker["Worker"] --> Router["Router"]
Worker --> Memory
Worker --> Distiller["Distiller"]
Worker --> Claude["Claude Code"]
Hook["Companion Hook"] --> Events["events.jsonl"]
Events --> Companion["Companion"]
Requests["Requests CLI"] --> UI
```

**Diagram sources**
- [.agent/ui/server.js:429-518](file://.agent/ui/server.js#L429-L518)
- [.agent/tools/worker.js:24-35](file://.agent/tools/worker.js#L24-L35)
- [.agent/hooks/companion-events.js:16-57](file://.agent/hooks/companion-events.js#L16-L57)
- [companion/src/main/agent-events.js:103-158](file://companion/src/main/agent-events.js#L103-L158)

**Section sources**
- [.agent/ui/server.js:1-800](file://.agent/ui/server.js#L1-L800)
- [.agent/tools/worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [.agent/hooks/companion-events.js:1-66](file://.agent/hooks/companion-events.js#L1-L66)
- [companion/src/main/agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)

## Performance Considerations
- Model selection favors cost efficiency; simple tasks use cheaper models, with escalation on failure.
- Atomic file writes prevent corruption during crashes.
- Event polling intervals balance responsiveness and CPU usage.
- Graphify freshness checks avoid unnecessary regeneration; stale graphs are flagged rather than rebuilt eagerly.
- Parallel builds are opt-in and constrained by Node version and DAG hash verification.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Invalid `requests.json`: The UI server throws a descriptive error; fix the JSON structure before continuing.
- Missing plan file: Ensure `PLAN.md` or `UPDATES/<id>.md` exists before marking a request awaiting approval.
- Review diff too large: Split changes into smaller tasks to stay within limits.
- Post-review file changes: The worker refuses to commit if the working tree differs from the reviewed tree.
- Signature mismatches in decisions: Only signed lines are accepted; ensure the key file exists and is readable.

**Section sources**
- [.agent/ui/server.js:223-283](file://.agent/ui/server.js#L223-L283)
- [.agent/tools/worker.js:453-533](file://.agent/tools/worker.js#L453-L533)
- [.agent/tools/memory.js:94-156](file://.agent/tools/memory.js#L94-L156)

## Conclusion
MySubAgent’s architecture cleanly separates control, execution, and visualization. The control panel manages state and approvals; the worker enforces safety, review, and isolation; the companion provides real-time feedback through a secure, file-based event pipeline. Security is reinforced by user approval gates, cryptographic signing of rules, and strict scope matching. Scalability is addressed through model routing, optional parallel builds, and modular hooks. Deployment remains local-first, integrating tightly with Claude Code while preserving operator control at every critical gate.

[No sources needed since this section summarizes without analyzing specific files]