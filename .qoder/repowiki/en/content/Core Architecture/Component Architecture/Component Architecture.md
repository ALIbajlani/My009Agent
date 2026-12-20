# Component Architecture

<cite>
**Referenced Files in This Document**
- [worker.js](file://.agent/tools/worker.js)
- [requests.js](file://.agent/tools/requests.js)
- [route.js](file://.agent/tools/route.js)
- [memory.js](file://.agent/tools/memory.js)
- [memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [server.js](file://.agent/ui/server.js)
- [requests.json](file://.agent/state/requests.json)
- [events.jsonl](file://.agent/state/events.jsonl)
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
MySubAgent is a local-first agent system that manages project requests through an approval workflow, isolated branches, model routing by complexity, and a learning memory. The core architecture centers on:
- A worker process that drives the request lifecycle (plan, build, review, finish).
- A request management module that persists state and coordinates transitions.
- A model routing system that selects the cheapest capable Claude model per task.
- A learning memory that extracts lessons from failures and proposals for approved rules.

The system communicates through JSONL event logs and JSON state files, primarily `.agent/state/requests.json` and `.agent/state/events.jsonl`.

## Project Structure
The relevant runtime structure includes:
- `.agent/tools`: Worker, request manager, router, memory, and distiller.
- `.agent/ui/server.js`: Control panel server exposing HTTP endpoints and managing state files.
- `.agent/state`: Persistent state including `requests.json`, `events.jsonl`, runs, reviews, and monitoring logs.

```mermaid
graph TB
subgraph "Control Panel"
UI["Browser UI"]
Server[".agent/ui/server.js"]
end
subgraph "Worker Runtime"
Worker[".agent/tools/worker.js"]
Requests[".agent/tools/requests.js"]
Route[".agent/tools/route.js"]
Memory[".agent/tools/memory.js"]
Distill[".agent/tools/memory-distiller.js"]
end
subgraph "State Store"
ReqFile[".agent/state/requests.json"]
Events[".agent/state/events.jsonl"]
Runs["runs/*.log"]
Reviews["reviews/*.md"]
end
UI --> Server
Server --> ReqFile
Server --> Events
Worker --> ReqFile
Worker --> Events
Worker --> Route
Worker --> Memory
Worker --> Distill
Requests --> ReqFile
Distill --> Memory
```

**Diagram sources**
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- [worker.js:22-36](file://.agent/tools/worker.js#L22-L36)
- [requests.js:11-13](file://.agent/tools/requests.js#L11-L13)
- [route.js:15-23](file://.agent/tools/route.js#L15-L23)
- [memory.js:11-22](file://.agent/tools/memory.js#L11-L22)
- [memory-distiller.js:9-18](file://.agent/tools/memory-distiller.js#L9-L18)

**Section sources**
- [server.js:27-39](file://.agent/ui/server.js#L27-L39)
- [worker.js:22-36](file://.agent/tools/worker.js#L22-L36)
- [requests.js:11-13](file://.agent/tools/requests.js#L11-L13)

## Core Components
- Worker: Orchestrates plan generation, sequential or parallel builds, review, and finish. It enforces branch isolation, escalation, quality gates, and usage recording.
- Request Manager: Lists, watches, and updates request status; sets plans and marks done/rejected.
- Model Router: Scores tasks by text, affected files, and topics to select Haiku/Sonnet/Opus; escalates after failure.
- Learning Memory: Stores signed decisions, lessons, and proposals; computes active rules and repeated lesson signals.
- Memory Distiller: Converts blocking reviews and failed checks into lessons and proposals.
- UI Server: Exposes HTTP API, validates inputs, writes atomic state, and syncs settings and CLAUDE.md blocks.

**Section sources**
- [worker.js:1-15](file://.agent/tools/worker.js#L1-L15)
- [requests.js:1-9](file://.agent/tools/requests.js#L1-L9)
- [route.js:1-13](file://.agent/tools/route.js#L1-L13)
- [memory.js:1-9](file://.agent/tools/memory.js#L1-L9)
- [memory-distiller.js:1-8](file://.agent/tools/memory-distiller.js#L1-L8)
- [server.js:1-7](file://.agent/ui/server.js#L1-L7)

## Architecture Overview
The request lifecycle flows through the control panel, worker, and persistent state. The worker reads requests, creates isolated branches, routes models, executes tasks, records usage, performs review, and finalizes only with user approval.

```mermaid
sequenceDiagram
participant User as "User"
participant UI as "Control Panel UI"
participant Server as ".agent/ui/server.js"
participant Worker as ".agent/tools/worker.js"
participant Router as ".agent/tools/route.js"
participant Memory as ".agent/tools/memory.js"
participant Distill as ".agent/tools/memory-distiller.js"
participant FS as "State Files"
User->>UI : Create request
UI->>Server : POST /requests
Server->>FS : Write .agent/state/requests.json
Note over Server,FS : Atomic write via tmp + rename
User->>UI : Approve request
UI->>Server : POST /decide
Server->>FS : Update status to approved
User->>Worker : run-once
Worker->>FS : Read requests.json
Worker->>Router : route({kind : 'build',...})
Router-->>Worker : {model,tier,reason}
Worker->>FS : Append events.jsonl
Worker->>FS : Write runs/*.log
Worker->>Memory : activeRules()
Worker->>Distill : afterReview()/checkFailed()
Worker->>FS : Update requests.json (status, usage, verdict)
```

**Diagram sources**
- [server.js:224-234](file://.agent/ui/server.js#L224-L234)
- [server.js:270-283](file://.agent/ui/server.js#L270-L283)
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [route.js:79-88](file://.agent/tools/route.js#L79-L88)
- [memory.js:138-156](file://.agent/tools/memory.js#L138-L156)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

## Detailed Component Analysis

### Worker System (Request Lifecycle Management)
Responsibilities:
- Enforce approval-only execution and isolated branches (`agent/<id>`).
- Plan generation, sequential or parallel build, optional quality gate, review, and finish.
- Record token usage and emit monitor events.
- Escalate model tier on failure and repair when applicable.

Key behaviors:
- `runOnce()` finds the first approved project/update, ensures repo, switches to branch, and iterates steps.
- `parallelBuild()` validates DAG hash, uses staged integration, and publishes to branch without merging.
- `review()` computes diff, runs Opus review, writes verdict, and triggers distillation on blocker.
- `finish()` commits only if tree matches reviewed tree and returns to base branch.

```mermaid
flowchart TD
Start(["Start run-once"]) --> FindApproved["Find approved project/update"]
FindApproved --> EnsureRepo["Ensure repo and branch agent/<id>"]
EnsureRepo --> LoadPlan{"Has taskPlanFile?"}
LoadPlan --> |Yes| ValidatePlan["Validate path and hash"]
LoadPlan --> |No| SingleStep["Single build step"]
ValidatePlan --> IterateSteps["Iterate steps"]
IterateSteps --> RouteModel["Route model per step"]
RouteModel --> RunClaude["Run Claude with rules"]
RunClaude --> CheckCode{"Exit code == 0?"}
CheckCode --> |No| Escalate["Escalate model once"]
Escalate --> RetryRun["Retry run"]
RetryRun --> CheckCode
CheckCode --> |Yes| QualityGate{"taskCheck enabled?"}
QualityGate --> |Yes| RunTests["Run tests"]
QualityGate --> |No| NextStep["Next step"]
RunTests --> TestsPass{"Tests pass?"}
TestsPass --> |No| Repair["Repair with escalated model"]
Repair --> TestsPass
TestsPass --> |Yes| NextStep
NextStep --> Done{"All steps done?"}
Done --> |No| IterateSteps
Done --> Review["Run review"]
Review --> Verdict{"Verdict OK?"}
Verdict --> |No| Block["Blocker: distill lessons"]
Verdict --> |Yes| Finish["Commit and return to base branch"]
```

**Diagram sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [worker.js:453-533](file://.agent/tools/worker.js#L453-L533)

**Section sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [worker.js:453-533](file://.agent/tools/worker.js#L453-L533)

### Request Management Module
Responsibilities:
- List, watch, and update requests.
- Set plan paths for project/update kinds and mark done/rejected.
- Polling watcher announces new pending and approved requests.

Interfaces:
- CLI commands: list, all, watch, plan, done, reject.
- Uses server.readRequests/writeRequests for persistence.

```mermaid
flowchart TD
WatchStart["Watch loop"] --> Poll["Read requests.json"]
Poll --> NewPending{"New pending?"}
NewPending --> |Yes| Announce["Announce NEW REQUEST"]
NewPending --> |No| Approved{"New approved?"}
Approved --> |Yes| AnnounceApproved["Announce APPROVED"]
Approved --> |No| Wait["Wait interval"]
Announce --> Wait
AnnounceApproved --> Wait
```

**Diagram sources**
- [requests.js:27-50](file://.agent/tools/requests.js#L27-L50)

**Section sources**
- [requests.js:27-50](file://.agent/tools/requests.js#L27-L50)
- [requests.js:64-105](file://.agent/tools/requests.js#L64-L105)

### Model Routing System
Responsibilities:
- Score tasks based on critical/complex topics, file count, text length, and prior failures.
- Select tier: haiku (<=1), sonnet (<=3), opus (>3). Planning and review always use opus.
- Provide escalate() to move one tier up.

Complexity:
- Scoring is O(1) relative to input size; pattern matching is linear in text length.

```mermaid
flowchart TD
Input["Task {text, affectedFiles, kind, failedAttempts}"] --> KindCheck{"kind == plan or review?"}
KindCheck --> |Yes| ForceOpus["Use opus"]
KindCheck --> |No| Score["Score points"]
Score --> Tier{"Points <= 1?"}
Tier --> |Yes| Haiku["Haiku"]
Tier --> |No| Tier2{"Points <= 3?"}
Tier2 --> |Yes| Sonnet["Sonnet"]
Tier2 --> |No| Opus["Opus"]
```

**Diagram sources**
- [route.js:58-88](file://.agent/tools/route.js#L58-L88)

**Section sources**
- [route.js:58-88](file://.agent/tools/route.js#L58-L88)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)

### Learning Memory System
Responsibilities:
- Maintain signed decisions, lessons, and proposals.
- Compute active rules for context injection.
- Detect repeated lessons to propose rules.

Security:
- Decisions are HMAC-signed with a key outside the project; invalid lines are ignored.
- Rules cannot bypass approvals, merges, pushes, or checks.

```mermaid
classDiagram
class Memory {
+decisions(now) Object
+activeRules(ctx, limit) Array
+rulesBlock(rules) String
+lessons() Array
+saveLessons(list) void
+proposals() Array
+saveProposals(list) void
+repeatedLessonFor(files) bool
}
class Distiller {
+afterReview(request, reviewText, diff, run) Number
+checkFailed(request, step, output) void
+afterFinish(request) void
}
Memory <.. Distiller : "reads/writes lessons & proposals"
```

**Diagram sources**
- [memory.js:94-156](file://.agent/tools/memory.js#L94-L156)
- [memory.js:160-186](file://.agent/tools/memory.js#L160-L186)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

**Section sources**
- [memory.js:94-156](file://.agent/tools/memory.js#L94-L156)
- [memory.js:160-186](file://.agent/tools/memory.js#L160-L186)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

### File-Based Communication Protocol
- State persistence: `.agent/state/requests.json` holds the request array with fields like id, kind, status, folder, result, usage, model, routing, verdict, and plan metadata.
- Event log: `.agent/state/events.jsonl` contains timestamped JSONL entries from Claude Code and worker monitoring.
- Worker monitor: `.agent/state/worker-monitor.jsonl` appends structured events per phase and task.
- Atomic writes: The UI server and memory modules write to `.tmp` then rename to avoid partial corruption.

```mermaid
flowchart LR
A["Worker/Server"] --> B["Write .tmp"]
B --> C["Rename to target"]
C --> D["Atomic state updated"]
```

**Diagram sources**
- [server.js:85-95](file://.agent/ui/server.js#L85-L95)
- [memory.js:84-90](file://.agent/tools/memory.js#L84-L90)

**Section sources**
- [requests.json:1-234](file://.agent/state/requests.json#L1-L234)
- [events.jsonl:1-389](file://.agent/state/events.jsonl#L1-L389)
- [server.js:85-95](file://.agent/ui/server.js#L85-L95)
- [memory.js:84-90](file://.agent/tools/memory.js#L84-L90)

## Dependency Analysis
Component dependencies:
- Worker depends on server (for request I/O), route (model selection), memory (active rules), and distiller (lesson extraction).
- Requests tool depends on server for read/write.
- Memory is used by both worker and distiller.
- UI server depends on memory for decisions/proposals/lessons and writes state files atomically.

```mermaid
graph TB
Worker["worker.js"] --> Server["server.js"]
Worker --> Route["route.js"]
Worker --> Memory["memory.js"]
Worker --> Distill["memory-distiller.js"]
Requests["requests.js"] --> Server
Distill --> Memory
Server --> Memory
```

**Diagram sources**
- [worker.js:22-36](file://.agent/tools/worker.js#L22-L36)
- [requests.js:11-13](file://.agent/tools/requests.js#L11-L13)
- [memory-distiller.js:9-18](file://.agent/tools/memory-distiller.js#L9-L18)
- [server.js:14-16](file://.agent/ui/server.js#L14-L16)

**Section sources**
- [worker.js:22-36](file://.agent/tools/worker.js#L22-L36)
- [requests.js:11-13](file://.agent/tools/requests.js#L11-L13)
- [memory-distiller.js:9-18](file://.agent/tools/memory-distiller.js#L9-L18)
- [server.js:14-16](file://.agent/ui/server.js#L14-L16)

## Performance Considerations
- Sequential worker avoids concurrent edits within a single branch; parallel build isolates worktrees and stages results safely.
- Model routing favors cheaper models for simple tasks; escalation adds cost but improves success rate.
- Atomic writes prevent partial state corruption under crashes.
- Token usage is recorded per phase/model to track cost and cache efficiency.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and recovery:
- Missing project folder: Worker marks request failed and exits; ensure folder exists before running.
- Invalid task plan path or hash mismatch: Worker refuses to proceed; regenerate and reapprove plan.
- Review diff too large: Worker refuses review; split changes into smaller tasks.
- Files changed after review: Finish refuses commit; rerun review to capture current tree.
- Parallel branch changed after review: Finish refuses to commit; rebuild or re-review.
- Learning failures: Distillation errors are non-blocking; logs indicate memory not updated.

Error handling patterns:
- Worker uses try/catch around learning and parsing; failures are logged and do not halt workflow.
- UI server wraps mutations in try/catch and returns HTTP error codes with messages.
- Atomic writes protect against partial corruption.

**Section sources**
- [worker.js:178-181](file://.agent/tools/worker.js#L178-L181)
- [worker.js:294-313](file://.agent/tools/worker.js#L294-L313)
- [worker.js:453-533](file://.agent/tools/worker.js#L453-L533)
- [server.js:793-800](file://.agent/ui/server.js#L793-L800)

## Conclusion
MySubAgent’s component architecture separates concerns across worker orchestration, request management, model routing, and learning memory. The file-based protocol using JSONL events and JSON state ensures transparency and durability. Approval gates, branch isolation, and atomic writes provide safety, while model routing and learning memory optimize cost and improve future outcomes.

[No sources needed since this section summarizes without analyzing specific files]