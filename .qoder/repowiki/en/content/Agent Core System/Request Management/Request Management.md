# Request Management

<cite>
**Referenced Files in This Document**
- [requests.js](file://.agent/tools/requests.js)
- [worker.js](file://.agent/tools/worker.js)
- [task-planner.js](file://.agent/tools/task-planner.js)
- [task-decomposer.js](file://.agent/tools/task-decomposer.js)
- [server.js](file://.agent/ui/server.js)
- [requests-inbox.js](file://.agent/hooks/requests-inbox.js)
- [staged-parallel-integration.js](file://.agent/tools/staged-parallel-integration.js)
- [review-rules.md](file://.agent/prompts/review-rules.md)
- [project-builder.md](file://.agent/skills/project-builder.md)
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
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
This document explains the Request Management system end-to-end: how a request is created, planned, approved, built on an isolated branch, reviewed with OK or BLOCKER verdicts, and finally finished. It covers state transitions, plan generation, build execution, review gate logic, validation rules, branch isolation, change tracking, and the worker command interface. Practical examples are included for each workflow stage.

## Project Structure
The Request Management system is implemented as a small set of Node scripts and UI components under `.agent`:

- Control panel server and state persistence
  - `.agent/ui/server.js` exposes HTTP endpoints to create requests, read plans, approve or reject, and list all requests.
- Request lifecycle tools
  - `.agent/tools/requests.js` lists, watches, sets plan paths, and marks requests done or rejected.
  - `.agent/tools/worker.js` runs approved builds, reviews changes, and finishes requests after approval.
- Plan generation and task decomposition
  - `.agent/tools/task-planner.js` prompts a model to generate a validated task DAG from a project plan.
  - `.agent/tools/task-decomposer.js` validates and orders tasks by dependencies.
- Hooks and integration
  - `.agent/hooks/requests-inbox.js` injects pending requests into agent context at session start or prompt submission.
  - `.agent/tools/staged-parallel-integration.js` supports optional parallel builds using isolated worktrees and staging branches.
- Prompts and skills
  - `.agent/prompts/review-rules.md` defines the review verdict format.
  - `.agent/skills/project-builder.md` documents the human-facing workflow steps.
- Documentation
  - `AGENT_GUIDE.md` summarizes the full project workflow and safety rules.

```mermaid
graph TB
subgraph "Control Panel"
UI["UI Server<br/>.agent/ui/server.js"]
end
subgraph "Request Tools"
REQ["Requests CLI<br/>.agent/tools/requests.js"]
WORKER["Worker CLI<br/>.agent/tools/worker.js"]
PLANNER["Task Planner<br/>.agent/tools/task-planner.js"]
DECOMPOSER["Task Decomposer<br/>.agent/tools/task-decomposer.js"]
end
subgraph "Hooks"
INBOX["Inbox Hook<br/>.agent/hooks/requests-inbox.js"]
end
subgraph "Parallel Build (optional)"
PARALLEL["Staged Parallel Integration<br/>.agent/tools/staged-parallel-integration.js"]
end
subgraph "Prompts and Skills"
REVIEW_RULES[".agent/prompts/review-rules.md"]
BUILDER_SKILL[".agent/skills/project-builder.md"]
end
UI --> REQ
UI --> WORKER
REQ --> WORKER
WORKER --> PLANNER
PLANNER --> DECOMPOSER
INBOX --> UI
WORKER --> PARALLEL
WORKER --> REVIEW_RULES
BUILDER_SKILL --> REQ
BUILDER_SKILL --> WORKER
```

**Diagram sources**
- [server.js:224-283](file://.agent/ui/server.js#L224-L283)
- [requests.js:107-124](file://.agent/tools/requests.js#L107-L124)
- [worker.js:264-567](file://.agent/tools/worker.js#L264-L567)
- [task-planner.js:1-20](file://.agent/tools/task-planner.js#L1-L20)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)
- [requests-inbox.js:1-87](file://.agent/hooks/requests-inbox.js#L1-L87)
- [staged-parallel-integration.js:28-69](file://.agent/tools/staged-parallel-integration.js#L28-L69)
- [review-rules.md:8-9](file://.agent/prompts/review-rules.md#L8-L9)
- [project-builder.md:15-40](file://.agent/skills/project-builder.md#L15-L40)

**Section sources**
- [server.js:224-283](file://.agent/ui/server.js#L224-L283)
- [requests.js:1-125](file://.agent/tools/requests.js#L1-L125)
- [worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [task-planner.js:1-20](file://.agent/tools/task-planner.js#L1-L20)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)
- [requests-inbox.js:1-87](file://.agent/hooks/requests-inbox.js#L1-L87)
- [staged-parallel-integration.js:28-69](file://.agent/tools/staged-parallel-integration.js#L28-L69)
- [review-rules.md:8-9](file://.agent/prompts/review-rules.md#L8-L9)
- [project-builder.md:15-40](file://.agent/skills/project-builder.md#L15-L40)
- [AGENT_GUIDE.md:296-325](file://AGENT_GUIDE.md#L296-L325)

## Core Components
- Control panel server
  - Creates requests, reads/writes `.agent/state/requests.json`, approves or rejects awaiting requests, and serves the UI.
- Requests CLI
  - Lists pending requests, watches for new/approved ones, sets plan path, and marks requests done or rejected.
- Worker CLI
  - Executes approved builds on isolated branches, runs independent reviews, and commits only after OK verdict.
- Task planner and decomposer
  - Generates and validates a DAG of tasks from a project plan; enforces dependency ordering and file scope constraints.
- Inbox hook
  - Injects pending requests into agent context so the agent can handle them before processing user messages.
- Parallel build integration
  - Optional staged parallel execution using isolated worktrees and a staging branch; finalizes into the request branch after review.

Key responsibilities:
- Validation: kind, folder, text length, name patterns, plan existence, hash integrity, affected files safety.
- Branch isolation: every request works on `agent/<id>`; never commit on base branch.
- Review gate: verdict must be OK to finish; BLOCKER requires fixes and re-review.
- Change tracking: recorded usage, completed tasks, routing decisions, and diff snapshots.

**Section sources**
- [server.js:224-283](file://.agent/ui/server.js#L224-L283)
- [requests.js:1-125](file://.agent/tools/requests.js#L1-L125)
- [worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [task-planner.js:1-20](file://.agent/tools/task-planner.js#L1-L20)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)
- [requests-inbox.js:1-87](file://.agent/hooks/requests-inbox.js#L1-L87)
- [staged-parallel-integration.js:28-69](file://.agent/tools/staged-parallel-integration.js#L28-L69)

## Architecture Overview
The Request Management system orchestrates a strict lifecycle enforced by tools rather than instructions. The control panel is the only place where plans are approved. Builds run on isolated branches, and finishing requires an OK review.

```mermaid
sequenceDiagram
participant User as "User"
participant Panel as "UI Server"
participant ReqCLI as "requests.js"
participant Worker as "worker.js"
participant Git as "Git Repo"
participant Review as "Review Rules"
User->>Panel : Create request (kind, text, folder?)
Panel-->>User : Request id, status=pending
User->>ReqCLI : plan <id> "<folder>"
ReqCLI-->>User : Awaiting approval in panel
User->>Panel : Approve request
Panel-->>User : Status=approved
User->>Worker : run-once
Worker->>Git : Ensure repo, create/checkout agent/<id>
Worker->>Worker : Execute build steps (sequential or DAG)
Worker-->>User : Status=built, next : review
User->>Worker : review <id>
Worker->>Review : Run review with diff
Review-->>Worker : VERDICT : OK|BLOCKER
Worker-->>User : Status=reviewed, verdict
alt Verdict=OK
User->>Worker : finish <id>
Worker->>Git : Commit on agent/<id>, return to base branch
Worker-->>User : Status=done
else Verdict=BLOCKER
User->>Worker : review <id> (after fixes)
end
```

**Diagram sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [requests.js:64-105](file://.agent/tools/requests.js#L64-L105)
- [worker.js:264-533](file://.agent/tools/worker.js#L264-L533)
- [review-rules.md:8-9](file://.agent/prompts/review-rules.md#L8-L9)

## Detailed Component Analysis

### State Machine Transitions
The request lifecycle follows these states:
- pending → awaiting_approval → approved → running → built → reviewed → done
- Rejected and failed are terminal error states.

Transitions are enforced by specific commands and endpoints:
- Creation: panel creates pending requests.
- Plan registration: `requests.js plan <id> "<folder>"` moves to awaiting_approval.
- Approval: panel endpoint decides approved or rejected.
- Build: `worker.js run-once` starts building on `agent/<id>` and sets running/built.
- Review: `worker.js review <id>` computes diff and writes verdict.
- Finish: `worker.js finish <id>` commits only if verdict is OK.

```mermaid
stateDiagram-v2
[*] --> Pending : "Create request"
Pending --> AwaitingApproval : "requests.js plan <id> <folder>"
AwaitingApproval --> Approved : "Panel approve"
AwaitingApproval --> Rejected : "Panel reject"
Approved --> Running : "worker.js run-once"
Running --> Built : "Build completes"
Built --> Reviewed : "worker.js review <id>"
Reviewed --> Done : "worker.js finish <id> (verdict OK)"
Reviewed --> Rejected : "Verdict BLOCKER"
Running --> Failed : "Build error"
Built --> Failed : "Review failure"
Done --> [*]
Rejected --> [*]
Failed --> [*]
```

**Diagram sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [requests.js:64-105](file://.agent/tools/requests.js#L64-L105)
- [worker.js:264-533](file://.agent/tools/worker.js#L264-L533)

**Section sources**
- [server.js:241-283](file://.agent/ui/server.js#L241-L283)
- [requests.js:64-105](file://.agent/tools/requests.js#L64-L105)
- [worker.js:264-533](file://.agent/tools/worker.js#L264-L533)

### Plan Generation Process
Plan generation is restricted to requests awaiting approval and only for project/update kinds. The process:
- Validates that the request is awaiting approval and has a valid folder.
- Ensures the plan file exists (`PLAN.md` for projects, `UPDATES/<id>.md` for updates).
- Invokes the task planner to produce a JSON task DAG.
- Writes the draft plan to `.agent/plans/<id>.json` and records metadata (status=draft, count, hash).
- Does not start the build worker; approval remains required.

```mermaid
flowchart TD
Start(["plan-tasks <id>"]) --> CheckStatus{"Awaiting approval?<br/>Kind=project/update?"}
CheckStatus --> |No| Error["Exit with error"]
CheckStatus --> |Yes| ValidateFolder["Validate folder exists"]
ValidateFolder --> ValidatePlan{"Plan file exists?"}
ValidatePlan --> |No| Error
ValidatePlan --> |Yes| GeneratePrompt["Generate prompt from brief + plan"]
GeneratePrompt --> RunPlanner["Run planner with rules"]
RunPlanner --> ParseOutput["Parse JSON tasks"]
ParseOutput --> SaveDraft["Save .agent/plans/<id>.json"]
SaveDraft --> UpdateMeta["Update request metadata (draft, hash, count)"]
UpdateMeta --> End(["Done; await approval"])
```

**Diagram sources**
- [worker.js:206-234](file://.agent/tools/worker.js#L206-L234)
- [task-planner.js:1-20](file://.agent/tools/task-planner.js#L1-L20)

**Section sources**
- [worker.js:206-234](file://.agent/tools/worker.js#L206-L234)
- [task-planner.js:1-20](file://.agent/tools/task-planner.js#L1-L20)

### Approval Workflows
Only the control panel can approve or reject requests. The decision endpoint:
- Validates the request exists and is awaiting approval.
- Sets status to approved or rejected and records the decision timestamp.
- Prevents the agent from approving its own plan.

```mermaid
sequenceDiagram
participant User as "User"
participant Panel as "UI Server"
participant Store as "requests.json"
User->>Panel : POST decideRequest(id, 'approve'|'reject')
Panel->>Store : Read requests
Panel->>Panel : Validate status=awaiting_approval
Panel->>Store : Write status=approved|rejected + decidedAt
Panel-->>User : Updated request
```

**Diagram sources**
- [server.js:271-283](file://.agent/ui/server.js#L271-L283)

**Section sources**
- [server.js:271-283](file://.agent/ui/server.js#L271-L283)

### Build Execution with Isolated Git Branches
The worker ensures isolation and safety:
- Only approved project/update requests are eligible.
- Ensures a repository exists and initializes one if needed.
- Creates or checks out `agent/<id>` branch; records base branch.
- Executes build steps sequentially or via an approved DAG; escalates models on failure.
- Optionally runs quality gates (npm-test or node-test) and attempts repair with escalation.
- Records usage, completed tasks, and routing reasons.
- Marks the request built and instructs the next step: review.

```mermaid
flowchart TD
Start(["run-once"]) --> FindApproved{"Find first approved project/update"}
FindApproved --> |None| Exit["Nothing approved to build"]
FindApproved --> EnsureRepo["Ensure repo initialized"]
EnsureRepo --> BranchOps["Checkout/create agent/<id>"]
BranchOps --> SetRunning["Set status=running, record baseBranch"]
SetRunning --> LoadPlan{"Has approved DAG?"}
LoadPlan --> |Yes| ValidateDAG["Validate path, hash, scope"]
LoadPlan --> |No| SingleStep["Single build step from request.text"]
ValidateDAG --> ExecuteSteps["Execute steps sequentially"]
SingleStep --> ExecuteSteps
ExecuteSteps --> QualityGate{"taskCheck enabled?"}
QualityGate --> |Yes| RunTests["Run npm-test or node-test"]
QualityGate --> |No| NextStep["Next step"]
RunTests --> Repair{"Failed? Escalate model?"}
Repair --> |Yes| RetryBuild["Retry with escalated model"]
Repair --> |No| NextStep
NextStep --> AllDone{"All steps done?"}
AllDone --> |No| ExecuteSteps
AllDone --> |Yes| MarkBuilt["Set status=built, log result"]
MarkBuilt --> End(["Next: review <id>"])
```

**Diagram sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)

**Section sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)

### Review Gate System (OK/BLOCKER)
The review process:
- Requires the request to be built or already reviewed.
- Computes the diff between the current tree and base branch (or parallel staging commits).
- Enforces a maximum diff size limit.
- Runs the reviewer with rules from `review-rules.md`.
- Parses the first-line verdict: OK or BLOCKER.
- Records the review output and verdict; triggers distillation for BLOCKER findings.

```mermaid
flowchart TD
Start(["review <id>"]) --> CheckStatus{"Status=built or reviewed?"}
CheckStatus --> |No| Error["Exit with error"]
CheckStatus --> ComputeDiff["Compute diff (cached or parallel commits)"]
ComputeDiff --> SizeLimit{"Diff within limit?"}
SizeLimit --> |No| Error
SizeLimit --> RunReview["Run review with rules"]
RunReview --> ParseVerdict["Parse VERDICT line"]
ParseVerdict --> Record["Write review file, update status=reviewed, verdict"]
Record --> VerdictCheck{"Verdict=BLOCKER?"}
VerdictCheck --> |Yes| Distill["Distill lessons from review"]
VerdictCheck --> |No| End(["Done"])
Distill --> End
```

**Diagram sources**
- [worker.js:453-498](file://.agent/tools/worker.js#L453-L498)
- [review-rules.md:8-9](file://.agent/prompts/review-rules.md#L8-L9)

**Section sources**
- [worker.js:453-498](file://.agent/tools/worker.js#L453-L498)
- [review-rules.md:8-9](file://.agent/prompts/review-rules.md#L8-L9)

### Implementation Details: Validation, Branch Isolation, Change Tracking
- Validation
  - Kind must be project/update for planning/building.
  - Folder must exist and plan file must exist.
  - Task plan path must be relative, safe, and inside the project; hash must match approved version.
  - Affected files must be safe and normalized; cycles and self-dependencies are rejected.
- Branch isolation
  - Every request uses `agent/<id>`; worker refuses to commit unless on that branch.
  - Base branch is recorded; worker returns to base after finishing.
  - Parallel builds use isolated worktrees and a staging branch; finalization publishes to the request branch without merging.
- Change tracking
  - Usage per phase/model is recorded on the request.
  - Completed tasks and routing reasons are tracked.
  - Review diffs and verdicts are persisted; parallel builds track base and staged commits.

```mermaid
classDiagram
class Request {
+string id
+string kind
+string name
+string folder
+string text
+string status
+string branch
+string baseBranch
+string taskPlanFile
+string taskPlanHash
+number taskCount
+string[] completedTasks
+object routing
+object[] usage
+string verdict
+string reviewedTree
+string result
}
class Worker {
+runOnce()
+review(id)
+finish(id)
+planTasks(id)
-git(cwd, args)
-update(id, patch)
-findRequest(id)
}
class Planner {
+prompt(brief, plan)
+parse(raw)
}
class Decomposer {
+validate(plan)
+summarize(plan)
+load(file)
}
Worker --> Request : "reads/writes"
Worker --> Planner : "uses"
Planner --> Decomposer : "validates"
```

**Diagram sources**
- [worker.js:76-91](file://.agent/tools/worker.js#L76-L91)
- [worker.js:206-234](file://.agent/tools/worker.js#L206-L234)
- [task-planner.js:1-20](file://.agent/tools/task-planner.js#L1-L20)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)

**Section sources**
- [worker.js:76-91](file://.agent/tools/worker.js#L76-L91)
- [worker.js:206-234](file://.agent/tools/worker.js#L206-L234)
- [task-planner.js:1-20](file://.agent/tools/task-planner.js#L1-L20)
- [task-decomposer.js:1-44](file://.agent/tools/task-decomposer.js#L1-L44)

### Worker Command Interface
- run-once
  - Builds the first approved project/update request on its own branch.
  - Returns exit code 0 on success; non-zero on failure.
  - Updates request status to running/built and logs result.
- review <id>
  - Reviews the branch’s changes; writes verdict and review file.
  - Returns exit code 0 on success; non-zero on failure.
  - Updates request status to reviewed with verdict.
- finish <id>
  - Commits on the request branch only if verdict is OK.
  - Returns to base branch; does not push or merge.
  - Updates request status to done.

Additional commands:
- preview-schedule <id>: previews the scheduler output for an approved DAG.
- plan-tasks <id>: generates a draft task plan for an awaiting approval request.
- parallel-build <id>: optional parallel build using staged worktrees.

**Section sources**
- [worker.js:264-567](file://.agent/tools/worker.js#L264-L567)

### Practical Examples
- Create a request
  - Use the control panel to create a request with kind, text, and optional folder.
  - The request appears as pending.
- Register a plan
  - Run `node .agent/tools/requests.js plan <id> "<folder>"`.
  - The request becomes awaiting_approval; the plan file must exist.
- Approve the plan
  - In the control panel, approve the request.
  - The request becomes approved; the worker may start.
- Build the request
  - Run `node .agent/tools/worker.js run-once`.
  - The worker switches to `agent/<id>`, executes steps, and marks the request built.
- Review the build
  - Run `node .agent/tools/worker.js review <id>`.
  - The review outputs a verdict; BLOCKER requires fixes and re-review.
- Finish the request
  - If verdict is OK, run `node .agent/tools/worker.js finish <id>`.
  - The worker commits on the request branch and returns to the base branch.

**Section sources**
- [project-builder.md:15-40](file://.agent/skills/project-builder.md#L15-L40)
- [requests.js:64-105](file://.agent/tools/requests.js#L64-L105)
- [worker.js:264-533](file://.agent/tools/worker.js#L264-L533)

## Dependency Analysis
The system has clear layering:
- UI server depends on memory and telemetry utilities; it persists requests and syncs settings.
- Requests CLI depends on the UI server for reading/writing requests.
- Worker depends on route selection, task decomposer, planner, scheduler, memory, and distiller.
- Parallel build depends on staged integration and async runner.
- Inbox hook depends on memory and agent state to inject context.

```mermaid
graph LR
UI["UI Server"] --> Memory["Memory"]
UI --> Telemetry["Telemetry"]
REQ["Requests CLI"] --> UI
WORKER["Worker CLI"] --> Route["Route"]
WORKER --> Tasks["Task Decomposer"]
WORKER --> Planner["Task Planner"]
WORKER --> Scheduler["Safe Scheduler"]
WORKER --> Memory
WORKER --> Distill["Memory Distiller"]
WORKER --> Parallel["Staged Parallel Integration"]
INBOX["Inbox Hook"] --> Memory
INBOX --> UI
```

**Diagram sources**
- [server.js:1-24](file://.agent/ui/server.js#L1-L24)
- [requests.js:1-14](file://.agent/tools/requests.js#L1-L14)
- [worker.js:17-35](file://.agent/tools/worker.js#L17-L35)
- [requests-inbox.js:1-19](file://.agent/hooks/requests-inbox.js#L1-L19)

**Section sources**
- [server.js:1-24](file://.agent/ui/server.js#L1-L24)
- [requests.js:1-14](file://.agent/tools/requests.js#L1-L14)
- [worker.js:17-35](file://.agent/tools/worker.js#L17-L35)
- [requests-inbox.js:1-19](file://.agent/hooks/requests-inbox.js#L1-L19)

## Performance Considerations
- Sequential build execution reduces risk of concurrent edits; optional parallel build uses isolated worktrees and limits concurrency to two waves.
- Model escalation retries improve robustness but increase token usage; usage is recorded per phase.
- Quality gates run tests in-band to avoid flakiness; repair attempts escalate models when tests fail.
- Diff size limits prevent oversized reviews; split large changes into smaller tasks.
- Hash checks ensure approved plans are not modified silently.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- No approved request to build
  - Ensure the request is approved in the panel; run `worker.js run-once` again.
- Missing project folder or plan file
  - Verify the folder exists and the plan file is present; use `requests.js plan <id> "<folder>"`.
- Invalid task plan path or hash mismatch
  - Confirm the plan is inside the project and unchanged; regenerate and reapprove if modified.
- Review diff exceeds limit
  - Split changes into smaller tasks; reduce affected files per task.
- BLOCKER verdict
  - Fix findings, then rerun `worker.js review <id>`; only OK allows finishing.
- Refusing to commit due to wrong branch
  - Ensure you are on `agent/<id>`; the worker will refuse otherwise.
- Parallel build workspace conflicts
  - Ensure no existing workspace or dirty repository; clean up and retry.

**Section sources**
- [worker.js:264-533](file://.agent/tools/worker.js#L264-L533)
- [requests.js:64-105](file://.agent/tools/requests.js#L64-L105)

## Conclusion
The Request Management system enforces a secure, auditable lifecycle: creation, planning, approval, isolated builds, review gating, and controlled completion. Branch isolation, hash verification, and review verdicts protect against unintended changes. The worker command interface provides clear entry points for unattended builds and manual review/finish operations. Following the documented workflow ensures consistent, safe project evolution.

[No sources needed since this section summarizes without analyzing specific files]