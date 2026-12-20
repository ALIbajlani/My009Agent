# Sequential Build Execution

<cite>
**Referenced Files in This Document**
- [worker.js](file://.agent/tools/worker.js)
- [task-decomposer.js](file://.agent/tools/task-decomposer.js)
- [route.js](file://.agent/tools/route.js)
- [memory.js](file://.agent/tools/memory.js)
- [memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [task-planner.js](file://.agent/tools/task-planner.js)
- [routing.test.js](file://.agent/ui/test/routing.test.js)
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
This document explains the Sequential Build Execution system centered on the runOnce function. It executes approved project or update requests sequentially on isolated Git branches, supports optional DAG-based task planning with model routing per step, and includes an escalation mechanism when builds fail. The quality gate can run npm-test or node-test to validate changes before marking a request built. The documentation covers branch creation, prompt construction for project versus update requests, injection of approved learning rules, token usage tracking, monitoring events, and the transition from approved to built status. Practical examples illustrate the sequential flow, error handling, retry logic, and the relationship between task plans and individual steps.

## Project Structure
The sequential build pipeline is implemented primarily by the worker script and supporting modules:
- Worker orchestrates Git operations, Claude Code execution, model routing, quality gates, memory integration, and state updates.
- Task decomposition validates and orders DAG tasks.
- Routing selects models based on difficulty and file scope.
- Memory provides approved rules and lesson-driven behavior.
- Distiller turns failures into lessons and proposals.
- Planner generates and parses draft DAGs.

```mermaid
graph TB
A["worker.js<br/>runOnce()"] --> B["Git operations<br/>ensureRepo(), currentBranch(), git()"]
A --> C["Claude Code runner<br/>runClaude()"]
A --> D["Model router<br/>route.route(), route.escalate()"]
A --> E["Task planner & decomposer<br/>task-planner.js, task-decomposer.js"]
A --> F["Quality gate<br/>taskCheck()"]
A --> G["Memory<br/>memory.js rulesFor()"]
A --> H["Distiller<br/>memory-distiller.js"]
A --> I["State updates<br/>update(), monitorEvent()"]
```

**Diagram sources**
- [worker.js:56-85](file://.agent/tools/worker.js#L56-L85)
- [worker.js:116-148](file://.agent/tools/worker.js#L116-L148)
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)
- [memory.js:138-156](file://.agent/tools/memory.js#L138-L156)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

**Section sources**
- [worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [task-planner.js:1-19](file://.agent/tools/task-planner.js#L1-L19)

## Core Components
- runOnce: Finds the first approved project/update request, ensures a repository, creates or checks out agent/<id>, loads an optional approved DAG, and executes steps sequentially.
- buildTask: Builds prompts for non-DAG builds distinguishing project versus update kinds.
- rulesFor: Injects approved learning rules scoped to kind, project, and affected files.
- taskCheck: Runs operator-selected test runners (npm-test, node-test).
- Model routing: Chooses cheapest capable model; escalates on failure.
- Monitoring and usage: Records events and token usage per phase.
- State transitions: Moves from approved to running, then to built or failed, with detailed logs and completedTasks.

**Section sources**
- [worker.js:150-176](file://.agent/tools/worker.js#L150-L176)
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)
- [memory.js:138-156](file://.agent/tools/memory.js#L138-L156)

## Architecture Overview
The sequential build pipeline integrates Git isolation, model routing, optional DAG planning, quality gating, and memory-driven rule injection.

```mermaid
sequenceDiagram
participant Operator as "Operator"
participant Worker as "worker.runOnce()"
participant Git as "Git"
participant Router as "route.js"
participant Claude as "Claude Code"
participant Gate as "taskCheck()"
participant Memory as "memory.js"
participant Distill as "memory-distiller.js"
Operator->>Worker : "node .agent/tools/worker.js run-once"
Worker->>Worker : "Find approved request"
Worker->>Git : "ensureRepo(), checkout agent/<id>"
Worker->>Worker : "Load optional DAG (task-decomposer)"
loop For each step
Worker->>Router : "route({kind : 'build', text, affectedFiles})"
Router-->>Worker : "{model, tier, reason}"
Worker->>Memory : "rulesFor(request,folder,step)"
Memory-->>Worker : "approved rules block"
Worker->>Claude : "runClaude(prompt + rules, print mode)"
Claude-->>Worker : "exit code, usage"
alt Failure and escalation possible
Worker->>Router : "escalate(model)"
Worker->>Claude : "retry with stronger model"
end
opt Quality gate enabled
Worker->>Gate : "npm-test or node-test"
Gate-->>Worker : "code, output"
alt Test fails
Worker->>Distill : "checkFailed(...)"
Worker->>Claude : "repair attempt if escalation available"
end
end
Worker->>Worker : "monitorEvent(), recordUsage(), update()"
end
Worker->>Worker : "status='built', log path, completedTasks"
```

**Diagram sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)
- [memory.js:138-156](file://.agent/tools/memory.js#L138-L156)
- [memory-distiller.js:108-128](file://.agent/tools/memory-distiller.js#L108-L128)

## Detailed Component Analysis

### runOnce: Sequential Build Pipeline
- Selects the first approved project/update request.
- Ensures a Git repository exists and initializes one if needed.
- Creates or checks out an isolated branch named agent/<id>.
- Validates and loads an optional approved DAG plan; otherwise falls back to a single build step.
- Iterates through steps:
  - Routes model selection per step using affected files and task text.
  - Builds a prompt via buildTask or DAG-aware subtask instructions.
  - Appends approved rules via rulesFor.
  - Executes Claude Code in print mode with fixed rules appended.
  - Records token usage and emits monitoring events.
  - On failure, escalates once to a stronger model.
  - If a quality gate is configured, runs npm-test or node-test; on failure, records a lesson and attempts repair with escalation.
  - Marks the step completed and accumulates completedTasks.
- After all steps succeed, sets status to built and prints next steps.

```mermaid
flowchart TD
Start(["runOnce entry"]) --> Find["Find approved request"]
Find --> Folder{"Folder exists?"}
Folder --> |No| FailMissing["Update failed, exit"]
Folder --> |Yes| Repo["ensureRepo()"]
Repo --> Branch["Create or checkout agent/<id>"]
Branch --> Plan{"DAG present?"}
Plan --> |Yes| LoadPlan["Validate and load DAG"]
Plan --> |No| SingleStep["Use single build step"]
LoadPlan --> Loop["Iterate steps"]
SingleStep --> Loop
Loop --> Route["Route model for step"]
Route --> Prompt["Build prompt + rulesFor"]
Prompt --> Run["runClaude(print mode)"]
Run --> Success{"Exit code == 0?"}
Success --> |No| Escalate{"Escalation available?"}
Escalate --> |Yes| Retry["Retry with stronger model"]
Escalate --> |No| StepFail["Mark failed, die"]
Retry --> Check{"Quality gate enabled?"}
Success --> |Yes| Check
Check --> |Yes| Gate["Run npm-test or node-test"]
Gate --> GateOk{"Tests pass?"}
GateOk --> |No| Lesson["Record lesson via distiller"]
Lesson --> Repair{"Escalation available?"}
Repair --> |Yes| RepairRun["Repair attempt"]
Repair --> |No| StepFail
RepairRun --> Recheck["Re-run tests"]
Recheck --> StepDone["Mark step completed"]
GateOk --> |Yes| StepDone
StepDone --> NextStep{"More steps?"}
NextStep --> |Yes| Loop
NextStep --> |No| Built["Set status=built, log, completedTasks"]
Built --> End(["Exit"])
StepFail --> End
FailMissing --> End
```

**Diagram sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)
- [memory-distiller.js:108-128](file://.agent/tools/memory-distiller.js#L108-L128)

**Section sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)

### buildTask: Prompt Construction for Project vs Update
- Determines whether the request is an update or a new project.
- Sets plan file paths accordingly (UPDATES/<id>.md for updates, PLAN.md for projects).
- Includes the procedure skill path and user brief.
- Returns a concise prompt that focuses only on changing content, while fixed rules are appended separately.

```mermaid
flowchart TD
BTStart(["buildTask(request, folder)"]) --> Kind{"request.kind"}
Kind --> |update| UpdatePath["Plan: UPDATES/<id>.md"]
Kind --> |project| ProjectPath["Plan: PLAN.md"]
UpdatePath --> Assemble["Assemble prompt lines"]
ProjectPath --> Assemble
Assemble --> Return(["Return prompt string"])
```

**Diagram sources**
- [worker.js:150-166](file://.agent/tools/worker.js#L150-L166)

**Section sources**
- [worker.js:150-166](file://.agent/tools/worker.js#L150-L166)

### rulesFor: Approved Learning Rules Injection
- Reads active rules scoped by request kind, project folder, and affected files.
- Produces a compact rules block appended to the prompt so cached prefixes remain stable.
- Limits rule count and total size to fit within context constraints.

```mermaid
flowchart TD
RFStart(["rulesFor(request, folder, step)"]) --> Scope["Compute scope: kinds, projects, files"]
Scope --> Active["activeRules(ctx)"]
Active --> Block["rulesBlock(rules)"]
Block --> Return(["Append to prompt"])
```

**Diagram sources**
- [worker.js:168-176](file://.agent/tools/worker.js#L168-L176)
- [memory.js:138-156](file://.agent/tools/memory.js#L138-L156)

**Section sources**
- [worker.js:168-176](file://.agent/tools/worker.js#L168-L176)
- [memory.js:138-156](file://.agent/tools/memory.js#L138-L156)

### Quality Gate System: npm-test and node-test
- Supports two operators-selected runners: npm-test and node-test.
- Executes the selected command synchronously with timeouts and buffer limits.
- Writes test output to a dedicated log file under the runs directory.
- On failure, records a lesson via distiller and optionally attempts repair with a stronger model.

```mermaid
flowchart TD
TGStart(["taskCheck(folder, request)"]) --> Enabled{"taskCheck set?"}
Enabled --> |No| Skip["Return skipped"]
Enabled --> |Yes| Select["Select command: npm-test or node-test"]
Select --> Spawn["spawnSync(command, args)"]
Spawn --> Result{"Exit code"}
Result --> |0| Pass["Pass"]
Result --> |non-zero| Fail["Fail, capture output"]
Fail --> Log["Write check log"]
Log --> Lesson["distiller.checkFailed(...)"]
Lesson --> Repair{"Escalation available?"}
Repair --> |Yes| RepairRun["Repair prompt + runClaude"]
Repair --> |No| Stop["Stop"]
RepairRun --> Recheck["Re-run tests"]
Recheck --> Done(["Done"])
```

**Diagram sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [memory-distiller.js:108-128](file://.agent/tools/memory-distiller.js#L108-L128)

**Section sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [memory-distiller.js:108-128](file://.agent/tools/memory-distiller.js#L108-L128)

### Git Operations and Isolated Branches
- ensureRepo initializes a repository and ensures at least one commit exists.
- currentBranch reads the base branch.
- runOnce creates or checks out agent/<id> and updates request state with branch and baseBranch.
- Review and finish commands enforce branch safety and diff integrity.

```mermaid
flowchart TD
GRStart(["Git helpers"]) --> Ensure["ensureRepo(folder)"]
Ensure --> Base["currentBranch(folder)"]
Base --> Switch["git checkout -q (-b) agent/<id>"]
Switch --> Update["update(id, {branch, baseBranch})"]
Update --> Monitor["monitorEvent('request.started')"]
```

**Diagram sources**
- [worker.js:56-85](file://.agent/tools/worker.js#L56-L85)
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)

**Section sources**
- [worker.js:56-85](file://.agent/tools/worker.js#L56-L85)
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)

### Claude Code Integration with Print Mode
- runClaude invokes Claude Code with print mode and permission-mode set appropriately.
- Fixed rules are appended via --append-system-prompt-file.
- Output is captured, parsed for JSON result including usage tokens, and written to a log file.
- Errors reported by Claude are mapped to non-zero exit codes.

```mermaid
flowchart TD
RCStart(["runClaude(prompt, cwd, logFile, model, rulesFile)"]) --> Args["Build args: -p, permission-mode, model, output-format json, append-system-prompt-file"]
Args --> Spawn["spawnSync(CLAUDE_BIN, args)"]
Spawn --> Capture["Capture stdout/stderr/error"]
Capture --> Parse["parseResult(stdout)"]
Parse --> WriteLog["Write log file"]
WriteLog --> Return(["{code, stdout, usage}"])
```

**Diagram sources**
- [worker.js:116-136](file://.agent/tools/worker.js#L116-L136)

**Section sources**
- [worker.js:116-136](file://.agent/tools/worker.js#L116-L136)

### Token Usage Tracking
- parseResult extracts input/output tokens, cache read/write tokens, and cost.
- recordUsage appends per-phase usage entries to the request’s usage array.
- Usage is persisted via update and visible in the control panel.

```mermaid
flowchart TD
TUStart(["recordUsage(id, phase, model, usage)"]) --> Exists{"usage provided?"}
Exists --> |No| Exit(["Return"])
Exists --> |Yes| Append["Append usage entry"]
Append --> Persist["update(id, {usage})"]
Persist --> Done(["Done"])
```

**Diagram sources**
- [worker.js:93-112](file://.agent/tools/worker.js#L93-L112)
- [worker.js:138-148](file://.agent/tools/worker.js#L138-L148)

**Section sources**
- [worker.js:93-112](file://.agent/tools/worker.js#L93-L112)
- [worker.js:138-148](file://.agent/tools/worker.js#L138-L148)

### Monitoring Events
- monitorEvent writes structured JSON lines to worker-monitor.jsonl with timestamp, requestId, taskId, model, phase, detail, and runId.
- Events include request.started, task.started, execution.started, task.completed, execution.completed, task.retry, quality.failed, task.failed, execution.failed, request.built.

```mermaid
flowchart TD
MEStart(["monitorEvent(id, task, model, phase, detail)"]) --> EnsureDir["Ensure state directory"]
EnsureDir --> Append["Append JSON line to worker-monitor.jsonl"]
Append --> Done(["Done"])
```

**Diagram sources**
- [worker.js:44-52](file://.agent/tools/worker.js#L44-L52)

**Section sources**
- [worker.js:44-52](file://.agent/tools/worker.js#L44-L52)

### Transition from 'approved' to 'built' Status
- runOnce finds the first approved request and sets status to running after branch switch.
- Each successful step updates completedTasks and routing info.
- After all steps complete successfully, status becomes built with model, routing, and log path.

```mermaid
stateDiagram-v2
[*] --> Approved
Approved --> Running : "runOnce starts"
Running --> Built : "all steps succeed"
Running --> Failed : "step or quality gate fails"
Built --> [*]
Failed --> [*]
```

**Diagram sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)

**Section sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)

### Task Planning with DAG Support
- planTasks generates a draft DAG using task-planner-rules and writes it to .agent/plans/<id>.json.
- task-decomposer validates tasks, enforces IDs, text length, dependencies, and affected files, and detects cycles.
- summarize enriches tasks with model and tier choices via route.

```mermaid
classDiagram
class TaskPlanner {
+prompt(brief, plan) string
+parse(raw) object[]
+RULES_FILE string
}
class TaskDecomposer {
+validate(plan) object[]
+summarize(plan) object[]
+load(file) object[]
}
class Route {
+route(task) object
+escalate(model) string
+score(task) number
}
TaskPlanner --> TaskDecomposer : "uses"
TaskDecomposer --> Route : "summarize uses"
```

**Diagram sources**
- [task-planner.js:1-19](file://.agent/tools/task-planner.js#L1-L19)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)

**Section sources**
- [task-planner.js:1-19](file://.agent/tools/task-planner.js#L1-L19)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)

### Model Routing and Escalation Mechanism
- route chooses the cheapest capable model based on complexity, file count, and topic keywords.
- escalate moves one step up the ladder (Haiku → Sonnet → Opus), staying at Opus if already highest.
- runOnce retries once with a stronger model on failure and uses escalation during repair attempts.

```mermaid
flowchart TD
MRStart(["route(task)"]) --> Kind{"kind == plan or review?"}
Kind --> |Yes| Opus["Return opus"]
Kind --> |No| Score["score(task)"]
Score --> Tier{"points <= 1 ? haiku : points <= 3 ? sonnet : opus"}
Tier --> Return(["{model, tier, reason}"])
ERStart(["escalate(model)"]) --> Ladder["Find tier index"]
Ladder --> Next{"index < last?"}
Next --> |Yes| Up["Return next model"]
Next --> |No| Stay["Return same model"]
```

**Diagram sources**
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)

**Section sources**
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)
- [worker.js:337-346](file://.agent/tools/worker.js#L337-L346)

### Practical Examples

#### Example 1: Sequential Build Without DAG
- Request kind: project
- No taskPlanFile
- runOnce builds a single step using buildTask
- Model routed based on text and affected files
- Optional quality gate runs npm-test or node-test
- On success, status becomes built

```mermaid
sequenceDiagram
participant W as "worker.runOnce()"
participant R as "route.route()"
participant C as "Claude Code"
participant G as "taskCheck()"
W->>W : "buildTask(project)"
W->>R : "route({kind : 'build', text, affectedFiles})"
R-->>W : "{model}"
W->>C : "runClaude(buildTask + rulesFor)"
C-->>W : "exit code, usage"
opt Gate enabled
W->>G : "npm-test or node-test"
G-->>W : "code, output"
end
W->>W : "status='built'"
```

**Diagram sources**
- [worker.js:150-166](file://.agent/tools/worker.js#L150-L166)
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)

#### Example 2: Sequential Build With DAG
- Request has taskPlanFile and taskPlanHash
- Steps ordered by dependsOn; each step gets its own model
- Completed tasks tracked across steps
- Quality gate may trigger repair with escalation

```mermaid
sequenceDiagram
participant W as "worker.runOnce()"
participant D as "task-decomposer.load()"
participant R as "route.route()"
participant C as "Claude Code"
participant G as "taskCheck()"
W->>D : "load(DAG)"
D-->>W : "ordered steps"
loop For each step
W->>R : "route(step)"
R-->>W : "{model}"
W->>C : "runClaude(subtask prompt + rulesFor)"
C-->>W : "exit code, usage"
opt Gate enabled
W->>G : "npm-test or node-test"
G-->>W : "code, output"
alt Fail
W->>W : "distiller.checkFailed(...)"
W->>C : "repair with escalated model"
end
end
W->>W : "completedTasks.push(step.id)"
end
W->>W : "status='built'"
```

**Diagram sources**
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)
- [worker.js:291-384](file://.agent/tools/worker.js#L291-L384)
- [memory-distiller.js:108-128](file://.agent/tools/memory-distiller.js#L108-L128)

#### Example 3: Error Handling and Retry Logic
- First attempt fails with Haiku
- Escalate to Sonnet and retry
- If quality gate fails, record lesson and attempt repair with escalation
- Final failure marks request failed with logs

```mermaid
flowchart TD
EStart(["Step execution"]) --> Attempt["Attempt with model"]
Attempt --> Fail{"Exit != 0?"}
Fail --> |No| Continue["Continue"]
Fail --> |Yes| Escalate{"Escalation available?"}
Escalate --> |Yes| Retry["Retry with stronger model"]
Escalate --> |No| MarkFail["Mark step failed"]
Retry --> Gate{"Quality gate?"}
Gate --> |Yes| Check["Run tests"]
Check --> Ok{"Tests pass?"}
Ok --> |No| Lesson["Record lesson"]
Lesson --> Repair{"Escalation available?"}
Repair --> |Yes| RepairRun["Repair attempt"]
Repair --> |No| MarkFail
RepairRun --> Recheck["Re-run tests"]
Recheck --> Continue
Ok --> |Yes| Continue
Continue --> NextStep["Next step or built"]
MarkFail --> End(["Exit"])
```

**Diagram sources**
- [worker.js:337-375](file://.agent/tools/worker.js#L337-L375)
- [memory-distiller.js:108-128](file://.agent/tools/memory-distiller.js#L108-L128)

#### Example 4: Relationship Between Task Plans and Individual Steps
- A valid DAG contains tasks with id, text, dependsOn, and affectedFiles
- task-decomposer.validate enforces constraints and topological order
- summarize attaches model and tier via route
- runOnce iterates steps, preserving previous changes and not committing or pushing

```mermaid
flowchart TD
TPStart(["Approved DAG"]) --> Validate["task-decomposer.validate()"]
Validate --> Order["Topological order"]
Order --> Summarize["summarize -> route()"]
Summarize --> Execute["runOnce iterate steps"]
Execute --> Preserve["Preserve previous completed changes"]
Preserve --> Complete["completedTasks updated"]
```

**Diagram sources**
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)
- [worker.js:321-380](file://.agent/tools/worker.js#L321-L380)

**Section sources**
- [routing.test.js:182-219](file://.agent/ui/test/routing.test.js#L182-L219)
- [routing.test.js:245-259](file://.agent/ui/test/routing.test.js#L245-L259)

## Dependency Analysis
The sequential build pipeline composes several modules with clear responsibilities:
- worker.js depends on route.js for model selection, task-decomposer.js for DAG validation, memory.js for approved rules, and memory-distiller.js for lesson recording.
- task-decomposer.js depends on route.js for summarization.
- memory.js provides active rules and repeated lesson detection used by both worker and route scoring.
- task-planner.js depends on task-decomposer.js for parsing and validation.

```mermaid
graph TB
W["worker.js"] --> R["route.js"]
W --> T["task-decomposer.js"]
W --> M["memory.js"]
W --> D["memory-distiller.js"]
T --> R
P["task-planner.js"] --> T
```

**Diagram sources**
- [worker.js:22-35](file://.agent/tools/worker.js#L22-L35)
- [task-decomposer.js:6-36](file://.agent/tools/task-decomposer.js#L6-L36)
- [memory.js:138-156](file://.agent/tools/memory.js#L138-L156)
- [task-planner.js:4-19](file://.agent/tools/task-planner.js#L4-L19)

**Section sources**
- [worker.js:22-35](file://.agent/tools/worker.js#L22-L35)
- [task-decomposer.js:6-36](file://.agent/tools/task-decomposer.js#L6-L36)
- [memory.js:138-156](file://.agent/tools/memory.js#L138-L156)
- [task-planner.js:4-19](file://.agent/tools/task-planner.js#L4-L19)

## Performance Considerations
- Use DAGs to parallelize independent work where appropriate; the sequential pipeline guarantees correctness by executing steps in dependency order.
- Keep affectedFiles precise to improve model routing accuracy and reduce context size.
- Prefer npm-test or node-test for deterministic quality gates; avoid model-authored shell scripts.
- Limit rule blocks to fit within context constraints; memory.js caps rule count and block size.
- Monitor token usage via recordUsage to optimize model selection and detect expensive phases.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Missing project folder: runOnce updates status to failed and exits; verify request.folder and repository initialization.
- Invalid taskPlanFile path or hash mismatch: runOnce rejects unsafe paths and verifies hashes; regenerate and reapprove the plan.
- Cyclic dependencies or invalid DAG: task-decomposer.validate throws; fix dependsOn references and ensure unique IDs.
- Quality gate failures: check the generated check log; distiller records lessons; consider repair with escalation.
- Review limit exceeded: review refuses diffs exceeding REVIEW_LIMIT; split changes into smaller tasks.

**Section sources**
- [worker.js:271-284](file://.agent/tools/worker.js#L271-L284)
- [worker.js:291-314](file://.agent/tools/worker.js#L291-L314)
- [task-decomposer.js:8-27](file://.agent/tools/task-decomposer.js#L8-L27)
- [worker.js:347-369](file://.agent/tools/worker.js#L347-L369)
- [worker.js:480-498](file://.agent/tools/worker.js#L480-L498)

## Conclusion
The Sequential Build Execution system provides a safe, auditable pipeline for building approved project and update requests. It isolates work on agent/<id> branches, supports optional DAG-based task planning with robust validation, routes models per step, injects approved learning rules, enforces quality gates, tracks token usage, and emits comprehensive monitoring events. The escalation mechanism improves resilience by retrying with stronger models, while the memory system learns from failures to propose preventive rules. Together, these components ensure reliable, transparent, and controllable builds ready for human review and merge.