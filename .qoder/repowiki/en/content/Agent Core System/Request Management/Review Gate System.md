# Review Gate System

<cite>
**Referenced Files in This Document**
- [worker.js](file://.agent/tools/worker.js)
- [memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [review-rules.md](file://.agent/prompts/review-rules.md)
- [workflow.test.js](file://.agent/ui/test/workflow.test.js)
- [worktree-file-guard.js](file://.agent/tools/worktree-file-guard.js)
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
The Review Gate System provides independent verification of agent-generated code before it is committed. It enforces a strict workflow: build on an isolated branch, review the diff against the approved plan, record a verdict, and only finalize when the verdict is OK. The system includes:
- A review command that validates diffs, generates a report using Claude Code, and determines a verdict (OK, BLOCKER, or NONE).
- A finish command that refuses to commit unless the request has been reviewed with an OK verdict and no changes occurred after the review.
- Diff size limitations through REVIEW_LIMIT to keep reviews tractable.
- Integration with the memory distiller for BLOCKER verdicts to extract lessons and proposals.
- Security measures that prevent unauthorized commits, including Git tree comparison, parallel build diff handling, and worktree file guards.

This document explains the implementation details, data flows, security controls, and practical workflows.

## Project Structure
The Review Gate System lives primarily under .agent/tools and integrates with prompts and tests:
- worker.js implements run-once, review, finish, parallelBuild, and the core safety checks.
- memory-distiller.js turns blocking reviews into lessons and proposals without touching decisions or requests.
- review-rules.md defines the fixed prompt rules used by the reviewer model.
- Tests in workflow.test.js validate end-to-end behavior, including post-review change detection and verdict parsing.
- worktree-file-guard.js and staged-parallel-integration.js enforce safe parallel execution and staged diff handling.

```mermaid
graph TB
subgraph "Worker"
W["worker.js<br/>run-once / review / finish"]
end
subgraph "Memory Distiller"
D["memory-distiller.js<br/>afterReview / checkFailed / afterFinish"]
end
subgraph "Prompts"
R["review-rules.md"]
end
subgraph "Parallel Safety"
G["worktree-file-guard.js"]
S["staged-parallel-integration.js"]
end
subgraph "Tests"
T["workflow.test.js"]
end
W --> R
W --> D
W --> G
W --> S
T --> W
T --> D
```

**Diagram sources**
- [worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [review-rules.md:1-10](file://.agent/prompts/review-rules.md#L1-L10)
- [worktree-file-guard.js:103-144](file://.agent/tools/worktree-file-guard.js#L103-L144)
- [staged-parallel-integration.js:49-69](file://.agent/tools/staged-parallel-integration.js#L49-L69)
- [workflow.test.js:1-289](file://.agent/ui/test/workflow.test.js#L1-L289)

**Section sources**
- [worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [review-rules.md:1-10](file://.agent/prompts/review-rules.md#L1-L10)
- [workflow.test.js:1-289](file://.agent/ui/test/workflow.test.js#L1-L289)

## Core Components
- Review command: Validates state, computes diff (cached or parallel), enforces REVIEW_LIMIT, invokes Claude Code with review rules, parses verdict, records review artifacts, and triggers memory distillation for BLOCKER.
- Finish command: Enforces reviewed status and OK verdict, verifies current branch and tree integrity, refuses if files changed after review, commits only staged changes matching the reviewed tree, and updates request state.
- Memory distiller: Extracts lessons from blocking reviews, proposes rules after repeated occurrences, and marks lessons confirmed after successful finish.
- Parallel build integration: Uses separate worktrees, validates affected files, stages only declared paths, and ensures final index matches allowed files.
- Security guards: Reject symlinks, validate repository identity, restrict paths, and ensure only approved branches are touched.

**Section sources**
- [worker.js:453-533](file://.agent/tools/worker.js#L453-L533)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [staged-parallel-integration.js:49-69](file://.agent/tools/staged-parallel-integration.js#L49-L69)
- [worktree-file-guard.js:103-144](file://.agent/tools/worktree-file-guard.js#L103-L144)

## Architecture Overview
The Review Gate System orchestrates a secure pipeline from build to review to finish:

```mermaid
sequenceDiagram
participant Operator as "Operator"
participant Worker as "worker.js"
participant Git as "Git Repository"
participant Claude as "Claude Code"
participant Distill as "memory-distiller.js"
Operator->>Worker : run-once <id>
Worker->>Git : create branch agent/<id>, build steps
Git-->>Worker : built status + baseBranch
Operator->>Worker : review <id>
Worker->>Git : compute diff (cached or parallel)
Worker->>Worker : enforce REVIEW_LIMIT
Worker->>Claude : prompt with plan + diff + review rules
Claude-->>Worker : review text
Worker->>Worker : parse VERDICT (first line only)
alt verdict == BLOCKER
Worker->>Distill : afterReview(request, reviewText, diff)
Distill-->>Worker : lessons recorded
else verdict == OK or NONE
Worker-->>Operator : verdict recorded
end
Operator->>Worker : finish <id>
Worker->>Worker : verify reviewed + OK
Worker->>Git : compare write-tree vs reviewedTree
alt changes detected
Worker-->>Operator : refuse commit
else no changes
Worker->>Git : commit staged changes on agent/<id>
Worker->>Distill : afterFinish(request)
Worker-->>Operator : finished on branch (not merged)
end
```

**Diagram sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [worker.js:453-533](file://.agent/tools/worker.js#L453-L533)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

## Detailed Component Analysis

### Review Command Implementation
The review command performs these steps:
- Validate request status (built or reviewed).
- For non-parallel builds, stage all changes; for parallel builds, validate branch identity and compute diff between base and staging commits.
- Compute reviewedTree (non-parallel) to lock down what is being reviewed.
- Enforce diff size limit via REVIEW_LIMIT.
- Build prompt with plan file path and diff, then invoke Claude Code with review rules.
- Parse verdict from first line only; default to NONE if not found.
- Record review output and update request state with verdict and reviewedTree.
- If BLOCKER, call distill to extract lessons.

```mermaid
flowchart TD
Start([Start review]) --> CheckStatus{"Request status built or reviewed?"}
CheckStatus --> |No| FailStatus["Exit with error"]
CheckStatus --> |Yes| StageOrValidate{"parallelStaged?"}
StageOrValidate --> |No| AddAll["git add -A"]
StageOrValidate --> |Yes| ValidateCommits["Validate parallelBaseCommit and parallelCommit"]
ValidateCommits --> DiffParallel["git diff base..commit"]
AddAll --> WriteTree["git write-tree -> reviewedTree"]
DiffParallel --> SizeCheck{"diff.length <= REVIEW_LIMIT?"}
WriteTree --> SizeCheck
SizeCheck --> |No| RefuseLimit["Refuse: split changes"]
SizeCheck --> |Yes| Prompt["Build prompt with plan + diff"]
Prompt --> RunClaude["Invoke Claude Code with review rules"]
RunClaude --> ParseVerdict["Parse first-line VERDICT"]
ParseVerdict --> UpdateState["Update request: reviewed + verdict + reviewedTree"]
UpdateState --> VerdictCheck{"verdict == BLOCKER?"}
VerdictCheck --> |Yes| Distill["distill(request, reviewText, diff)"]
VerdictCheck --> |No| Done([Done])
Distill --> Done
```

**Diagram sources**
- [worker.js:453-498](file://.agent/tools/worker.js#L453-L498)
- [review-rules.md:1-10](file://.agent/prompts/review-rules.md#L1-L10)

**Section sources**
- [worker.js:453-498](file://.agent/tools/worker.js#L453-L498)
- [review-rules.md:1-10](file://.agent/prompts/review-rules.md#L1-L10)

### Verdict Parsing Logic
- Only the first line counts: a verdict quoted later in findings must not decide.
- Accepts OK or BLOCKER; defaults to NONE otherwise.
- Tests confirm that a verdict appearing after other lines results in NONE.

```mermaid
flowchart TD
Input(["Review text"]) --> FirstLine["Extract first line"]
FirstLine --> Match{"Matches 'VERDICT: OK' or 'VERDICT: BLOCKER'?"}
Match --> |Yes| SetVerdict["Set verdict"]
Match --> |No| DefaultNone["Set verdict = NONE"]
SetVerdict --> Output(["Verdict"])
DefaultNone --> Output
```

**Diagram sources**
- [worker.js:198-202](file://.agent/tools/worker.js#L198-L202)
- [workflow.test.js:233-239](file://.agent/ui/test/workflow.test.js#L233-L239)

**Section sources**
- [worker.js:198-202](file://.agent/tools/worker.js#L198-L202)
- [workflow.test.js:233-239](file://.agent/ui/test/workflow.test.js#L233-L239)

### Diff Size Limitation (REVIEW_LIMIT)
- REVIEW_LIMIT is defined locally in worker.js to cap diff length passed to the reviewer.
- Exceeding the limit causes the review to be refused, instructing operators to split changes into smaller tasks.
- Applies to both cached diff (non-parallel) and parallel diff computed between commits.

**Section sources**
- [worker.js:31-31](file://.agent/tools/worker.js#L31-L31)
- [worker.js:480-480](file://.agent/tools/worker.js#L480-L480)

### Parallel Build Diff Handling
- Parallel builds stage changes in a separate branch and store base and staging commit identities.
- During review, the worker validates commit identities, computes diff between them, and rejects empty diffs.
- After parallel build, the worker updates request state with parallelStaged flags and commit IDs.
- Staged parallel integration enforces that only declared affected files are staged and validated via worktree guard.

```mermaid
sequenceDiagram
participant Worker as "worker.js"
participant Git as "Git"
participant Guard as "worktree-file-guard.js"
participant Integration as "staged-parallel-integration.js"
Worker->>Integration : run(plan, options)
Integration->>Git : create worktree per task
Integration->>Guard : check(dir, affectedFiles, repo)
Guard-->>Integration : ok/unauthorized
Integration->>Git : add affected files only
Integration->>Git : commit task
Integration-->>Worker : stagingBranch + completed
Worker->>Git : publish branch agent/<id>
Worker->>Worker : update request with parallelCommit/baseCommit
```

**Diagram sources**
- [worker.js:387-451](file://.agent/tools/worker.js#L387-L451)
- [staged-parallel-integration.js:49-69](file://.agent/tools/staged-parallel-integration.js#L49-L69)
- [worktree-file-guard.js:103-144](file://.agent/tools/worktree-file-guard.js#L103-L144)

**Section sources**
- [worker.js:387-451](file://.agent/tools/worker.js#L387-L451)
- [staged-parallel-integration.js:49-69](file://.agent/tools/staged-parallel-integration.js#L49-L69)
- [worktree-file-guard.js:103-144](file://.agent/tools/worktree-file-guard.js#L103-L144)

### Memory Distiller Integration for BLOCKER Verdicts
- When verdict is BLOCKER, the worker calls distill to extract lessons from the review text and diff.
- The distiller parses lessons, limits items per review, filters categories, and records lessons with signatures.
- Repeated lessons can become proposals for user-decided rules; decisions are never written by the distiller.
- After a successful finish, lessons associated with the request are marked confirmed.

```mermaid
flowchart TD
Blocker(["BLOCKER verdict"]) --> DistillCall["distill(id, reviewText, diff)"]
DistillCall --> ExtractFiles["Extract changed files from diff"]
ExtractFiles --> RunModel["Run distill prompt with review text"]
RunModel --> ParseLessons["parse(raw) -> lessons[]"]
ParseLessons --> Record["record(request, items)"]
Record --> Propose{"occurrences >= PROPOSE_AT?"}
Propose --> |Yes| SaveProposals["save proposals"]
Propose --> |No| SkipPropose["skip proposal"]
SaveProposals --> End([End])
SkipPropose --> End
```

**Diagram sources**
- [worker.js:183-194](file://.agent/tools/worker.js#L183-L194)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

**Section sources**
- [worker.js:183-194](file://.agent/tools/worker.js#L183-L194)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

### Finish Command Validation and Commit Safety
- Finish requires status reviewed and verdict OK.
- For parallel builds, it verifies the branch did not change since review and marks done without merging.
- For non-parallel builds, it ensures the folder is on the correct agent branch, compares write-tree to reviewedTree, and refuses if any changes occurred after review.
- Commits only staged changes matching the reviewed tree, then returns to base branch and updates request state.

```mermaid
flowchart TD
Start([Start finish]) --> CheckReviewed{"status == reviewed?"}
CheckReviewed --> |No| FailNotReviewed["Exit with error"]
CheckReviewed --> |Yes| CheckVerdict{"verdict == OK?"}
CheckVerdict --> |No| FailVerdict["Exit with error"]
CheckVerdict --> |Yes| ParallelCheck{"parallelStaged?"}
ParallelCheck --> |Yes| VerifyBranch["Verify branch unchanged"]
VerifyBranch --> MarkDone["Mark done, learn afterFinish"]
ParallelCheck --> |No| BranchCheck{"branch starts with agent/ and current branch matches?"}
BranchCheck --> |No| FailBranch["Exit with error"]
BranchCheck --> |Yes| AddAll["git add -A"]
AddAll --> CompareTree{"write-tree == reviewedTree?"}
CompareTree --> |No| RefuseChanges["Refuse: files changed after review"]
CompareTree --> |Yes| StageCheck{"staged changes exist?"}
StageCheck --> |No| ReturnToBase["Return to base branch"]
StageCheck --> |Yes| Commit["Commit staged changes"]
Commit --> ReturnToBase
ReturnToBase --> Learn["learn afterFinish"]
Learn --> Done([Done])
```

**Diagram sources**
- [worker.js:500-533](file://.agent/tools/worker.js#L500-L533)

**Section sources**
- [worker.js:500-533](file://.agent/tools/worker.js#L500-L533)

### Security Measures Preventing Unauthorized Commits
- Branch isolation: All work occurs on agent/<id> branches; main/master is never modified by the worker.
- Tree comparison: finish compares write-tree to reviewedTree to detect post-review changes.
- Parallel validation: Commit identities are validated; diffs are checked for emptiness; only declared affected files are staged.
- Worktree guards: Reject symlinks, validate repository identity, and ensure worktree root correctness.
- Permissions: Settings deny git push, merge, hard reset, and secret reads; agent cannot commit from its own session.

**Section sources**
- [worker.js:264-384](file://.agent/tools/worker.js#L264-L384)
- [worker.js:500-533](file://.agent/tools/worker.js#L500-L533)
- [worktree-file-guard.js:103-144](file://.agent/tools/worktree-file-guard.js#L103-L144)
- [workflow.test.js:189-196](file://.agent/ui/test/workflow.test.js#L189-L196)

## Dependency Analysis
The Review Gate System depends on several modules:
- worker.js depends on server.js for request management, route.js for model selection, memory.js for rules, and memory-distiller.js for lesson extraction.
- memory-distiller.js depends on memory.js for pattern validation and storage.
- Parallel integration depends on worktree-file-guard.js for file safety and staged-parallel-integration.js for orchestration.
- Tests depend on worker.js and memory-distiller.js to validate end-to-end behavior.

```mermaid
graph TB
W["worker.js"] --> S["server.js"]
W --> R["route.js"]
W --> M["memory.js"]
W --> D["memory-distiller.js"]
D --> M
W --> G["worktree-file-guard.js"]
W --> I["staged-parallel-integration.js"]
T["workflow.test.js"] --> W
T --> D
```

**Diagram sources**
- [worker.js:22-35](file://.agent/tools/worker.js#L22-L35)
- [memory-distiller.js:9-18](file://.agent/tools/memory-distiller.js#L9-L18)
- [workflow.test.js:14-18](file://.agent/ui/test/workflow.test.js#L14-L18)

**Section sources**
- [worker.js:22-35](file://.agent/tools/worker.js#L22-L35)
- [memory-distiller.js:9-18](file://.agent/tools/memory-distiller.js#L9-L18)
- [workflow.test.js:14-18](file://.agent/ui/test/workflow.test.js#L14-L18)

## Performance Considerations
- REVIEW_LIMIT caps diff size to keep model prompts manageable and reduce token usage.
- Parallel builds isolate tasks in worktrees, limiting interference and enabling controlled concurrency.
- Memory distiller limits lessons per review and uses hashing to deduplicate repeated issues.
- Monitoring events log phases and models for observability without impacting performance significantly.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Request not built yet: Ensure run-once succeeded and status is built or reviewed before calling review.
- Diff exceeds REVIEW_LIMIT: Split changes into smaller tasks or reduce scope of affected files.
- Verdict NONE: Confirm the first line contains exactly "VERDICT: OK" or "VERDICT: BLOCKER".
- Finish refused due to changes: Re-run review to capture new state; do not modify files after review.
- Parallel branch changed: Re-run parallel build or ensure commit identities match stored values.
- Lessons not recorded: Verify BLOCKER verdict and that distill ran successfully; check logs in runs directory.

**Section sources**
- [worker.js:453-498](file://.agent/tools/worker.js#L453-L498)
- [worker.js:500-533](file://.agent/tools/worker.js#L500-L533)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

## Conclusion
The Review Gate System enforces a secure, auditable workflow for agent-generated code. By isolating work on dedicated branches, validating diffs against plans, enforcing strict verdict parsing, limiting diff sizes, and integrating with a memory distiller for continuous learning, it ensures that only approved, verified changes are finalized. The finish command’s tree comparison and branch checks provide strong guarantees against unauthorized modifications, while parallel build safeguards maintain safety across concurrent tasks. Operators should follow the recommended workflows to achieve reliable, secure outcomes.

[No sources needed since this section summarizes without analyzing specific files]