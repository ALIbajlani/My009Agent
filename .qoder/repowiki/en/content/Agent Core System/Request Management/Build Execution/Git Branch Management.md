# Git Branch Management

<cite>
**Referenced Files in This Document**
- [worker.js](file://.agent/tools/worker.js)
- [isolated-worktree-manager.js](file://.agent/tools/isolated-worktree-manager.js)
- [worktree-file-guard.js](file://.agent/tools/worktree-file-guard.js)
- [staged-parallel-integration.js](file://.agent/tools/staged-parallel-integration.js)
- [workflow.test.js](file://.agent/ui/test/workflow.test.js)
- [settings.json](file://.claude/settings.json)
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
This document explains the isolated development workflow built around per-request branches named agent/<id>. It covers the full branch lifecycle: repository initialization, branch creation and switching, verification, review, commit, and cleanup. It documents the ensureRepo function that initializes repositories with an initial commit, the currentBranch function for branch detection, and the safety checks that prevent operations on base branches. It also details Git command execution, error handling, branch existence verification, and the identity configuration used for commits (user.name=Agent 009, user.email=agent009@local). Practical examples illustrate branch workflows, error scenarios, repository initialization, and how request IDs map to branch names.

## Project Structure
The Git branch management logic is implemented primarily in the worker tool and supporting utilities:
- The worker orchestrates the end-to-end flow: initialize repo, detect base branch, create or switch to agent/<id>, run builds, review, and finish.
- Isolated worktrees are created and removed by a dedicated manager.
- A guard validates that changes stay within declared affected files and belong to the expected repository.
- Parallel integration uses worktrees and staged branches while preserving the checked-out project branch.
- Tests validate behavior such as working on agent/<id>, refusing unsafe operations, and returning to the base branch after finishing.

```mermaid
graph TB
Worker["worker.js<br/>runOnce / review / finish"] --> GitExec["git() helper"]
Worker --> EnsureRepo["ensureRepo(folder)"]
Worker --> CurrentBranch["currentBranch(folder)"]
Worker --> Guard["worktree-file-guard.js"]
Worker --> WTManager["isolated-worktree-manager.js"]
Worker --> Parallel["staged-parallel-integration.js"]
Settings[".claude/settings.json<br/>permissions allow/deny"] --> Worker
```

**Diagram sources**
- [worker.js:56-72](file://.agent/tools/worker.js#L56-L72)
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)
- [isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)
- [worktree-file-guard.js:1-145](file://.agent/tools/worktree-file-guard.js#L1-L145)
- [staged-parallel-integration.js:28-69](file://.agent/tools/staged-parallel-integration.js#L28-L69)
- [settings.json:101-132](file://.claude/settings.json#L101-L132)

**Section sources**
- [worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)
- [worktree-file-guard.js:1-145](file://.agent/tools/worktree-file-guard.js#L1-L145)
- [staged-parallel-integration.js:28-69](file://.agent/tools/staged-parallel-integration.js#L28-L69)
- [settings.json:101-132](file://.claude/settings.json#L101-L132)
- [workflow.test.js:119-179](file://.agent/ui/test/workflow.test.js#L119-L179)

## Core Components
- Git command execution wrapper: spawns git with cwd and returns structured results including code, stdout, stderr.
- Repository initialization: ensures .git exists and creates an initial commit so branches have a base.
- Branch detection: reads the current branch name from HEAD.
- Identity configuration: sets user.name and user.email for all commits made by the system.
- Safety checks:
  - Refuses to commit unless on the correct agent/<id> branch.
  - Verifies reviewed tree matches before committing.
  - Validates worktree ownership and restricts changed files to declared affectedFiles.
  - Denies dangerous operations via permissions (push, merge, reset --hard).

Key responsibilities:
- ensureRepo: initialize repository and initial commit if missing.
- currentBranch: detect base branch before switching to agent/<id>.
- Branch switching: create or checkout agent/<id> based on existence.
- Review and finish: enforce review verdict and branch correctness; commit only on agent/<id>; return to base branch after finish.

**Section sources**
- [worker.js:56-72](file://.agent/tools/worker.js#L56-L72)
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)
- [worker.js:500-533](file://.agent/tools/worker.js#L500-L533)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)
- [settings.json:101-132](file://.claude/settings.json#L101-L132)

## Architecture Overview
The isolated development workflow enforces one branch per request and prevents accidental modifications to the base branch. The worker coordinates repository setup, branch switching, building, reviewing, and finishing. Worktrees isolate parallel tasks without touching the checked-out project branch. A guard ensures changes remain scoped to declared files and the correct repository.

```mermaid
sequenceDiagram
participant User as "Operator"
participant Worker as "worker.js"
participant Git as "Git CLI"
participant Guard as "worktree-file-guard.js"
participant WT as "isolated-worktree-manager.js"
User->>Worker : run-once
Worker->>Git : init (if needed)
Worker->>Git : add + commit (initial state)
Worker->>Git : rev-parse --abbrev-ref HEAD (base)
Worker->>Git : rev-parse --verify agent/<id>
alt branch exists
Worker->>Git : checkout -q agent/<id>
else branch does not exist
Worker->>Git : checkout -q -b agent/<id>
end
Worker->>Worker : update status running
Note over Worker,Git : Build steps run on agent/<id>
User->>Worker : review <id>
Worker->>Git : diff against base or parallel commits
Worker->>Worker : record verdict
User->>Worker : finish <id>
Worker->>Git : verify on agent/<id> and reviewed tree
Worker->>Git : commit on agent/<id>
Worker->>Git : checkout -q baseBranch
```

**Diagram sources**
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)
- [worker.js:453-498](file://.agent/tools/worker.js#L453-L498)
- [worker.js:500-533](file://.agent/tools/worker.js#L500-L533)

## Detailed Component Analysis

### Repository Initialization and Base Branch Detection
- ensureRepo:
  - Creates .git if missing.
  - Adds all files and makes an initial empty commit when HEAD does not exist, ensuring branches have a base.
- currentBranch:
  - Reads the short branch name from HEAD.
  - Used to capture the base branch before switching to agent/<id>.

```mermaid
flowchart TD
Start(["Function Entry"]) --> CheckGit["Check for .git directory"]
CheckGit --> HasGit{"Has .git?"}
HasGit --> |No| Init["git init -q"]
HasGit --> |Yes| CheckHead["git rev-parse --verify HEAD"]
Init --> CheckHead
CheckHead --> HeadExists{"HEAD exists?"}
HeadExists --> |No| AddAll["git add -A"]
AddAll --> CommitInit["git commit -q --allow-empty -m 'Initial state'"]
CommitInit --> End(["Repository ready"])
HeadExists --> |Yes| End
```

**Diagram sources**
- [worker.js:66-72](file://.agent/tools/worker.js#L66-L72)

**Section sources**
- [worker.js:61-72](file://.agent/tools/worker.js#L61-L72)

### Branch Creation, Switching, and Verification
- Branch naming: agent/<request.id>.
- Existence check: git rev-parse --verify agent/<id>.
- Switching:
  - If branch exists: checkout -q agent/<id>.
  - Else: checkout -q -b agent/<id>.
- Error handling:
  - On failure to switch, updates request status to failed and exits with an error message.
- Post-switch:
  - Updates request status to running and records baseBranch.

```mermaid
flowchart TD
Start(["Start run-once"]) --> Ensure["ensureRepo(folder)"]
Ensure --> Base["currentBranch(folder) -> base"]
Base --> Exists{"agent/<id> exists?"}
Exists --> |Yes| Checkout["git checkout -q agent/<id>"]
Exists --> |No| Create["git checkout -q -b agent/<id>"]
Checkout --> SwitchOK{"Switch success?"}
Create --> SwitchOK
SwitchOK --> |No| Fail["update failed + die"]
SwitchOK --> |Yes| Running["update running + monitor event"]
Running --> Build["Build steps on agent/<id>"]
```

**Diagram sources**
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)

**Section sources**
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)

### Safety Checks Preventing Operations on Base Branches
- Finish validation:
  - Requires status reviewed and verdict OK.
  - Ensures the folder is currently on the exact agent/<id> branch.
  - Compares write-tree against recorded reviewedTree to reject post-review changes.
  - Commits only if there are staged changes; otherwise no-op commit.
  - After finishing, switches back to baseBranch so the project folder shows released state.
- Permissions:
  - Deny rules block git push, git merge, git rebase, git reset --hard, recursive deletes, and reading sensitive files.
- Worktree guard:
  - Verifies worktree root belongs to the expected repository.
  - Rejects unauthorized file changes outside affectedFiles.
  - Detects symlinks and renamed paths in index.

```mermaid
flowchart TD
Start(["finish(id)"]) --> Status{"status == reviewed && verdict == OK?"}
Status --> |No| DieStatus["die: not reviewed or verdict not OK"]
Status --> |Yes| BranchCheck{"on agent/<id>?"}
BranchCheck --> |No| DieBranch["die: not on requested branch"]
BranchCheck --> |Yes| TreeCheck{"write-tree matches reviewedTree?"}
TreeCheck --> |No| DieChanges["die: files changed after review"]
TreeCheck --> |Yes| Staged{"any staged changes?"}
Staged --> |No| SkipCommit["no commit"]
Staged --> |Yes| Commit["git commit -q -m 'agent <id>: ...'"]
Commit --> ReturnBase["checkout -q baseBranch"]
SkipCommit --> ReturnBase
ReturnBase --> Done(["Request done"])
```

**Diagram sources**
- [worker.js:500-533](file://.agent/tools/worker.js#L500-L533)
- [settings.json:101-132](file://.claude/settings.json#L101-L132)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)

**Section sources**
- [worker.js:500-533](file://.agent/tools/worker.js#L500-L533)
- [settings.json:101-132](file://.claude/settings.json#L101-L132)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)

### Git Command Execution and Error Handling
- git(cwd, args):
  - Spawns git with cwd set to the target folder.
  - Returns { code, out, err } with normalized output trimming.
  - Treats null status as non-zero exit code.
- Error propagation:
  - Branch switch failures update request status and terminate with a descriptive message.
  - Review and finish commands call die on invalid states or mismatches.
  - Worktree manager throws errors on invalid arguments or mismatched roots.
  - Guard throws on repository mismatch, unsafe affectedFiles, or malformed status.

```mermaid
classDiagram
class Worker {
+git(cwd, args) Result
+ensureRepo(folder) void
+currentBranch(folder) string
+runOnce() void
+review(id) void
+finish(id) void
}
class GitHelper {
+spawnSync("git", args, options) ProcessResult
}
class WorktreeGuard {
+check(worktree, affectedFiles, expectedRepository) Inspection
}
class WorktreeManager {
+create(repository, directory, branch, baseRef) WorktreeInfo
+remove(repository, directory, expectedBranch) boolean
}
Worker --> GitHelper : "uses"
Worker --> WorktreeGuard : "validates changes"
Worker --> WorktreeManager : "creates/removes worktrees"
```

**Diagram sources**
- [worker.js:56-72](file://.agent/tools/worker.js#L56-L72)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)
- [isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)

**Section sources**
- [worker.js:56-72](file://.agent/tools/worker.js#L56-L72)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)
- [isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)

### Identity Configuration and Commit Authorship
- Identity constant:
  - user.name=Agent 009
  - user.email=agent009@local
- Usage:
  - Passed into git commit calls during initial commit and final commit on agent/<id>.
  - Also used in parallel task commits within staged integration.

Practical implications:
- All commits authored by the system carry consistent identity metadata.
- Auditing and attribution are straightforward due to uniform author fields.

**Section sources**
- [worker.js:36](file://.agent/tools/worker.js#L36)
- [worker.js:66-72](file://.agent/tools/worker.js#L66-L72)
- [worker.js:518-526](file://.agent/tools/worker.js#L518-L526)
- [staged-parallel-integration.js:66](file://.agent/tools/staged-parallel-integration.js#L66)

### Relationship Between Request IDs and Branch Names
- Branch naming convention: agent/<request.id>.
- Mapping:
  - Request id becomes the suffix of the branch name.
  - Example: request id req-u maps to branch agent/req-u.
- Verification:
  - Tests assert that after building an approved request, the current branch is agent/<id>.
  - Finish refuses to commit unless the current branch equals the stored agent/<id> branch.

**Section sources**
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)
- [workflow.test.js:171-179](file://.agent/ui/test/workflow.test.js#L171-L179)

### Practical Examples

- Repository initialization:
  - When a folder lacks .git, ensureRepo runs git init and adds an initial empty commit so branches can be created safely.
  - If HEAD does not exist, it stages all files and commits with the configured identity.

- Branch creation workflow:
  - run-once ensures repo, captures base branch, checks for agent/<id>, creates or switches to it, updates status to running, and proceeds with build steps.

- Error scenarios:
  - Branch switch failure: updates request status to failed and terminates with an error message.
  - Finish without review: refused with a clear error.
  - Changes after review: refused; requires re-running review.
  - Not on agent/<id>: refused; must be on the correct branch.

- Cleanup and return to base:
  - After successful finish, the worker switches back to baseBranch so the project folder reflects the released state by default.

- Parallel isolation:
  - Uses worktrees to isolate tasks; never touches the checked-out project branch.
  - Staging branch and per-task branches follow strict naming and validation.

**Section sources**
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)
- [worker.js:500-533](file://.agent/tools/worker.js#L500-L533)
- [workflow.test.js:119-179](file://.agent/ui/test/workflow.test.js#L119-L179)
- [staged-parallel-integration.js:28-69](file://.agent/tools/staged-parallel-integration.js#L28-L69)

## Dependency Analysis
The worker depends on:
- Git CLI for all repository operations.
- Worktree manager for creating and removing isolated worktrees.
- Guard for validating worktree integrity and change scope.
- Settings for permission enforcement.

```mermaid
graph LR
Worker["worker.js"] --> Git["Git CLI"]
Worker --> Guard["worktree-file-guard.js"]
Worker --> WT["isolated-worktree-manager.js"]
Worker --> Settings[".claude/settings.json"]
Worker --> Parallel["staged-parallel-integration.js"]
```

**Diagram sources**
- [worker.js:56-72](file://.agent/tools/worker.js#L56-L72)
- [worktree-file-guard.js:1-145](file://.agent/tools/worktree-file-guard.js#L1-L145)
- [isolated-worktree-manager.js:1-42](file://.agent/tools/isolated-worktree-manager.js#L1-L42)
- [settings.json:101-132](file://.claude/settings.json#L101-L132)
- [staged-parallel-integration.js:28-69](file://.agent/tools/staged-parallel-integration.js#L28-L69)

**Section sources**
- [worker.js:1-571](file://.agent/tools/worker.js#L1-L571)
- [settings.json:101-132](file://.claude/settings.json#L101-L132)

## Performance Considerations
- Git operations are synchronous and buffered; large outputs are trimmed to avoid memory pressure.
- Initial commit avoids unnecessary work by checking HEAD existence first.
- Worktree creation resolves immutable commits before adding worktrees, reducing ambiguity.
- Guard inspects status and index efficiently using porcelain output and null-delimited parsing.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Branch switch fails:
  - Cause: Git error during checkout or branch creation.
  - Action: Inspect the error message; ensure the repository is valid and accessible.
- Finish refused:
  - Cause: Missing review, incorrect verdict, or not on agent/<id>.
  - Action: Run review, ensure verdict is OK, and confirm current branch is agent/<id>.
- Changes after review rejected:
  - Cause: Working tree differs from reviewed tree.
  - Action: Re-run review to capture the new state.
- Worktree repository mismatch:
  - Cause: Guard detected a foreign repository.
  - Action: Ensure the worktree belongs to the expected repository.
- Unauthorized changes:
  - Cause: Changes outside affectedFiles or symlinks detected.
  - Action: Restrict edits to declared files and remove unauthorized symlinks.

**Section sources**
- [worker.js:277-289](file://.agent/tools/worker.js#L277-L289)
- [worker.js:500-533](file://.agent/tools/worker.js#L500-L533)
- [worktree-file-guard.js:8-139](file://.agent/tools/worktree-file-guard.js#L8-L139)

## Conclusion
The Git branch management system enforces a safe, isolated workflow where each request operates on its own agent/<id> branch. Repository initialization guarantees a base commit, branch switching ensures isolation, and safety checks prevent accidental modifications to base branches. Identity configuration standardizes authorship across commits. The combination of review gates, permission denials, and worktree guards provides robust protection against unintended changes. Operators should rely on the worker’s commands to maintain consistency and auditability throughout the lifecycle.

[No sources needed since this section summarizes without analyzing specific files]