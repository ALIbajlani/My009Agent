# Plan Generation and Approval

<cite>
**Referenced Files in This Document**
- [worker.js](file://.agent/tools/worker.js)
- [task-planner.js](file://.agent/tools/task-planner.js)
- [task-decomposer.js](file://.agent/tools/task-decomposer.js)
- [route.js](file://.agent/tools/route.js)
- [requests.js](file://.agent/tools/requests.js)
- [task-planner-rules.md](file://.agent/prompts/task-planner-rules.md)
- [routing.test.js](file://.agent/ui/test/routing.test.js)
- [workflow.test.js](file://.agent/ui/test/workflow.test.js)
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
This document explains the Plan Generation and Approval workflow that transforms approved requests into executable task plans. It focuses on how planTasks validates request status, constructs prompts from user text and plan files, routes planning to the strongest model, validates generated DAGs, and writes draft plans under .agent/plans/. It also documents validation rules, dependency management, error handling, and integration with the approval workflow for both project and update requests.

## Project Structure
The plan generation and approval flow spans a small set of focused modules:
- Worker orchestrates the end-to-end process, including plan generation and build execution.
- Task planner builds prompts and parses validated JSON task graphs.
- Task decomposer enforces DAG structure, IDs, dependencies, affected files, and ordering.
- Route selects models based on task characteristics; planning always uses the strongest model.
- Requests utility manages request state transitions and plan file paths.
- Planner rules define constraints for read-only draft generation.

```mermaid
graph TB
subgraph "Workflow"
A["Request (awaiting_approval)"] --> B["planTasks(id)"]
B --> C["Read PLAN.md or UPDATES/<id>.md"]
C --> D["DRAFT.prompt(user text + plan)"]
D --> E["ROUTE.route(kind='plan') -> Opus"]
E --> F["runClaude(..., readonly=true)"]
F --> G["DRAFT.parse(stdout)"]
G --> H["Write .agent/plans/<id>.json (draft)"]
H --> I["Update request: taskPlanFile, taskPlanStatus=draft"]
end
```

**Diagram sources**
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)
- [task-planner.js:7-18](file://.agent/tools/task-planner.js#L7-L18)
- [route.js:79-88](file://.agent/tools/route.js#L79-L88)

**Section sources**
- [worker.js:1-36](file://.agent/tools/worker.js#L1-L36)
- [task-planner.js:1-19](file://.agent/tools/task-planner.js#L1-L19)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [requests.js:64-86](file://.agent/tools/requests.js#L64-L86)
- [task-planner-rules.md:1-8](file://.agent/prompts/task-planner-rules.md#L1-L8)

## Core Components
- planTasks: Validates that the request is awaiting approval and has a valid folder and plan file, then generates a draft task plan without starting the build.
- DRAFT.prompt: Combines the original user request with the approved-for-review plan content to produce a concise prompt for the model.
- ROUTE.route: Ensures planning tasks use the strongest model tier.
- DRAFT.parse and TASKS.validate: Enforce strict JSON schema, unique IDs, bounded arrays, valid dependency references, acyclic order, and affected files constraints.
- Draft persistence: Writes .agent/plans/<id>.json only if it does not already exist; updates request metadata with taskPlanFile, taskPlanStatus=draft, taskCount, and a hash of the plan.

Key behaviors:
- No overwrite of existing drafts; an operator must review before replacing.
- Planning runs in read-only mode with tools disabled.
- Usage is recorded per phase and model.

**Section sources**
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)
- [task-planner.js:7-18](file://.agent/tools/task-planner.js#L7-L18)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)
- [route.js:79-88](file://.agent/tools/route.js#L79-L88)

## Architecture Overview
The plan generation pipeline integrates request state, plan files, model routing, and validation into a safe, auditable draft creation step.

```mermaid
sequenceDiagram
participant Operator as "Operator"
participant Worker as "worker.planTasks"
participant FS as "Filesystem"
participant Planner as "task-planner"
participant Route as "route"
participant Claude as "Claude Code"
participant State as "requests.json"
Operator->>Worker : plan-tasks <id>
Worker->>FS : Read PLAN.md or UPDATES/<id>.md
Worker->>Planner : prompt(request.text, planText)
Worker->>Route : route({kind : 'plan'})
Route-->>Worker : {model : 'opus', ...}
Worker->>Claude : runClaude(prompt, readonly=true)
Claude-->>Worker : stdout(JSON), usage
Worker->>Planner : parse(stdout)
Planner-->>Worker : validated tasks[]
Worker->>FS : Write .agent/plans/<id>.json (if absent)
Worker->>State : Update taskPlanFile, taskPlanStatus=draft, hash
Worker-->>Operator : Draft created; review in control panel
```

**Diagram sources**
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)
- [task-planner.js:7-18](file://.agent/tools/task-planner.js#L7-L18)
- [route.js:79-88](file://.agent/tools/route.js#L79-L88)

## Detailed Component Analysis

### planTasks Implementation
- Input validation:
  - Request must be awaiting_approval and kind must be project or update.
  - Folder must exist.
  - Plan file must exist: PLAN.md for project, UPDATES/<id>.md for update.
- Prompt construction:
  - Combine request.text with plan file content via DRAFT.prompt.
- Model routing:
  - Planning uses the strongest model tier regardless of complexity.
- Execution:
  - Run Claude in read-only mode with tools disabled.
  - Parse output through DRAFT.parse, which delegates to TASKS.validate.
- Output:
  - If .agent/plans/<id>.json exists, abort to prevent overwriting.
  - Otherwise write the draft JSON and update request fields: taskPlanFile, taskPlanStatus=draft, taskCount, taskPlanHash.

```mermaid
flowchart TD
Start(["planTasks(id)"]) --> CheckStatus["Check request.status == 'awaiting_approval'<br/>and kind in ['project','update']"]
CheckStatus --> |Fail| ErrStatus["die('Task planning requires...')"]
CheckStatus --> |Pass| CheckFolder["Validate folder exists"]
CheckFolder --> |Fail| ErrFolder["die('Project folder missing.')"]
CheckFolder --> ReadPlan["Read PLAN.md or UPDATES/<id>.md"]
ReadPlan --> |Missing| ErrPlan["die('Plan missing: ...')"]
ReadPlan --> BuildPrompt["DRAFT.prompt(request.text, planText)"]
BuildPrompt --> RoutePlan["ROUTE.route({kind:'plan'})"]
RoutePlan --> RunClaude["runClaude(..., readonly=true)"]
RunClaude --> |Non-zero| ErrRun["die('Task planner failed. Log: ...')"]
RunClaude --> Parse["DRAFT.parse(stdout)"]
Parse --> |Invalid| ErrParse["die('Invalid generated task plan: ...')"]
Parse --> Exists{"Draft exists?"}
Exists --> |Yes| ErrOverwrite["die('Task plan already exists: ...')"]
Exists --> |No| WriteDraft["Write .agent/plans/<id>.json"]
WriteDraft --> UpdateState["Update request: taskPlanFile, taskPlanStatus='draft', taskCount, taskPlanHash"]
UpdateState --> End(["Done"])
```

**Diagram sources**
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)

**Section sources**
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)

### Prompt Construction Process
- Inputs:
  - User request text truncated to a safe length.
  - Approved-for-review plan content truncated to a safe length.
- Output:
  - A concise instruction asking for a JSON object with a single key tasks and no prose or markdown fences.
- Rules:
  - The planner rules enforce read-only behavior, explicit security-sensitive steps, and no self-approval or bypass actions.

```mermaid
flowchart LR
U["User request text"] --> P["DRAFT.prompt(brief, plan)"]
M["Approved-for-review plan"] --> P
R["Planner rules"] --> P
P --> O["Prompt sent to model"]
```

**Diagram sources**
- [task-planner.js:7-11](file://.agent/tools/task-planner.js#L7-L11)
- [task-planner-rules.md:1-8](file://.agent/prompts/task-planner-rules.md#L1-L8)

**Section sources**
- [task-planner.js:7-11](file://.agent/tools/task-planner.js#L7-L11)
- [task-planner-rules.md:1-8](file://.agent/prompts/task-planner-rules.md#L1-L8)

### Model Routing for Planning Phase
- Planning and review tasks are explicitly routed to the strongest model tier.
- Other tasks are scored by topic complexity, scope, affected files, and history; planning is exempted from scoring and forced to the top tier.

```mermaid
flowchart TD
T["Task {kind, text, affectedFiles}"] --> K{"kind == 'plan' or 'review'?"}
K --> |Yes| OPUS["Select Opus tier"]
K --> |No| SCORE["Score by topics, scope, files, history"]
SCORE --> TIER["Map score to tier"]
OPUS --> OUT["Return {model, tier, reason}"]
TIER --> OUT
```

**Diagram sources**
- [route.js:79-88](file://.agent/tools/route.js#L79-L88)

**Section sources**
- [route.js:79-88](file://.agent/tools/route.js#L79-L88)

### Validation Checks and Task Plan Structure
- JSON shape:
  - Must contain a single top-level key tasks.
  - tasks must be an array of 1–50 items.
- Task fields:
  - id: ASCII identifier, unique across the plan.
  - text: non-empty string, trimmed, bounded length.
  - dependsOn: optional array of strings referencing other task ids.
  - affectedFiles: optional array of relative path strings, bounded count and length.
- Dependency checks:
  - All referenced dependencies must exist and not reference self.
  - Cycle detection ensures a valid topological order.
- Affected files:
  - Optional but validated when present.

```mermaid
flowchart TD
In["Raw JSON"] --> Shape["Top-level keys == ['tasks']?"]
Shape --> |No| E1["Error: only tasks allowed"]
Shape --> |Yes| Count["tasks.length in [1..50]"]
Count --> |No| E2["Error: invalid tasks count"]
Count --> Fields["For each task:<br/>validate id, text, dependsOn, affectedFiles"]
Fields --> Deps["All dependsOn exist and no self-loop"]
Deps --> |Fail| E3["Error: unknown/self dependency"]
Deps --> Order["Topological sort<br/>detect cycles"]
Order --> |Fail| E4["Error: cyclic dependencies"]
Order --> Out["Validated ordered tasks[]"]
```

**Diagram sources**
- [task-planner.js:12-18](file://.agent/tools/task-planner.js#L12-L18)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)

**Section sources**
- [task-planner.js:12-18](file://.agent/tools/task-planner.js#L12-L18)
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)

### Approval Workflow Integration
- Marking for approval:
  - Use the requests utility to link a request to its plan file and set status to awaiting_approval.
  - For project requests, the plan file is PLAN.md; for update requests, it is UPDATES/<id>.md.
- Generating the draft:
  - Only requests in awaiting_approval can generate a draft task plan.
  - The draft is written to .agent/plans/<id>.json and marked taskPlanStatus=draft.
- Building after approval:
  - After UI approval, the worker’s run-once path reads the approved DAG and executes tasks sequentially, enforcing branch isolation and review gates.

```mermaid
stateDiagram-v2
[*] --> pending
pending --> awaiting_approval : "setPlan(id, folder)"
awaiting_approval --> awaiting_approval : "planTasks(id) creates draft"
awaiting_approval --> approved : "UI approve"
approved --> running : "run-once"
running --> built : "build finished"
built --> reviewed : "review"
reviewed --> done : "verdict OK"
awaiting_approval --> rejected : "UI reject"
rejected --> [*]
built --> failed : "build/review failure"
failed --> [*]
```

**Diagram sources**
- [requests.js:64-86](file://.agent/tools/requests.js#L64-L86)
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)

**Section sources**
- [requests.js:64-86](file://.agent/tools/requests.js#L64-L86)
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)

### Practical Examples

#### Example: Project Request Plan Generation
- Steps:
  - Ensure a project request exists and create PLAN.md in the project folder.
  - Call the requests utility to mark the request awaiting_approval with the project folder.
  - Invoke planTasks for the request ID.
  - Verify .agent/plans/<id>.json was created and the request shows taskPlanStatus=draft.
- Notes:
  - If .agent/plans/<id>.json already exists, planTasks refuses to overwrite.
  - The request remains awaiting_approval until approved in the UI.

**Section sources**
- [requests.js:64-86](file://.agent/tools/requests.js#L64-L86)
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)
- [routing.test.js:221-236](file://.agent/ui/test/routing.test.js#L221-L236)

#### Example: Update Request Plan Generation
- Steps:
  - Create an update request and a corresponding UPDATES/<id>.md file.
  - Mark the request awaiting_approval using the requests utility with the project folder.
  - Run planTasks for the update request ID.
  - Confirm the draft appears at .agent/plans/<id>.json and the request status remains awaiting_approval.

**Section sources**
- [requests.js:64-86](file://.agent/tools/requests.js#L64-L86)
- [workflow.test.js:85-96](file://.agent/ui/test/workflow.test.js#L85-L96)
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)

### Error Handling for Missing Plan Files
- If the plan file is missing for the given request kind, planTasks fails early with a clear message indicating the expected path.
- If the project folder is missing, the function fails before attempting to read any plan.
- Invalid model output or malformed JSON triggers a descriptive error without writing a draft.

**Section sources**
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)

### Relationship Between Plan Drafts and Request Status Transitions
- Draft generation does not change the request to approved; it sets taskPlanStatus=draft while keeping status=awaiting_approval.
- Overwriting an existing draft is blocked to ensure human review precedes replacement.
- After UI approval, the worker’s build path consumes the approved DAG and proceeds with isolated branch execution and review.

**Section sources**
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)
- [routing.test.js:221-236](file://.agent/ui/test/routing.test.js#L221-L236)

## Dependency Analysis
The plan generation pipeline composes several modules with clear responsibilities and minimal coupling.

```mermaid
graph LR
W["worker.js"] --> TP["task-planner.js"]
W --> TD["task-decomposer.js"]
W --> RT["route.js"]
TP --> TD
RT --> |models, escalate| W
TD --> |validate| TP
```

**Diagram sources**
- [worker.js:24-29](file://.agent/tools/worker.js#L24-L29)
- [task-planner.js:4-6](file://.agent/tools/task-planner.js#L4-L6)
- [task-decomposer.js:6-6](file://.agent/tools/task-decomposer.js#L6-L6)
- [route.js:99-112](file://.agent/tools/route.js#L99-L112)

**Section sources**
- [worker.js:24-29](file://.agent/tools/worker.js#L24-L29)
- [task-planner.js:4-6](file://.agent/tools/task-planner.js#L4-L6)
- [task-decomposer.js:6-6](file://.agent/tools/task-decomposer.js#L6-L6)
- [route.js:99-112](file://.agent/tools/route.js#L99-L112)

## Performance Considerations
- Truncation:
  - Prompt inputs are truncated to safe lengths to reduce token usage and avoid oversized payloads.
- Read-only planning:
  - Tools are disabled during planning to minimize overhead and risk.
- Model selection:
  - Planning always uses the strongest model; build tasks are routed to cheaper tiers where appropriate.
- Validation cost:
  - DAG validation is linear in the number of tasks and dependencies, with cycle detection ensuring correctness.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Task planning requires a project/update awaiting approval:
  - Ensure the request status is awaiting_approval and kind is project or update.
- Project folder missing:
  - Provide a valid folder path when marking the request for approval.
- Plan missing:
  - For projects, ensure PLAN.md exists; for updates, ensure UPDATES/<id>.md exists.
- Invalid generated task plan:
  - Review Claude output logs; verify JSON shape and constraints enforced by the parser and validator.
- Task plan already exists:
  - Delete or rename the existing draft if you intend to regenerate; otherwise, proceed with the current draft.

**Section sources**
- [worker.js:204-234](file://.agent/tools/worker.js#L204-L234)

## Conclusion
The Plan Generation and Approval workflow safely converts approved-for-review requests into validated, executable task plans. It enforces strict validation, prevents accidental overwrites, routes planning to the strongest model, and integrates cleanly with the approval lifecycle. Operators review drafts in the control panel before the worker executes them on isolated branches under review gates.