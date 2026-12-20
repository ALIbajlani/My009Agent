# Parallel Build System

<cite>
**Referenced Files in This Document**
- [worker.js](file://.agent/tools/worker.js)
- [safe-scheduler.js](file://.agent/tools/safe-scheduler.js)
- [staged-parallel-integration.js](file://.agent/tools/staged-parallel-integration.js)
- [isolated-worktree-manager.js](file://.agent/tools/isolated-worktree-manager.js)
- [worktree-file-guard.js](file://.agent/tools/worktree-file-guard.js)
- [async-claude-runner.js](file://.agent/tools/async-claude-runner.js)
- [task-decomposer.js](file://.agent/tools/task-decomposer.js)
- [runner-hardening.test.js](file://tests/runner-hardening.test.js)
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
This document explains the Parallel Build System centered on the parallelBuild function that executes approved tasks concurrently using Git worktree isolation. It covers Node.js version requirements, workspace management, maxParallel configuration (default 2), staged integration for safe merging, and the transition from parallel execution to a reviewable state. The system uses a conservative scheduler to group independent tasks into waves, an asynchronous Claude runner for non-blocking execution, and a staging branch to collect results before review.

## Project Structure
The parallel build is implemented across several focused modules:
- Worker entrypoint and orchestration: worker.js
- Task DAG validation: task-decomposer.js
- Conservative scheduling and wave planning: safe-scheduler.js
- Staging engine and wave coordination: staged-parallel-integration.js
- Worktree creation and removal: isolated-worktree-manager.js
- File change guard for affected files safety: worktree-file-guard.js
- Asynchronous bounded Claude runner: async-claude-runner.js

```mermaid
graph TB
subgraph "Worker"
W["worker.js<br/>parallelBuild()"]
end
subgraph "Planning"
TD["task-decomposer.js<br/>validate()"]
SS["safe-scheduler.js<br/>preview()"]
end
subgraph "Execution"
SPI["staged-parallel-integration.js<br/>run()"]
WT["isolated-worktree-manager.js<br/>create()/remove()"]
WG["worktree-file-guard.js<br/>check()"]
AR["async-claude-runner.js<br/>run()"]
end
W --> TD
W --> SS
W --> SPI
SPI --> SS
SPI --> WT
SPI --> WG
SPI --> AR
```

**Diagram sources**
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [task-decomposer.js:8-28](file://.agent/tools/task-decomposer.js#L8-L28)
- [safe-scheduler.js:11-44](file://.agent/tools/safe-scheduler.js#L11-L44)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)
- [async-claude-runner.js:7-87](file://.agent/tools/async-claude-runner.js#L7-L87)

**Section sources**
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [task-decomposer.js:8-28](file://.agent/tools/task-decomposer.js#L8-L28)
- [safe-scheduler.js:11-44](file://.agent/tools/safe-scheduler.js#L11-L44)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)
- [async-claude-runner.js:7-87](file://.agent/tools/async-claude-runner.js#L7-L87)

## Core Components
- parallelBuild(id): Validates request, plan, repository state, and orchestrates parallel execution with worktree isolation. It requires Node.js 18+, an approved project/update request, a hashed DAG plan within the repository, and a clean working tree. It sets up a private workspace under .agent/state/parallel-workspaces/<id>, runs waves of tasks concurrently, and publishes a staging branch for review.
- Task validation: task-decomposer.validate ensures IDs, text length, dependencies, and affectedFiles constraints, and detects cycles.
- Scheduling: safe-scheduler.preview computes waves respecting dependsOn, file conflicts, and capacity limits. Default maxParallel is 2; allowed values are 1–4.
- Staging integration: staged-parallel-integration.run creates per-task worktrees, invokes execute(task, dir) for each task, validates changes via worktree-file-guard.check, commits only declared affected files, and cherry-picks successful waves into a staging branch.
- Worktree isolation: isolated-worktree-manager.create/remove ensure immutable base commits, validate branches, and prevent accidental modification of the main repository.
- File guard: worktree-file-guard.check enforces that only declared affected files are changed, rejects symlinks, and verifies worktree identity.
- Async Claude runner: async-claude-runner.run spawns claude with bounded output and timeout, writes logs, and returns structured results.

**Section sources**
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [task-decomposer.js:8-28](file://.agent/tools/task-decomposer.js#L8-L28)
- [safe-scheduler.js:11-44](file://.agent/tools/safe-scheduler.js#L11-L44)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)
- [async-claude-runner.js:7-87](file://.agent/tools/async-claude-runner.js#L7-L87)

## Architecture Overview
The parallel build pipeline transforms an approved task DAG into waves of concurrent tasks, isolating each task in its own Git worktree, executing them asynchronously, validating outputs, and collecting results into a staging branch for review.

```mermaid
sequenceDiagram
participant User as "Operator"
participant Worker as "worker.js<br/>parallelBuild()"
participant Scheduler as "safe-scheduler.js<br/>preview()"
participant Integration as "staged-parallel-integration.js<br/>run()"
participant Worktree as "isolated-worktree-manager.js"
participant Guard as "worktree-file-guard.js"
participant Runner as "async-claude-runner.js"
participant Git as "Git"
User->>Worker : "node .agent/tools/worker.js parallel-build <id>"
Worker->>Worker : Validate Node >= 18, request status, plan hash
Worker->>Scheduler : preview(plan, maxParallel=2)
Scheduler-->>Worker : waves[{tasks, exclusive}]
Worker->>Integration : run(plan, {repository, workspace, runId, maxParallel, execute})
loop For each wave
Integration->>Worktree : create(worktree, branch, baseRef)
par Concurrent tasks in wave
Integration->>Runner : run({cwd, rulesFile, logFile, model, prompt})
Runner-->>Integration : {code, stdout, stderr}
end
Integration->>Guard : check(worktree, affectedFiles, repository)
Guard-->>Integration : {ok, changed, unauthorized}
Integration->>Git : add/commit only affected files
Integration->>Git : cherry-pick into staging branch
end
Integration-->>Worker : {stagingBranch, completed}
Worker->>Git : publish request branch from staging commit
Worker-->>User : "Staged on agent/<id>. Review required."
```

**Diagram sources**
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [safe-scheduler.js:11-44](file://.agent/tools/safe-scheduler.js#L11-L44)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)
- [async-claude-runner.js:7-87](file://.agent/tools/async-claude-runner.js#L7-L87)

## Detailed Component Analysis

### parallelBuild Orchestration
- Enforces Node.js 18+ requirement.
- Requires an approved project or update request with a hashed DAG plan inside the repository.
- Validates plan path, resolves real paths, checks plan hash, loads and validates tasks.
- Ensures all tasks have safe affectedFiles and no existing request branch.
- Creates a private workspace under .agent/state/parallel-workspaces/<id>.
- Delegates to staged-parallel-integration.run with maxParallel default 2.
- On success, verifies the staging branch commit exists and points the request branch at it; updates request status to built with parallelStaged=true.

```mermaid
flowchart TD
Start(["parallelBuild(id)"]) --> CheckNode["Check Node >= 18"]
CheckNode --> LoadRequest["Load request by id"]
LoadRequest --> ValidateKind{"kind in {project,update}<br/>and status == 'approved'?"}
ValidateKind --> |No| FailKind["Throw error"]
ValidateKind --> ValidatePlan["Validate plan path and hash"]
ValidatePlan --> ValidateTasks["TASKS.validate(plan)"]
ValidateTasks --> SafeAffected["All affectedFiles safe?"]
SafeAffected --> |No| FailAffected["Throw error"]
SafeAffected --> RepoClean["Repository clean? No existing branch?"]
RepoClean --> |No| FailRepo["Throw error"]
RepoClean --> Workspace["Create workspace under .agent/state/parallel-workspaces/id"]
Workspace --> RunIntegration["INTEGRATION.run(plan, {maxParallel=2, execute})"]
RunIntegration --> Publish["Verify staging commit and set request.branch"]
Publish --> Done(["Update status='built', parallelStaged=true"])
```

**Diagram sources**
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)

**Section sources**
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)

### Task Validation and Safety Checks
- task-decomposer.validate enforces:
  - 1–50 tasks, unique string IDs matching a strict pattern
  - Text length and formatting constraints
  - dependsOn must be array of strings without duplicates or self-references
  - affectedFiles optional array of strings with length and size limits
  - Cycle detection and topological ordering
- safe-scheduler.normalizeFile sanitizes file paths, rejecting absolute paths, drive letters, traversal segments, null bytes, and empty components.

```mermaid
flowchart TD
A["plan.tasks[]"] --> B["ID format + uniqueness"]
A --> C["text length/format"]
A --> D["dependsOn array + valid refs"]
A --> E["affectedFiles array + size limits"]
D --> F["Topological order + cycle check"]
E --> G["normalizeFile()"]
G --> H["Reject unsafe paths"]
```

**Diagram sources**
- [task-decomposer.js:8-28](file://.agent/tools/task-decomposer.js#L8-L28)
- [safe-scheduler.js:5-10](file://.agent/tools/safe-scheduler.js#L5-L10)

**Section sources**
- [task-decomposer.js:8-28](file://.agent/tools/task-decomposer.js#L8-L28)
- [safe-scheduler.js:5-10](file://.agent/tools/safe-scheduler.js#L5-L10)

### Scheduling Waves and maxParallel
- safe-scheduler.preview computes waves based on dependsOn and file conflicts.
- maxParallel defaults to 2 if undefined; validated to integer between 1 and 4.
- Tasks with unknown or unsafe affectedFiles are scheduled exclusively to avoid concurrency hazards.
- Capacity and file-conflict reasons are recorded per task.

```mermaid
flowchart TD
P["plan + maxParallel"] --> V["TASKS.validate(plan)"]
V --> L["limit = clamp(maxParallel, 1..4)"]
L --> Ready["Find ready tasks (deps done)"]
Ready --> Select["Select up to limit tasks"]
Select --> Conflict{"Any file overlap with locked?"}
Conflict --> |Yes| Defer["Defer with reason"]
Conflict --> |No| Lock["Lock affected files"]
Defer --> Wave["Emit wave"]
Lock --> Wave
Wave --> Next["Remove completed, repeat"]
```

**Diagram sources**
- [safe-scheduler.js:11-44](file://.agent/tools/safe-scheduler.js#L11-L44)

**Section sources**
- [safe-scheduler.js:11-44](file://.agent/tools/safe-scheduler.js#L11-L44)

### Staged Integration and Branching Model
- staged-parallel-integration.run:
  - Validates inputs, ensures repository is clean, validates tasks and affectedFiles.
  - Computes waves via safe-scheduler.preview.
  - Creates a staging branch agent009/stage-<runId> and a private staging worktree.
  - For each wave, creates per-task worktrees off the current staging HEAD, executes tasks concurrently, validates changes, stages only declared affected files, commits, and then cherry-picks into staging after the entire wave passes verification.
  - Returns completed task IDs and staging metadata without merging into the project branch.

```mermaid
flowchart TD
S["start(run)"] --> Clean["ensureClean(repository)"]
Clean --> Plan["TASKS.validate(plan)"]
Plan --> Waves["SCHEDULER.preview(plan, maxParallel)"]
Waves --> Staging["WT.create(repository, stagingPath, stagingBranch, 'HEAD')"]
Staging --> LoopWaves["for each wave"]
LoopWaves --> CreateWT["WT.create(repository, taskDir, branch, base)"]
CreateWT --> Exec["execute(task, dir)"]
Exec --> Guard["GUARD.check(dir, affectedFiles, repository)"]
Guard --> Stage["git add -A -- affectedFiles"]
Stage --> Commit["git commit -qm 'task <id>'"]
Commit --> Collect["Collect outcomes"]
Collect --> AllOK{"All OK?"}
AllOK --> |No| FailWave["Throw wave failure"]
AllOK --> |Yes| Cherry["cherry-pick commits into staging"]
Cherry --> NextWave["Next wave"]
NextWave --> End(["Return {stagingBranch, completed}"])
```

**Diagram sources**
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)

**Section sources**
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)

### Worktree Isolation Mechanism
- isolated-worktree-manager.create:
  - Resolves baseRef to an immutable commit before creating a worktree.
  - Uses git worktree add with a new branch and directory.
  - Validates branch names and prevents dangerous patterns.
- remove:
  - Verifies the target is not the main repository root.
  - Confirms the worktree belongs to the repository and matches expected branch.
  - Rejects removal if there are uncommitted changes.

```mermaid
classDiagram
class WorktreeManager {
+create(repository, directory, branch, baseRef)
+remove(repository, directory, expectedBranch)
}
class GitHelper {
+git(repo, args)
}
WorktreeManager --> GitHelper : "uses"
```

**Diagram sources**
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)

**Section sources**
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)

### File Change Guard
- worktree-file-guard.check:
  - Ensures the provided directory is a Git worktree root belonging to the expected repository.
  - Requires affectedFiles array and normalizes entries.
  - Inspects git status and index to detect changes and symlinks.
  - Returns ok=false with unauthorized list when changes include files outside affectedFiles or symlinks.

```mermaid
flowchart TD
GStart["check(worktree, affectedFiles, repository)"] --> Root["Verify worktree root"]
Root --> Repo["Verify common git dir matches repository"]
Repo --> Affected["Normalize affectedFiles"]
Affected --> Status["git status --porcelain -z"]
Status --> Index["git ls-files --stage"]
Index --> Compare["Compare changed vs allowed"]
Compare --> Result["{ok, changed, unauthorized}"]
```

**Diagram sources**
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)

**Section sources**
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)

### Asynchronous Claude Runner
- async-claude-runner.run:
  - Spawns claude with bounded output and timeout.
  - Writes combined stdout/stderr to a log file.
  - Supports binArgsPrefix for direct binaries without invoking a shell.
  - Terminates process trees on timeout or errors; includes watchdog to settle promises.

```mermaid
sequenceDiagram
participant Caller as "Caller"
participant Runner as "async-claude-runner.js"
participant Child as "claude process"
Caller->>Runner : run({cwd, rulesFile, logFile, model, prompt, timeoutMs, maxOutputBytes})
Runner->>Child : spawn(bin, args, stdio pipes)
Child-->>Runner : stdout/stderr streams
Runner->>Runner : collect chunks, enforce byte limit
Child-->>Runner : close(code, signal)
Runner->>Runner : write log file
Runner-->>Caller : {code, stdout, stderr, signal}
```

**Diagram sources**
- [async-claude-runner.js:7-87](file://.agent/tools/async-claude-runner.js#L7-L87)

**Section sources**
- [async-claude-runner.js:7-87](file://.agent/tools/async-claude-runner.js#L7-L87)

### Transition to Reviewable State
- After parallelBuild completes successfully, the request branch is pointed at the staging commit.
- The worker’s review command computes the diff between parallelBaseCommit and parallelCommit and performs a review pass.
- finish does not merge automatically; it marks the request done and instructs the operator to review and merge manually.

```mermaid
flowchart TD
PB["parallelBuild succeeds"] --> SetBranch["Set request.branch to staging commit"]
SetBranch --> Review["review(id) computes diff"]
Review --> Verdict{"Verdict OK?"}
Verdict --> |No| Block["Block finish"]
Verdict --> |Yes| Finish["finish(id) marks done"]
Finish --> ManualMerge["Manual merge by operator"]
```

**Diagram sources**
- [worker.js:453-533](file://.agent/tools/worker.js#L453-L533)

**Section sources**
- [worker.js:453-533](file://.agent/tools/worker.js#L453-L533)

## Dependency Analysis
The parallel build relies on clear module boundaries:
- worker.js orchestrates validation, scheduling, and integration.
- task-decomposer.js provides robust DAG validation.
- safe-scheduler.js plans waves conservatively.
- staged-parallel-integration.js coordinates worktrees, guards, and staging.
- isolated-worktree-manager.js encapsulates Git worktree operations.
- worktree-file-guard.js enforces file-level safety.
- async-claude-runner.js manages bounded child processes.

```mermaid
graph LR
W["worker.js"] --> T["task-decomposer.js"]
W --> S["safe-scheduler.js"]
W --> I["staged-parallel-integration.js"]
I --> S
I --> M["isolated-worktree-manager.js"]
I --> G["worktree-file-guard.js"]
I --> R["async-claude-runner.js"]
```

**Diagram sources**
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [task-decomposer.js:8-28](file://.agent/tools/task-decomposer.js#L8-L28)
- [safe-scheduler.js:11-44](file://.agent/tools/safe-scheduler.js#L11-L44)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)
- [async-claude-runner.js:7-87](file://.agent/tools/async-claude-runner.js#L7-L87)

**Section sources**
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [task-decomposer.js:8-28](file://.agent/tools/task-decomposer.js#L8-L28)
- [safe-scheduler.js:11-44](file://.agent/tools/safe-scheduler.js#L11-L44)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [isolated-worktree-manager.js:19-40](file://.agent/tools/isolated-worktree-manager.js#L19-L40)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)
- [async-claude-runner.js:7-87](file://.agent/tools/async-claude-runner.js#L7-L87)

## Performance Considerations
- Concurrency control: maxParallel defaults to 2 and is constrained to 1–4. Use the smallest value that balances throughput and resource usage.
- Output bounds: async-claude-runner enforces maxOutputBytes to prevent memory pressure.
- Timeout protection: default timeoutMs protects against hung processes; adjust per environment.
- Worktree overhead: Each task creates a Git worktree; keep task counts reasonable and reuse staging where appropriate.
- Queue behavior: Waves ensure dependent tasks run sequentially while independent tasks run concurrently.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Node version too old: Ensure Node.js 18+. The parallelBuild function throws if older.
- Unsafe request ID or plan path: IDs and plan paths are strictly validated; fix naming and location.
- Plan hash mismatch: Regenerate and reapprove the task plan if it changed after approval.
- Repository not clean: Clear untracked or modified files before starting parallel builds.
- Unsafe affectedFiles: Ensure every task declares safe relative paths; normalizeFile rejects unsafe entries.
- Unauthorized changes: worktree-file-guard.check will reject modifications outside affectedFiles or symlinks.
- Wave failures: Any task failure aborts the wave; inspect logs and affected files, then retry.
- Staging conflicts: Cherry-pick conflicts abort the wave; resolve conflicts or split tasks further.
- Runner timeouts or output limits: Increase timeoutMs or maxOutputBytes cautiously; verify claude binary availability.

**Section sources**
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [safe-scheduler.js:11-44](file://.agent/tools/safe-scheduler.js#L11-L44)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)
- [async-claude-runner.js:7-87](file://.agent/tools/async-claude-runner.js#L7-L87)
- [runner-hardening.test.js:1-22](file://tests/runner-hardening.test.js#L1-L22)

## Conclusion
The Parallel Build System provides a safe, auditable way to execute approved tasks concurrently. It enforces strict validation, isolates work in Git worktrees, schedules waves conservatively, and collects results into a staging branch for human review. By default, it runs two tasks in parallel, but can be tuned within safe bounds. The final state is review-ready rather than auto-merged, ensuring operators retain control over production changes.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Practical Examples

- Parallel build setup
  - Prepare an approved project/update request with a hashed DAG plan inside the repository.
  - Ensure Node.js 18+ and a clean working tree.
  - Execute: node .agent/tools/worker.js parallel-build <id>.
  - The system creates a private workspace, runs waves of tasks concurrently, and publishes a staging branch.

- Workspace management
  - Private workspaces live under .agent/state/parallel-workspaces/<id>.
  - Per-task directories are created per wave and removed after completion.
  - Staging worktree remains for inspection until reviewed.

- Error handling
  - Validate Node version, request status, plan hash, and affectedFiles early.
  - Inspect logs written per task under .agent/state/runs.
  - Fix unsafe affectedFiles or dependency cycles before retrying.

- Relationship between parallel tasks and the final staged branch
  - Each successful task commits only its declared affected files.
  - Waves are cherry-picked into agent009/stage-<runId>.
  - The request branch is pointed at the staging commit; review and manual merge follow.

**Section sources**
- [worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [staged-parallel-integration.js:24-99](file://.agent/tools/staged-parallel-integration.js#L24-L99)
- [async-claude-runner.js:7-87](file://.agent/tools/async-claude-runner.js#L7-L87)