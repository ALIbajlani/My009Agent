# Worker System

<cite>
**Referenced Files in This Document**
- [worker.js](file://.agent/tools/worker.js)
- [task-decomposer.js](file://.agent/tools/task-decomposer.js)
- [task-planner.js](file://.agent/tools/task-planner.js)
- [route.js](file://.agent/tools/route.js)
- [memory.js](file://.agent/tools/memory.js)
- [memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [safe-scheduler.js](file://.agent/tools/safe-scheduler.js)
- [isolated-worktree-manager.js](file://.agent/tools/isolated-worktree-manager.js)
- [staged-parallel-integration.js](file://.agent/tools/staged-parallel-integration.js)
- [async-claude-runner.js](file://.agent/tools/async-claude-runner.js)
- [worktree-file-guard.js](file://.agent/tools/worktree-file-guard.js)
- [requests.js](file://.agent/tools/requests.js)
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
This document explains the MySubAgent worker system that executes approved project requests safely and transparently. The worker runs on top of Claude Code, enforces a human-in-the-loop workflow, isolates work on Git branches, supports optional DAG-based task decomposition, applies quality gates, and records monitoring events. It never pushes or merges changes without explicit operator action.

Key lifecycle commands:
- `run-once`: builds the first approved request on its own branch.
- `review <id>`: reviews the built changes and returns a verdict.
- `finish <id>`: commits on the request branch after an OK review; it does not merge.

The system also supports:
- Optional DAG plans for sequential or parallel execution.
- Escalation to stronger models when tasks fail.
- Quality gate testing via `npm-test` or `node-test`.
- A learning memory that turns repeated failures into proposals for user approval.
- Monitoring events written to a JSONL file for observability.

## Project Structure
The worker is implemented as a Node.js CLI under `.agent/tools`. It integrates with the control panel server, routing, planning, memory, and safety utilities.

```mermaid
graph TB
subgraph "Worker"
W["worker.js"]
TD["task-decomposer.js"]
TP["task-planner.js"]
RT["route.js"]
MS["memory.js"]
MD["memory-distiller.js"]
SS["safe-scheduler.js"]
WT["isolated-worktree-manager.js"]
SPI["staged-parallel-integration.js"]
AC["async-claude-runner.js"]
WG["worktree-file-guard.js"]
end
subgraph "Requests"
REQ["requests.js"]
end
W --> TD
W --> TP
W --> RT
W --> MS
W --> MD
W --> SS
W --> REQ
W --> SPI
SPI --> WT
SPI --> SS
SPI --> WG
SPI --> AC
```

**Diagram sources**
- [worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)
- [task-planner.js:1-20](file://.agent/tools/task-planner.js#L1-L20)
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [safe-scheduler.js:1-46](file://.agent/tools/safe-scheduler.js#L1-L46)
- [isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)
- [staged-parallel-integration.js:1-101](file://.agent/tools/staged-parallel-integration.js#L1-L101)
- [async-claude-runner.js:1-88](file://.agent/tools/async-claude-runner.js#L1-L88)
- [worktree-file-guard.js:1-145](file://.agent/tools/worktree-file-guard.js#L1-L145)
- [requests.js:1-125](file://.agent/tools/requests.js#L1-L125)

**Section sources**
- [worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [requests.js:1-125](file://.agent/tools/requests.js#L1-L125)

## Core Components
- Request lifecycle manager: validates state transitions, updates status, and coordinates build, review, and finish steps.
- Task planner and decomposer: converts approved plans into validated DAGs with safe affected files and dependency ordering.
- Model router: selects the cheapest capable model and escalates on failure.
- Memory system: stores signed rules, lessons, and proposals; injects relevant rules into prompts.
- Scheduler and worktree guard: previews waves, normalizes paths, and ensures only declared files are changed.
- Parallel integration: orchestrates isolated worktrees per task, verifies changes, and stages results without touching the checked-out branch.
- Asynchronous Claude runner: bounded invocation with timeouts, output limits, and process tree termination.
- Monitoring: emits structured events for every phase.

**Section sources**
- [worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)
- [task-planner.js:1-20](file://.agent/tools/task-planner.js#L1-L20)
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [safe-scheduler.js:1-46](file://.agent/tools/safe-scheduler.js#L1-L46)
- [isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)
- [staged-parallel-integration.js:1-101](file://.agent/tools/staged-parallel-integration.js#L1-L101)
- [async-claude-runner.js:1-88](file://.agent/tools/async-claude-runner.js#L1-L88)
- [worktree-file-guard.js:1-145](file://.agent/tools/worktree-file-guard.js#L1-L145)

## Architecture Overview
The worker implements a strict pipeline: plan approval → build on isolated branch → review → finish. Optional DAG plans enable sequential or parallel execution with strong isolation and verification.

```mermaid
sequenceDiagram
participant Operator as "Operator"
participant Panel as "Control Panel"
participant Worker as "worker.js"
participant Router as "route.js"
participant Planner as "task-planner.js"
participant Decomposer as "task-decomposer.js"
participant Claude as "Claude Code"
participant Git as "Git"
participant Guard as "worktree-file-guard.js"
participant Integration as "staged-parallel-integration.js"
Operator->>Panel : Create request and PLAN.md
Panel-->>Worker : Approve request (status=approved)
Worker->>Git : Ensure repo and create agent/<id> branch
alt Has approved DAG
Worker->>Planner : Generate draft tasks
Planner->>Decomposer : Validate DAG
Decomposer-->>Planner : Ordered tasks
Planner-->>Worker : Draft plan
else No DAG
Worker->>Worker : Single build step
end
Worker->>Router : Route model by difficulty
Worker->>Claude : Run build prompt with rules
Claude-->>Worker : Result + usage
opt Quality gate
Worker->>Worker : npm-test or node-test
end
Worker->>Worker : Review diff against plan
Worker->>Worker : Verdict OK or BLOCKER
alt Finish
Worker->>Git : Commit on agent/<id>
Worker-->>Operator : Branch ready for manual merge
end
```

**Diagram sources**
- [worker.js:251-533](file://.agent/tools/worker.js#L251-L533)
- [task-planner.js:1-20](file://.agent/tools/task-planner.js#L1-L20)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [staged-parallel-integration.js:1-101](file://.agent/tools/staged-parallel-integration.js#L1-L101)
- [worktree-file-guard.js:1-145](file://.agent/tools/worktree-file-guard.js#L1-L145)

## Detailed Component Analysis

### Request Lifecycle Management
The worker enforces a controlled lifecycle:
- `run-once`: Finds the first approved project/update request, ensures a repository exists, creates or checks out `agent/<id>`, and begins building.
- `review <id>`: Validates the request is built or reviewed, computes the diff, routes a review model, writes the review, and sets a verdict.
- `finish <id>`: Requires a reviewed request with OK verdict, verifies the working directory is on the correct branch, prevents post-review drift, commits if needed, and leaves merging to the operator.

```mermaid
flowchart TD
Start([Start]) --> CheckStatus{"Request status?"}
CheckStatus --> |approved| Build["Create or checkout agent/<id><br/>Run build steps"]
CheckStatus --> |built or reviewed| Review["Compute diff<br/>Route review model<br/>Write review and verdict"]
CheckStatus --> |reviewed and OK| Finish["Verify branch and tree<br/>Commit if staged<br/>Return to base branch"]
Build --> Review
Review --> Finish
Finish --> End([End])
```

**Diagram sources**
- [worker.js:264-533](file://.agent/tools/worker.js#L264-L533)

**Section sources**
- [worker.js:264-533](file://.agent/tools/worker.js#L264-L533)

### Sequential Execution Model with Git Branch Isolation
- Every request works on its own branch `agent/<id>`, never on the base branch.
- The worker initializes a repository if missing, ensures at least one commit exists, and switches to the request branch before any edits.
- After finishing, the worker returns to the base branch so the default view shows the released state.

```mermaid
flowchart TD
A["Ensure repo and initial commit"] --> B["Determine base branch"]
B --> C{"Branch agent/<id> exists?"}
C --> |Yes| D["Checkout agent/<id>"]
C --> |No| E["Create and checkout agent/<id>"]
D --> F["Execute build/review/finish"]
E --> F
F --> G["If finished, checkout base branch"]
```

**Diagram sources**
- [worker.js:66-72](file://.agent/tools/worker.js#L66-L72)
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)
- [worker.js:527-533](file://.agent/tools/worker.js#L527-L533)

**Section sources**
- [worker.js:66-72](file://.agent/tools/worker.js#L66-L72)
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)
- [worker.js:527-533](file://.agent/tools/worker.js#L527-L533)

### Build Process and DAG Plans
- If a request has an approved DAG (`taskPlanFile`), the worker loads and validates it, then executes tasks sequentially according to dependencies.
- Each task receives a focused prompt referencing the approved plan and completed prerequisites.
- Without a DAG, the worker falls back to a single build step using the request text and plan file.

```mermaid
flowchart TD
S(["Start build"]) --> H{"Has taskPlanFile?"}
H --> |Yes| V["Validate path and hash<br/>Load and validate DAG"]
H --> |No| O["Use single build step"]
V --> T["Iterate tasks in dependency order"]
O --> T
T --> R["Route model for task"]
R --> P["Run Claude with rules and prompt"]
P --> Q{"Quality gate enabled?"}
Q --> |Yes| C["Run npm-test or node-test"]
Q --> |No| N["Skip check"]
C --> X{"Check passed?"}
X --> |No| E["Escalate model and repair once"]
X --> |Yes| K["Mark task completed"]
E --> X
K --> Next["Next task or finish"]
```

**Diagram sources**
- [worker.js:291-384](file://.agent/tools/worker.js#L291-L384)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)

**Section sources**
- [worker.js:291-384](file://.agent/tools/worker.js#L291-L384)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)

### Claude Code Integration
- The worker invokes Claude Code in print mode with a fixed rules file appended as a system prompt.
- For read-only planning, tools are disabled and permission mode is set to plan.
- Usage metrics (input/output tokens, cache reads/writes, cost) are parsed and recorded per phase.

```mermaid
sequenceDiagram
participant W as "worker.js"
participant C as "Claude Code"
participant M as "memory.js"
participant R as "route.js"
W->>R : route({kind, text, affectedFiles})
R-->>W : {model, tier, reason}
W->>M : activeRules({kinds, projects, files})
M-->>W : rules block
W->>C : spawn -p with rules file and prompt
C-->>W : JSON result + usage
W->>W : parseResult() and recordUsage()
```

**Diagram sources**
- [worker.js:116-148](file://.agent/tools/worker.js#L116-L148)
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)
- [memory.js:137-156](file://.agent/tools/memory.js#L137-L156)

**Section sources**
- [worker.js:116-148](file://.agent/tools/worker.js#L116-L148)
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)
- [memory.js:137-156](file://.agent/tools/memory.js#L137-L156)

### Escalation Mechanism
- When a build attempt fails, the worker escalates to the next stronger model once and retries.
- If a quality gate fails, the worker attempts a repair with the escalated model and re-runs the test.
- Routing decisions consider critical topics, complexity, scope, affected file count, and prior failures.

```mermaid
flowchart TD
A["Task run"] --> B{"Exit code 0?"}
B --> |Yes| C["Proceed"]
B --> |No| D{"Can escalate?"}
D --> |Yes| E["Switch to next model"]
E --> F["Retry once"]
F --> B
D --> |No| G["Fail task"]
```

**Diagram sources**
- [worker.js:337-346](file://.agent/tools/worker.js#L337-L346)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)

**Section sources**
- [worker.js:337-346](file://.agent/tools/worker.js#L337-L346)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)

### Quality Gate Testing
- Optional quality gate runs either `npm-test` or `node-test` based on the request’s `taskCheck` field.
- Output is captured and logged; on failure, the worker logs a lesson and may attempt a repair with escalation.

```mermaid
flowchart TD
A["Build succeeded"] --> B{"taskCheck set?"}
B --> |No| C["Skip"]
B --> |Yes| D["Run npm-test or node-test"]
D --> E{"Exit code 0?"}
E --> |Yes| F["Continue"]
E --> |No| G["Log check output<br/>Record lesson<br/>Try repair with escalated model"]
G --> H{"Repair succeeded?"}
H --> |Yes| I["Re-run check"]
H --> |No| J["Fail task"]
```

**Diagram sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [worker.js:347-369](file://.agent/tools/worker.js#L347-L369)

**Section sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [worker.js:347-369](file://.agent/tools/worker.js#L347-L369)

### Monitoring Event System
- The worker emits structured events for request start, task start/completion/failure, quality gate outcomes, and review phases.
- Events include timestamp, request ID, task ID, model, phase, and detail, and are appended to a JSONL file.

```mermaid
flowchart TD
A["Phase change"] --> B["Build monitorEvent()"]
B --> C["Append JSONL line"]
C --> D["Handle write errors gracefully"]
```

**Diagram sources**
- [worker.js:44-52](file://.agent/tools/worker.js#L44-L52)

**Section sources**
- [worker.js:44-52](file://.agent/tools/worker.js#L44-L52)

### Learning Memory and Distillation
- Blocking reviews and failed checks generate lessons; repeated lessons can become proposals for user-approved rules.
- Rules are signed with a key outside the project and filtered to prevent bypassing approvals, tests, or hooks.
- The distiller extracts lessons from review text and diffs, and marks confirmed fixes after successful finishes.

```mermaid
flowchart TD
A["Blocking review or failed check"] --> B["Distill lessons"]
B --> C["Normalize and validate items"]
C --> D["Record lessons.jsonl"]
D --> E{"Occurrences >= threshold?"}
E --> |Yes| F["Propose rule for approval"]
E --> |No| G["Wait for repetition"]
F --> H["User approves in control panel"]
```

**Diagram sources**
- [memory-distiller.js:25-91](file://.agent/tools/memory-distiller.js#L25-L91)
- [memory.js:43-65](file://.agent/tools/memory.js#L43-L65)
- [memory.js:160-187](file://.agent/tools/memory.js#L160-L187)

**Section sources**
- [memory-distiller.js:25-91](file://.agent/tools/memory-distiller.js#L25-L91)
- [memory.js:43-65](file://.agent/tools/memory.js#L43-L65)
- [memory.js:160-187](file://.agent/tools/memory.js#L160-L187)

### Parallel Build and Worktree Isolation
- Parallel builds require an approved hashed DAG and a clean repository.
- Tasks execute in isolated worktrees per wave; changes are verified against declared affected files before cherry-picking into a staging branch.
- The main project branch is never touched during parallel execution.

```mermaid
flowchart TD
A["Approved DAG + clean repo"] --> B["Create staging worktree"]
B --> C["Preview waves"]
C --> D["For each wave: create per-task worktrees"]
D --> E["Execute tasks asynchronously"]
E --> F["Guard: verify only affected files changed"]
F --> G{"All tasks in wave pass?"}
G --> |Yes| H["Cherry-pick into staging"]
G --> |No| I["Abort wave and reset staging"]
H --> J["Publish agent/<id> branch"]
```

**Diagram sources**
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-41](file://.agent/tools/isolated-worktree-manager.js#L19-L41)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)

**Section sources**
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-41](file://.agent/tools/isolated-worktree-manager.js#L19-L41)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)

### Command Usage Examples
- Plan tasks for an awaiting approval request:
  - `node .agent/tools/worker.js plan-tasks <id>`
- Preview schedule for a DAG:
  - `node .agent/tools/worker.js preview-schedule <id>`
- Build the first approved request:
  - `node .agent/tools/worker.js run-once`
- Review a built request:
  - `node .agent/tools/worker.js review <id>`
- Finish a reviewed request:
  - `node .agent/tools/worker.js finish <id>`
- List and manage requests:
  - `node .agent/tools/requests.js list | all | watch | plan <id> <folder> | done <id> "<result>" | reject <id> "<reason>"`

**Section sources**
- [worker.js:539-569](file://.agent/tools/worker.js#L539-L569)
- [requests.js:107-125](file://.agent/tools/requests.js#L107-L125)

### Error Handling Patterns
- Path validation: task plan paths must be relative, safe, and resolve inside the project; hashes are verified after approval.
- Hash verification: DAG plans are compared against stored hashes to prevent tampering.
- Restriction against pushing or merging: the worker never performs push, merge, or reset operations; merging is manual.
- Review size limit: diffs exceeding the configured limit are rejected to keep reviews tractable.
- Post-review drift protection: finish refuses to commit if files changed after the review snapshot.

```mermaid
flowchart TD
A["Input received"] --> B["Validate path and hash"]
B --> C{"Valid?"}
C --> |No| D["Fail with clear error"]
C --> |Yes| E["Proceed"]
E --> F["Enforce no push/merge/reset"]
F --> G["Limit diff size"]
G --> H["Protect post-review tree"]
```

**Diagram sources**
- [worker.js:251-262](file://.agent/tools/worker.js#L251-L262)
- [worker.js:294-314](file://.agent/tools/worker.js#L294-L314)
- [worker.js:480-498](file://.agent/tools/worker.js#L480-L498)
- [worker.js:518-526](file://.agent/tools/worker.js#L518-L526)

**Section sources**
- [worker.js:251-262](file://.agent/tools/worker.js#L251-L262)
- [worker.js:294-314](file://.agent/tools/worker.js#L294-L314)
- [worker.js:480-498](file://.agent/tools/worker.js#L480-L498)
- [worker.js:518-526](file://.agent/tools/worker.js#L518-L526)

## Dependency Analysis
The worker composes several modules with clear responsibilities and minimal coupling.

```mermaid
graph LR
W["worker.js"] --> TD["task-decomposer.js"]
W --> TP["task-planner.js"]
W --> RT["route.js"]
W --> MS["memory.js"]
W --> MD["memory-distiller.js"]
W --> SS["safe-scheduler.js"]
W --> REQ["requests.js"]
W --> SPI["staged-parallel-integration.js"]
SPI --> WT["isolated-worktree-manager.js"]
SPI --> WG["worktree-file-guard.js"]
SPI --> AC["async-claude-runner.js"]
```

**Diagram sources**
- [worker.js:22-30](file://.agent/tools/worker.js#L22-L30)
- [staged-parallel-integration.js:7-10](file://.agent/tools/staged-parallel-integration.js#L7-L10)

**Section sources**
- [worker.js:22-30](file://.agent/tools/worker.js#L22-L30)
- [staged-parallel-integration.js:7-10](file://.agent/tools/staged-parallel-integration.js#L7-L10)

## Performance Considerations
- Sequential builds avoid concurrency risks and simplify debugging; use DAG plans to split large work into smaller tasks.
- Model routing prefers cheaper models for simple tasks and escalates only when necessary.
- Quality gates run with bounded timeouts and buffers to prevent hangs.
- Parallel builds isolate worktrees and limit concurrency per wave; they require Node 18+ and a clean repository.
- Monitoring events are appended to a file and tolerate write failures without breaking the workflow.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Missing project folder: ensure the request’s folder exists and is accessible.
- Invalid or unsafe task plan path: confirm the path is relative, within the project, and matches the expected format.
- Task plan hash mismatch: regenerate and reapprove the plan after changes.
- Repository not clean: commit or stash local changes before starting parallel builds.
- Diff too large: split changes into smaller tasks to stay under the review limit.
- Post-review drift: re-run review to refresh the reviewed tree snapshot before finishing.
- Quality gate failure: inspect the generated log, fix the failing test, and retry; the worker may auto-repair once with escalation.

**Section sources**
- [worker.js:271-285](file://.agent/tools/worker.js#L271-L285)
- [worker.js:294-314](file://.agent/tools/worker.js#L294-L314)
- [worker.js:480-498](file://.agent/tools/worker.js#L480-L498)
- [worker.js:518-526](file://.agent/tools/worker.js#L518-L526)
- [worker.js:347-369](file://.agent/tools/worker.js#L347-L369)

## Conclusion
The MySubAgent worker system provides a secure, auditable, and human-controlled workflow for executing project requests. It isolates work on dedicated branches, supports optional DAG-driven task decomposition, applies quality gates, escalates models intelligently, and records comprehensive monitoring events. Security measures such as path validation, hash verification, and strict restrictions against automatic push or merge ensure that changes remain under operator control until explicitly reviewed and committed.

[No sources needed since this section summarizes without analyzing specific files]