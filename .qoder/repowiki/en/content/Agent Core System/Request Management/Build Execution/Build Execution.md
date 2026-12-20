# Build Execution

<cite>
**Referenced Files in This Document**
- [worker.js](file://.agent/tools/worker.js)
- [route.js](file://.agent/tools/route.js)
- [task-decomposer.js](file://.agent/tools/task-decomposer.js)
- [task-planner.js](file://.agent/tools/task-planner.js)
- [safe-scheduler.js](file://.agent/tools/safe-scheduler.js)
- [memory.js](file://.agent/tools/memory.js)
- [isolated-worktree-manager.js](file://.agent/tools/isolated-worktree-manager.js)
- [staged-parallel-integration.js](file://.agent/tools/staged-parallel-integration.js)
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
This document explains the Build Execution system centered on the `runOnce` command. The command executes approved requests on isolated Git branches, runs sequential or parallel build steps, routes each step to an appropriate Claude model, enforces a quality gate, and escalates when builds fail. It also documents prompt construction for project versus update requests, injection of approved learning rules, token usage tracking, monitoring events, and the optional parallel build with worktree isolation.

## Project Structure
The build execution logic lives primarily in the worker tool and its supporting modules:
- Worker orchestration, Git operations, Claude integration, and status transitions are implemented in the worker module.
- Model routing and escalation live in the routing module.
- Task planning, validation, and DAG handling are provided by task decomposition and planner modules.
- Safe scheduling provides conservative wave planning without executing tasks.
- Memory supplies approved learning rules and lesson tracking.
- Parallel staging uses isolated worktrees and a staged integration engine.

```mermaid
graph TB
subgraph "Build Orchestration"
W["worker.js"]
end
subgraph "Model Routing"
R["route.js"]
end
subgraph "Task Planning"
TD["task-decomposer.js"]
TP["task-planner.js"]
SS["safe-scheduler.js"]
end
subgraph "Learning Memory"
M["memory.js"]
end
subgraph "Parallel Staging"
SWI["staged-parallel-integration.js"]
IWM["isolated-worktree-manager.js"]
end
W --> R
W --> TD
W --> TP
W --> SS
W --> M
W --> SWI
SWI --> IWM
SWI --> TD
SWI --> SS
```

**Diagram sources**
- [worker.js:22-35](file://.agent/tools/worker.js#L22-L35)
- [route.js:18-24](file://.agent/tools/route.js#L18-L24)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)
- [task-planner.js:1-19](file://.agent/tools/task-planner.js#L1-L19)
- [safe-scheduler.js:11-45](file://.agent/tools/safe-scheduler.js#L11-L45)
- [memory.js:137-156](file://.agent/tools/memory.js#L137-L156)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)

**Section sources**
- [worker.js:1-35](file://.agent/tools/worker.js#L1-L35)
- [route.js:1-24](file://.agent/tools/route.js#L1-L24)
- [task-decomposer.js:1-36](file://.agent/tools/task-decomposer.js#L1-L36)
- [task-planner.js:1-19](file://.agent/tools/task-planner.js#L1-L19)
- [safe-scheduler.js:1-45](file://.agent/tools/safe-scheduler.js#L1-L45)
- [memory.js:1-25](file://.agent/tools/memory.js#L1-L25)
- [staged-parallel-integration.js:1-15](file://.agent/tools/staged-parallel-integration.js#L1-L15)
- [isolated-worktree-manager.js:1-18](file://.agent/tools/isolated-worktree-manager.js#L1-L18)

## Core Components
- runOnce: Selects the first approved request, ensures a repository exists, creates or checks out an isolated branch named agent/<id>, and executes either a single build or a validated DAG of tasks sequentially.
- buildTask: Builds a concise prompt tailored to project or update requests, pointing to the plan file and procedure skill.
- rulesFor: Injects approved learning rules relevant to the current request kind, project folder, and affected files.
- Quality gate: Runs an operator-selected test runner (npm-test or node-test) after successful steps when configured.
- Escalation: On failure, retries with the next stronger model; if tests fail, attempts repair using an escalated model.
- Monitoring and token tracking: Records per-run events and token usage for transparency and cost analysis.
- Parallel build: An opt-in flow that stages independent tasks in isolated worktrees, validates changes, and publishes a staging branch for review.

**Section sources**
- [worker.js:150-176](file://.agent/tools/worker.js#L150-L176)
- [worker.js:236-247](file://.agent/tools/worker.js#L236-L247)
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [worker.js:387-451](file://.agent/tools/worker.js#L387-L451)

## Architecture Overview
The build pipeline integrates Git isolation, model routing, task planning, memory-based rule injection, quality gates, and monitoring.

```mermaid
sequenceDiagram
participant Operator as "Operator"
participant Worker as "worker.js"
participant Git as "Git"
participant Route as "route.js"
participant Claude as "Claude CLI"
participant Memory as "memory.js"
participant Scheduler as "safe-scheduler.js"
participant Tasks as "task-decomposer.js"
Operator->>Worker : run-once
Worker->>Worker : readRequests()
Worker->>Git : ensureRepo(folder)
Worker->>Git : create or checkout agent/<id>
Worker->>Worker : load steps (DAG or single)
loop For each step
Worker->>Route : route({kind : 'build', text, affectedFiles})
Route-->>Worker : {model, tier, reason}
Worker->>Memory : activeRules({kinds, projects, files})
Memory-->>Worker : approved rules block
Worker->>Claude : runClaude(prompt + rules, model)
alt Step failed
Worker->>Route : escalate(model)
Worker->>Claude : retry with escalated model
end
Worker->>Scheduler : preview(steps) when needed
Worker->>Tasks : validate/load(steps)
Worker->>Worker : taskCheck(folder, request) if enabled
Worker->>Worker : recordUsage(id, phase, model, usage)
Worker->>Worker : monitorEvent(...)
end
Worker->>Worker : update(request.status = 'built')
```

**Diagram sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)
- [memory.js:137-156](file://.agent/tools/memory.js#L137-L156)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)
- [safe-scheduler.js:11-45](file://.agent/tools/safe-scheduler.js#L11-L45)

## Detailed Component Analysis

### runOnce Command Flow
- Finds the first approved project or update request.
- Ensures the project folder is a Git repository with at least one commit.
- Creates or switches to an isolated branch agent/<id>.
- Loads an optional approved DAG; otherwise treats the request as a single build step.
- Routes each step to a model, constructs prompts, injects rules, runs Claude, records usage, monitors events, and applies the quality gate when configured.
- Retries once with an escalated model on failure.
- Updates request status from approved to running, then built upon success.

```mermaid
flowchart TD
Start(["runOnce entry"]) --> Find["Find first approved request"]
Find --> Exists{"Request found?"}
Exists --> |No| EndNoop["Exit: nothing approved"]
Exists --> |Yes| EnsureRepo["Ensure repo and base commit"]
EnsureRepo --> Branch["Create or checkout agent/<id>"]
Branch --> LoadSteps{"Has approved DAG?"}
LoadSteps --> |Yes| ValidateDAG["Validate and load DAG"]
LoadSteps --> |No| SingleStep["Single build step"]
ValidateDAG --> Loop["Sequential step loop"]
SingleStep --> Loop
Loop --> Route["Route model for step"]
Route --> Prompt["Construct prompt + rules"]
Prompt --> Run["Run Claude in print mode"]
Run --> Success{"Exit code 0?"}
Success --> |No| Escalate["Escalate model and retry once"]
Escalate --> RetrySuccess{"Retry succeeded?"}
RetrySuccess --> |No| Fail["Mark failed and exit"]
RetrySuccess --> |Yes| Gate{"Quality gate enabled?"}
Success --> |Yes| Gate
Gate --> |Yes| Test["Run npm-test or node-test"]
Test --> TestPass{"Tests pass?"}
TestPass --> |No| Repair["Attempt repair with escalated model"]
Repair --> ReTest["Re-run tests"]
ReTest --> NextStep["Proceed or mark failed"]
TestPass --> |Yes| NextStep
Gate --> |No| NextStep
NextStep --> More{"More steps?"}
More --> |Yes| Loop
More --> |No| Built["Update status to built"]
Built --> End(["Done"])
```

**Diagram sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)

**Section sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)

### buildTask Function
- Generates a minimal prompt containing only what changes between runs.
- For updates, points to UPDATES/<id>.md and instructs preserving existing working code.
- For projects, points to PLAN.md and instructs building the described project.
- Includes the request identifier and the procedure skill path.

```mermaid
flowchart TD
Entry(["buildTask(request, folder)"]) --> Kind{"request.kind == 'update'?"}
Kind --> |Yes| UpdatePlan["Use UPDATES/<id>.md"]
Kind --> |No| ProjectPlan["Use PLAN.md"]
UpdatePlan --> Skill["Resolve procedure skill path"]
ProjectPlan --> Skill
Skill --> Compose["Compose prompt lines"]
Compose --> Return(["Return prompt string"])
```

**Diagram sources**
- [worker.js:150-166](file://.agent/tools/worker.js#L150-L166)

**Section sources**
- [worker.js:150-166](file://.agent/tools/worker.js#L150-L166)

### rulesFor Function
- Reads approved learning rules scoped to the request kind, project folder, and affected files.
- Returns a compact rules block appended to the prompt so cached prefixes remain stable.
- Ignores failures in rule resolution to keep the workflow resilient.

```mermaid
flowchart TD
Entry(["rulesFor(request, folder, step)"]) --> Affected["Collect affectedFiles"]
Affected --> Active["activeRules({kinds, projects, files, filesUnknown})"]
Active --> Block{"Rules present?"}
Block --> |Yes| Append["Append rules block to prompt"]
Block --> |No| Skip["Skip appending"]
Append --> Return(["Return rules suffix"])
Skip --> Return
```

**Diagram sources**
- [worker.js:168-176](file://.agent/tools/worker.js#L168-L176)
- [memory.js:137-156](file://.agent/tools/memory.js#L137-L156)

**Section sources**
- [worker.js:168-176](file://.agent/tools/worker.js#L168-L176)
- [memory.js:137-156](file://.agent/tools/memory.js#L137-L156)

### Quality Gate System
- Optional and operator-selected via request.taskCheck.
- Supported runners:
  - npm-test: runs npm test with band-limited execution.
  - node-test: runs Node’s built-in test runner.
- On failure, logs output, learns from the failure, and optionally repairs using an escalated model before retesting.

```mermaid
flowchart TD
Start(["taskCheck(folder, request)"]) --> Enabled{"request.taskCheck set?"}
Enabled --> |No| Skipped["Return skipped"]
Enabled --> |Yes| Resolve["Resolve runner command"]
Resolve --> Unsupported{"Runner supported?"}
Unsupported --> |No| Error["Return unsupported error"]
Unsupported --> |Yes| Run["Spawn test process"]
Run --> ExitCode{"Exit code 0?"}
ExitCode --> |Yes| Pass["Return success"]
ExitCode --> |No| Fail["Return failure with output"]
```

**Diagram sources**
- [worker.js:236-247](file://.agent/tools/worker.js#L236-L247)

**Section sources**
- [worker.js:236-247](file://.agent/tools/worker.js#L236-L247)

### Git Operations and Branch Isolation
- Ensures a repository exists and has a base commit.
- Creates or checks out agent/<id> for each request.
- Tracks baseBranch and branch fields in request state.
- Prevents pushing, merging, or resetting during build; these actions are left to operators after review.

```mermaid
flowchart TD
Start(["ensureRepo(folder)"]) --> HasGit{"Has .git?"}
HasGit --> |No| Init["git init"]
HasGit --> |Yes| CheckHead{"HEAD exists?"}
Init --> CheckHead
CheckHead --> |No| AddAll["git add -A"]
AddAll --> Commit["git commit --allow-empty"]
CheckHead --> |Yes| Done(["Repository ready"])
Commit --> Done
```

**Diagram sources**
- [worker.js:56-72](file://.agent/tools/worker.js#L56-L72)

**Section sources**
- [worker.js:56-72](file://.agent/tools/worker.js#L56-L72)
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)

### Claude Code Integration with Print Mode
- Invokes Claude in print mode with permission-mode plan or acceptEdits depending on readonly context.
- Appends fixed build rules via an appended system prompt file.
- Captures stdout/stderr into a log file and parses JSON result for text, error flag, and token usage.

```mermaid
sequenceDiagram
participant Worker as "worker.js"
participant Claude as "Claude CLI"
participant FS as "Filesystem"
Worker->>Claude : spawnSync('-p', '--permission-mode', '--model', '--output-format', 'json', '--append-system-prompt-file')
Claude-->>Worker : stdout JSON + stderr
Worker->>FS : write log file
Worker->>Worker : parseResult(stdout)
Worker-->>Worker : {text, isError, usage}
```

**Diagram sources**
- [worker.js:114-136](file://.agent/tools/worker.js#L114-L136)

**Section sources**
- [worker.js:114-136](file://.agent/tools/worker.js#L114-L136)

### Token Usage Tracking
- Parses Claude’s JSON response to extract input, output, cache reads/writes, and cost.
- Appends per-phase usage entries to the request, enabling panel visibility into real costs and cache share.

```mermaid
flowchart TD
Start(["recordUsage(id, phase, model, usage)"]) --> HasUsage{"usage present?"}
HasUsage --> |No| End(["Return"])
HasUsage --> |Yes| ReadList["Read request.usage list"]
ReadList --> Push["Push new usage entry"]
Push --> Update["update(id, {usage})"]
Update --> End
```

**Diagram sources**
- [worker.js:138-148](file://.agent/tools/worker.js#L138-L148)

**Section sources**
- [worker.js:138-148](file://.agent/tools/worker.js#L138-L148)

### Monitoring Events
- Writes structured JSONL events including timestamp, requestId, taskId, model, phase, detail, and runId.
- Emits lifecycle events such as request.started, task.started, execution.started, task.completed, execution.completed, quality.failed, and request.built.

```mermaid
flowchart TD
Start(["monitorEvent(id, task, model, phase, detail)"]) --> EnsureDir["Ensure STATE directory"]
EnsureDir --> Append["Append JSONL line"]
Append --> Catch{"Error?"}
Catch --> |Yes| LogErr["Log error and continue"]
Catch --> |No| Done(["Event recorded"])
```

**Diagram sources**
- [worker.js:44-52](file://.agent/tools/worker.js#L44-L52)

**Section sources**
- [worker.js:44-52](file://.agent/tools/worker.js#L44-L52)

### Model Routing and Escalation
- Chooses models based on task difficulty, affected files, and critical topics.
- Planning and review always use the strongest model.
- Escalation moves one step up the ladder; Opus remains at the top.

```mermaid
flowchart TD
Start(["route(task)"]) --> Kind{"kind == 'plan' or 'review'?"}
Kind --> |Yes| Strongest["Return opus"]
Kind --> |No| Score["score(task)"]
Score --> Tier{"Points <= 1?"}
Tier --> |Yes| Haiku["Return haiku"]
Tier --> |No| Tier2{"Points <= 3?"}
Tier2 --> |Yes| Sonnet["Return sonnet"]
Tier2 --> |No| Opus["Return opus"]
```

**Diagram sources**
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)

**Section sources**
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)

### Sequential Task Execution and DAG Handling
- If an approved DAG exists, loads and validates it; otherwise falls back to a single build step.
- Executes steps sequentially, recording completion and updating routing decisions.

```mermaid
flowchart TD
Start(["runOnce step loop"]) --> Steps{"steps defined?"}
Steps --> |Yes| Load["TASKS.load(taskFile)"]
Steps --> |No| Single["Single step from request.text"]
Load --> Execute["Execute step with model and rules"]
Single --> Execute
Execute --> Record["Record usage and monitor events"]
Record --> Complete["Mark step completed"]
Complete --> Next["Next step or finish"]
```

**Diagram sources**
- [worker.js:291-384](file://.agent/tools/worker.js#L291-L384)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)

**Section sources**
- [worker.js:291-384](file://.agent/tools/worker.js#L291-L384)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)

### Parallel Build System with Worktree Isolation
- Opt-in command requiring Node 18+, an approved request with a hashed DAG, and a clean repository.
- Validates task IDs, affected files, and plan hash.
- Uses staged-parallel-integration to schedule waves, create isolated worktrees, execute tasks concurrently, guard unauthorized changes, and cherry-pick completed waves into a staging branch.
- Publishes a staging branch for review; does not merge automatically.

```mermaid
sequenceDiagram
participant Operator as "Operator"
participant Worker as "worker.js"
participant Integration as "staged-parallel-integration.js"
participant Guard as "worktree-file-guard.js"
participant Worktree as "isolated-worktree-manager.js"
participant Git as "Git"
Operator->>Worker : parallel-build <id>
Worker->>Worker : validate request, plan hash, repository
Worker->>Integration : run(plan, options)
Integration->>Worktree : create staging worktree
loop Waves
Integration->>Worktree : create task worktrees
Integration->>Worker : execute(task, dir)
Worker->>Guard : check(dir, affectedFiles, repository)
Guard-->>Worker : ok/unauthorized
Worker->>Git : add, diff, commit
Integration->>Git : cherry-pick into staging
end
Integration-->>Worker : {stagingBranch, completed}
Worker->>Worker : publish branch and update status
```

**Diagram sources**
- [worker.js:387-451](file://.agent/tools/worker.js#L387-L451)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)

**Section sources**
- [worker.js:387-451](file://.agent/tools/worker.js#L387-L451)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)

### Status Transitions and Review Flow
- Transition from approved to running during branch creation.
- Transition to built after all steps succeed and quality gates pass.
- Review requires a built or reviewed request; computes diff, routes to a review model, writes verdict, and records usage.
- Finish refuses to commit if files changed after review or if the branch is not agent/<id>; marks done without merging.

```mermaid
stateDiagram-v2
[*] --> Approved
Approved --> Running : "runOnce starts"
Running --> Built : "all steps pass"
Built --> Reviewed : "review passes"
Reviewed --> Done : "finish OK"
Running --> Failed : "step fails"
Built --> Failed : "quality gate fails and repair fails"
Failed --> [*]
Done --> [*]
```

**Diagram sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [worker.js:453-533](file://.agent/tools/worker.js#L453-L533)

**Section sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [worker.js:453-533](file://.agent/tools/worker.js#L453-L533)

## Dependency Analysis
- Worker depends on routing for model selection, task decomposition for DAG validation, safe scheduler for preview-only planning, memory for approved rules, and parallel integration for staged worktrees.
- Parallel integration depends on task decomposition, safe scheduler, worktree guard, and isolated worktree manager.
- Memory provides rule matching and lesson tracking used by both sequential and parallel flows.

```mermaid
graph LR
Worker["worker.js"] --> Route["route.js"]
Worker --> Tasks["task-decomposer.js"]
Worker --> Planner["task-planner.js"]
Worker --> Scheduler["safe-scheduler.js"]
Worker --> Memory["memory.js"]
Worker --> Parallel["staged-parallel-integration.js"]
Parallel --> Tasks
Parallel --> Scheduler
Parallel --> Guard["worktree-file-guard.js"]
Parallel --> Worktree["isolated-worktree-manager.js"]
```

**Diagram sources**
- [worker.js:22-35](file://.agent/tools/worker.js#L22-L35)
- [staged-parallel-integration.js:7-10](file://.agent/tools/staged-parallel-integration.js#L7-L10)

**Section sources**
- [worker.js:22-35](file://.agent/tools/worker.js#L22-L35)
- [staged-parallel-integration.js:7-10](file://.agent/tools/staged-parallel-integration.js#L7-L10)

## Performance Considerations
- Use the cheapest capable model for routine tasks; escalate only on failure to balance speed and reliability.
- Keep affectedFiles precise to reduce scope and improve routing accuracy.
- Enable quality gates selectively; heavy test suites can slow the pipeline.
- Prefer smaller, well-scoped tasks in DAGs to maximize parallel efficiency where applicable.
- Monitor token usage to identify expensive phases and optimize prompts or model choices.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Missing project folder: runOnce marks the request failed and exits; verify the folder exists and is accessible.
- Invalid task plan path or hash mismatch: ensure the plan file is within the project and unchanged after approval.
- Quality gate failure: inspect the generated check log, learn from the failure, and allow repair with an escalated model.
- Review diff too large: split changes into smaller tasks to stay under the review limit.
- Parallel build prerequisites: ensure Node 18+, clean repository, valid task IDs, safe affectedFiles, and a hashed DAG.

**Section sources**
- [worker.js:271-289](file://.agent/tools/worker.js#L271-L289)
- [worker.js:291-314](file://.agent/tools/worker.js#L291-L314)
- [worker.js:347-369](file://.agent/tools/worker.js#L347-L369)
- [worker.js:453-498](file://.agent/tools/worker.js#L453-L498)
- [worker.js:387-451](file://.agent/tools/worker.js#L387-L451)

## Conclusion
The Build Execution system provides a secure, auditable pipeline for turning approved requests into isolated Git branches with deterministic model routing, robust error handling, and optional parallel staging. It balances cost and quality through model selection, learning rules, and quality gates, while maintaining clear status transitions and comprehensive monitoring. Operators retain control over review and merge, ensuring safety and traceability throughout the build lifecycle.

[No sources needed since this section summarizes without analyzing specific files]