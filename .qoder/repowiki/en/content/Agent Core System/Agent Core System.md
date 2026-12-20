# Agent Core System

<cite>
**Referenced Files in This Document**
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
- [README.md](file://README.md)
- [.claude/settings.json](file://.claude/settings.json)
- [.agent/tools/worker.js](file://.agent/tools/worker.js)
- [.agent/tools/requests.js](file://.agent/tools/requests.js)
- [.agent/tools/route.js](file://.agent/tools/route.js)
- [.agent/tools/memory.js](file://.agent/tools/memory.js)
- [.agent/tools/memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [.agent/ui/server.js](file://.agent/ui/server.js)
- [.agent/hooks/requests-inbox.js](file://.agent/hooks/requests-inbox.js)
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
The Agent Core System is a local-first workflow that turns user requests into reviewed, branch-isolated changes while keeping costs low and decisions auditable. It provides:
- A request lifecycle with plan generation, approval, build, review, and finish gates.
- Automatic model routing across Haiku, Sonnet, and Opus based on task complexity.
- A learning memory system that converts repeated lessons into signed, approved rules.
- A worker that runs builds without an interactive session, plus hooks that integrate with Claude Code.

This document explains the end-to-end flow, component responsibilities, configuration, and practical usage patterns.

## Project Structure
The core runtime lives under `.agent/tools`, with UI, hooks, and state files coordinating behavior:
- `.agent/tools`: Worker, request manager, model router, memory, and distiller.
- `.agent/ui`: Control panel server that edits settings, skills, modes, hooks, and requests.
- `.agent/hooks`: Claude Code hooks for inbox, commit checks, graph refresh, and companion events.
- `.agent/state`: Request registry, agent settings, hook registry, event logs, and review artifacts.
- `.claude/settings.json`: Hook registration and permission policy.

```mermaid
graph TB
subgraph "Control Panel"
UI[".agent/ui/server.js"]
end
subgraph "Agent Tools"
WRK[".agent/tools/worker.js"]
REQ[".agent/tools/requests.js"]
ROUTE[".agent/tools/route.js"]
MEM[".agent/tools/memory.js"]
DIST[".agent/tools/memory-distiller.js"]
end
subgraph "Claude Code Hooks"
INBOX[".agent/hooks/requests-inbox.js"]
SETTINGS[".claude/settings.json"]
end
subgraph "State and Artifacts"
STATE[".agent/state/*"]
PROMPTS[".agent/prompts/*.md"]
end
UI --> STATE
UI --> SETTINGS
UI --> PROMPTS
REQ --> STATE
WRK --> STATE
WRK --> ROUTE
WRK --> MEM
WRK --> DIST
WRK --> PROMPTS
INBOX --> STATE
INBOX --> MEM
INBOX --> SETTINGS
```

**Diagram sources**
- [.agent/ui/server.js:1-100](file://.agent/ui/server.js#L1-L100)
- [.agent/tools/worker.js:1-60](file://.agent/tools/worker.js#L1-L60)
- [.agent/tools/requests.js:1-30](file://.agent/tools/requests.js#L1-L30)
- [.agent/tools/route.js:1-30](file://.agent/tools/route.js#L1-L30)
- [.agent/tools/memory.js:1-35](file://.agent/tools/memory.js#L1-L35)
- [.agent/tools/memory-distiller.js:1-25](file://.agent/tools/memory-distiller.js#L1-L25)
- [.agent/hooks/requests-inbox.js:1-25](file://.agent/hooks/requests-inbox.js#L1-L25)
- [.claude/settings.json:1-40](file://.claude/settings.json#L1-L40)

**Section sources**
- [README.md:1-75](file://README.md#L1-L75)
- [AGENT_GUIDE.md:1-40](file://AGENT_GUIDE.md#L1-L40)

## Core Components
- Request Manager: Creates, lists, approves, rejects, and tracks requests.
- Worker: Orchestrates plan drafting, building, optional quality checks, review, and finishing on isolated branches.
- Model Router: Scores tasks and selects Haiku/Sonnet/Opus; escalates after failures.
- Memory System: Stores lessons, proposals, and signed decisions; injects active rules into prompts.
- Inbox Hook: Injects active mode, approved rules, and pending requests into Claude Code context.
- Control Panel: Manages skills, modes, hooks, agent settings, requests, and memory approvals.

Key responsibilities and return values are detailed in the component sections below.

**Section sources**
- [.agent/tools/requests.js:1-125](file://.agent/tools/requests.js#L1-L125)
- [.agent/tools/worker.js:1-120](file://.agent/tools/worker.js#L1-L120)
- [.agent/tools/route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [.agent/tools/memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [.agent/hooks/requests-inbox.js:1-87](file://.agent/hooks/requests-inbox.js#L1-L87)
- [.agent/ui/server.js:220-330](file://.agent/ui/server.js#L220-L330)

## Architecture Overview
The system enforces a strict lifecycle:
- Pending → Plan drafted → Awaiting Approval → Approved → Running/Built → Reviewed → Done.
- Review verdict must be OK to finish.
- Every project works on its own `agent/<id>` branch.
- The worker never pushes or merges; operators review and merge manually.

```mermaid
sequenceDiagram
participant User as "User"
participant Panel as "Control Panel<br/>.agent/ui/server.js"
participant Inbox as "Inbox Hook<br/>.agent/hooks/requests-inbox.js"
participant Worker as "Worker<br/>.agent/tools/worker.js"
participant Route as "Router<br/>.agent/tools/route.js"
participant Memory as "Memory<br/>.agent/tools/memory.js"
participant Distill as "Distiller<br/>.agent/tools/memory-distiller.js"
User->>Panel : Create request (kind, text, folder?)
Panel-->>User : Request id + status=pending
Note over Panel : Requests stored in .agent/state/requests.json
User->>Inbox : Start Claude Code session
Inbox->>Memory : Read active rules
Inbox-->>User : Active mode + rules + pending requests
User->>Panel : Approve plan (awaiting_approval)
Panel-->>User : Status=approved
User->>Worker : run-once
Worker->>Route : route({kind : 'build', text, affectedFiles})
Route-->>Worker : {model, tier, reason}
Worker->>Worker : Build step(s), retry once with escalated model
Worker->>Distill : learn() on failures
Worker-->>User : Status=built, next : review <id>
User->>Worker : review <id>
Worker->>Route : route({kind : 'review'})
Worker-->>User : Verdict OK or BLOCKER
alt BLOCKER
Worker->>Distill : afterReview(...)
end
User->>Worker : finish <id>
Worker-->>User : Status=done (branch not merged)
```

**Diagram sources**
- [.agent/ui/server.js:240-283](file://.agent/ui/server.js#L240-L283)
- [.agent/hooks/requests-inbox.js:20-87](file://.agent/hooks/requests-inbox.js#L20-L87)
- [.agent/tools/worker.js:250-533](file://.agent/tools/worker.js#L250-L533)
- [.agent/tools/route.js:79-99](file://.agent/tools/route.js#L79-L99)
- [.agent/tools/memory.js:137-156](file://.agent/tools/memory.js#L137-L156)
- [.agent/tools/memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

## Detailed Component Analysis

### Request Lifecycle Management
The lifecycle moves through well-defined states enforced by tools and the control panel:
- Creation: The panel creates a request with kind, text, optional name/folder, and status `pending`.
- Planning: For project/update kinds, a plan file is required (`PLAN.md` or `UPDATES/<id>.md`). The request transitions to `awaiting_approval`.
- Approval: Only the panel can approve; the agent cannot self-approve.
- Building: `run-once` starts work on branch `agent/<id>`, optionally using an approved DAG plan.
- Review: An independent review produces `OK` or `BLOCKER`.
- Finish: Only allowed when verdict is `OK`; commits on the branch and returns to base branch.

```mermaid
flowchart TD
Start(["Request Created"]) --> Plan["Plan Required?"]
Plan --> |No| Close["Mark done/rejected"]
Plan --> |Yes| Await["Awaiting Approval"]
Await --> |Approved| Run["Build on agent/<id>"]
Await --> |Rejected| Close
Run --> Review{"Review Verdict"}
Review --> |BLOCKER| Learn["Distill Lessons"]
Review --> |OK| Finish["Finish (commit on branch)"]
Learn --> Run
Finish --> End(["Done"])
```

**Diagram sources**
- [.agent/ui/server.js:240-283](file://.agent/ui/server.js#L240-L283)
- [.agent/tools/requests.js:64-105](file://.agent/tools/requests.js#L64-L105)
- [.agent/tools/worker.js:264-533](file://.agent/tools/worker.js#L264-L533)

Practical examples:
- Create a request via the panel’s Requests tab.
- Generate a plan by running the planning command for project/update requests.
- Approve the plan in the panel only.
- Build with `node .agent/tools/worker.js run-once`.
- Review with `node .agent/tools/worker.js review <id>`.
- Finish with `node .agent/tools/worker.js finish <id>` after an OK verdict.

Configuration and parameters:
- Request fields include `id`, `kind`, `name`, `folder`, `text`, `status`, `createdAt`, `result`, and additional fields like `taskPlanFile`, `taskPlanHash`, `completedTasks`, `routing`, `usage`, `verdict`, `baseBranch`, `branch`, and `parallelStaged`.
- Return values from CLI commands are printed to stdout; errors exit with non-zero codes.

**Section sources**
- [.agent/ui/server.js:240-283](file://.agent/ui/server.js#L240-L283)
- [.agent/tools/requests.js:1-125](file://.agent/tools/requests.js#L1-L125)
- [.agent/tools/worker.js:250-533](file://.agent/tools/worker.js#L250-L533)

### Model Routing System
Model routing selects the cheapest capable model:
- Planning and review always use Opus.
- Build scoring considers critical topics, complex topics, large scope, affected file count, text length, failed attempts, and repeated lesson history.
- Tiers: Haiku (0–1 points), Sonnet (2–3), Opus (4+).
- Escalation: On failure, the worker retries once with the next stronger model.

```mermaid
flowchart TD
Input(["Task Context"]) --> Score["Score Points"]
Score --> Tier{"Points <= 1?"}
Tier --> |Yes| Haiku["Haiku"]
Tier --> |No| Tier2{"Points <= 3?"}
Tier2 --> |Yes| Sonnet["Sonnet"]
Tier2 --> |No| Opus["Opus"]
Opus --> Fail{"Build Failed?"}
Sonnet --> Fail
Haiku --> Fail
Fail --> |Yes| Escalate["Escalate One Step"]
Fail --> |No| Done["Use Selected Model"]
```

**Diagram sources**
- [.agent/tools/route.js:58-99](file://.agent/tools/route.js#L58-L99)
- [.agent/tools/worker.js:321-346](file://.agent/tools/worker.js#L321-L346)

Parameters and return values:
- Input object supports `kind`, `text`, `affectedFiles`, and `failedAttempts`.
- Returns `{ model, tier, score?, affectedFiles?, reason }`.
- `escalate(model)` returns the next model up the ladder; Opus stays Opus.

**Section sources**
- [.agent/tools/route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [.agent/tools/worker.js:321-346](file://.agent/tools/worker.js#L321-L346)

### Learning Memory System
The memory system learns from failures and proposes rules:
- Lessons are recorded from blocking reviews and failed quality checks.
- Repeated lessons become proposals awaiting human approval.
- Approved decisions are signed with a key outside the project and injected as active rules.
- Rules are scoped by kind, project, and files; at most five are included per prompt.

```mermaid
flowchart TD
Event(["Blocking Review / Failed Check"]) --> Extract["Extract Lesson Items"]
Extract --> Record["Record in lessons.jsonl"]
Record --> Propose{"Occurrences >= Threshold?"}
Propose --> |Yes| Proposal["Create proposal in proposals.json"]
Propose --> |No| Wait["Wait for Next Occurrence"]
Proposal --> Decision{"User Approves?"}
Decision --> |Yes| Sign["Sign decision -> decisions.jsonl"]
Decision --> |No| Reject["Reject Proposal"]
Sign --> Active["Active Rules Injected Into Prompts"]
```

**Diagram sources**
- [.agent/tools/memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [.agent/tools/memory.js:92-156](file://.agent/tools/memory.js#L92-L156)

Implementation details:
- `decisions()` reads signed lines, validates signatures, computes state (active/expired/revoked), and returns active rules.
- `activeRules(ctx)` filters by kind/project/files and sorts by specificity then recency.
- `rulesBlock(rules)` builds a bounded text block appended to prompts.
- `repeatedLessonFor(files)` increases routing difficulty for files with repeated lessons.

Safeguards:
- Forbidden rule patterns prevent bypassing permissions, approvals, or checks.
- Decisions are HMAC-signed; invalid lines are ignored.
- Direct Edit/Write to `decisions.jsonl` is denied in permissions.

**Section sources**
- [.agent/tools/memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [.agent/tools/memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)

### Worker System and State Management
The worker orchestrates builds without a chat session:
- Ensures a git repository exists and switches to `agent/<id>`.
- Optionally loads an approved DAG plan; otherwise uses a single build step.
- Runs Claude in print mode with fixed rules appended and only the changing task in the message.
- Records token usage per phase and model.
- Optional quality gate runs a selected test runner; on failure, it may repair once with escalation.
- Review compares diff against plan; verdict written to state.
- Finish verifies no post-review changes and commits on the branch.

```mermaid
classDiagram
class Worker {
+runOnce()
+planTasks(id)
+review(id)
+finish(id)
-runClaude(prompt, cwd, logFile, model, rulesFile, readonly)
-recordUsage(id, phase, model, usage)
-distill(id, reviewText, diff)
}
class Router {
+route(task)
+escalate(model)
}
class Memory {
+activeRules(ctx)
+rulesBlock(rules)
+repeatedLessonFor(files)
}
class Distiller {
+afterReview(request, reviewText, diff, run)
+checkFailed(request, step, output)
+afterFinish(request)
}
Worker --> Router : "selects model"
Worker --> Memory : "injects rules"
Worker --> Distiller : "learns from failures"
```

**Diagram sources**
- [.agent/tools/worker.js:114-181](file://.agent/tools/worker.js#L114-L181)
- [.agent/tools/worker.js:250-533](file://.agent/tools/worker.js#L250-L533)
- [.agent/tools/route.js:79-99](file://.agent/tools/route.js#L79-L99)
- [.agent/tools/memory.js:137-156](file://.agent/tools/memory.js#L137-L156)
- [.agent/tools/memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

State management highlights:
- Request updates persist to `.agent/state/requests.json` and trigger UI sync.
- Monitor events append to `.agent/state/worker-monitor.jsonl`.
- Reviews are saved to `.agent/state/reviews/<id>.md`.
- Usage records include input/output/cache/cost per phase.

Integration with Claude Code hooks:
- Fixed rules live in `.agent/prompts/*.md` and are appended via `--append-system-prompt-file`.
- The worker sets `--permission-mode plan` for read-only phases and `acceptEdits` for builds.

**Section sources**
- [.agent/tools/worker.js:1-120](file://.agent/tools/worker.js#L1-L120)
- [.agent/tools/worker.js:250-533](file://.agent/tools/worker.js#L250-L533)

### Integration With Claude Code Hooks
Hooks extend Claude Code behavior:
- `PostToolUse` on edit/write triggers graph refresh.
- `PreToolUse` on Bash/PowerShell runs compatibility checks before commit.
- `UserPromptSubmit` and `SessionStart` inject active mode, approved rules, and pending requests via the inbox hook.
- `Stop` and `Notification` update companion events.

```mermaid
sequenceDiagram
participant Claude as "Claude Code"
participant Settings as ".claude/settings.json"
participant Inbox as "requests-inbox.js"
participant Memory as "memory.js"
participant State as ".agent/state/*"
Claude->>Settings : Load hooks
Claude->>Inbox : Fire SessionStart/UserPromptSubmit
Inbox->>State : Read agent.json, requests.json
Inbox->>Memory : activeRules({kinds, projects, filesUnknown : true})
Memory-->>Inbox : Rules block
Inbox-->>Claude : Additional context (mode, rules, pending requests)
```

**Diagram sources**
- [.claude/settings.json:1-100](file://.claude/settings.json#L1-L100)
- [.agent/hooks/requests-inbox.js:20-87](file://.agent/hooks/requests-inbox.js#L20-L87)
- [.agent/tools/memory.js:137-156](file://.agent/tools/memory.js#L137-L156)

Hook input and exit codes:
- PreToolUse: exit 0 allows tool; exit 2 blocks tool.
- PostToolUse: cannot block; stderr shown.
- Payload includes `tool_name`, `tool_input`, `tool_response` (PostToolUse), and `session_id`.

**Section sources**
- [.claude/settings.json:1-133](file://.claude/settings.json#L1-L133)
- [.agent/hooks/requests-inbox.js:1-87](file://.agent/hooks/requests-inbox.js#L1-L87)
- [AGENT_GUIDE.md:104-148](file://AGENT_GUIDE.md#L104-L148)

## Dependency Analysis
Component coupling and integration points:
- Worker depends on Router, Memory, Distiller, and UI server utilities for request I/O.
- Memory is used by both the inbox hook and worker to inject active rules.
- The control panel writes settings and CLAUDE.md blocks, syncing hooks and model selection.

```mermaid
graph LR
UI[".agent/ui/server.js"] --> STATE[".agent/state/*"]
UI --> SETTINGS[".claude/settings.json"]
WRK[".agent/tools/worker.js"] --> ROUTE[".agent/tools/route.js"]
WRK --> MEM[".agent/tools/memory.js"]
WRK --> DIST[".agent/tools/memory-distiller.js"]
WRK --> STATE
INBOX[".agent/hooks/requests-inbox.js"] --> MEM
INBOX --> STATE
INBOX --> SETTINGS
```

**Diagram sources**
- [.agent/ui/server.js:1-100](file://.agent/ui/server.js#L1-L100)
- [.agent/tools/worker.js:1-60](file://.agent/tools/worker.js#L1-L60)
- [.agent/hooks/requests-inbox.js:1-25](file://.agent/hooks/requests-inbox.js#L1-L25)
- [.claude/settings.json:1-40](file://.claude/settings.json#L1-L40)

Potential circular dependencies:
- Worker requires UI server for request I/O but does not expose mutable endpoints; this is a one-way dependency for reading/writing state.
- Memory is pure data access with no back-reference to UI or worker beyond function calls.

External dependencies:
- Git operations for branch isolation and diffing.
- Claude CLI invoked in print mode with JSON output parsing.
- Graphify for code map freshness (managed by hooks and UI).

**Section sources**
- [.agent/tools/worker.js:1-60](file://.agent/tools/worker.js#L1-L60)
- [.agent/ui/server.js:1-100](file://.agent/ui/server.js#L1-L100)
- [.agent/hooks/requests-inbox.js:1-25](file://.agent/hooks/requests-inbox.js#L1-L25)

## Performance Considerations
- Prompt cache stability: Keep CLAUDE.md static; send fixed rules via appended system prompt files and only change the task message.
- Token efficiency: Use Haiku for small mechanical work, Sonnet for ordinary features, Opus for architecture/security/planning/review.
- Retry strategy: One escalation attempt per failing step reduces cost while improving robustness.
- Rule injection limit: At most five active rules per prompt to keep context size bounded.
- Graph rebuilds: Post-edit hook rebuilds the code map; set longer timeouts for large repos.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Hook never fires: Settings created after session start; open `/hooks` or restart Claude Code.
- Invalid JSON in settings: Validate with Node JSON parser before saving.
- Graph not found: Run `graphify update .`.
- Commit blocked: Fix compatibility findings reported by the pre-commit check.
- Parallel build requires Node 18+: Ensure environment meets version requirements.
- Review refused due to diff size: Split changes into smaller tasks.

Operational tips:
- Use `node .agent/tools/requests.js watch` to detect new pending requests and approvals.
- Inspect logs under `.agent/state/runs/` for build, retry, repair, and review outputs.
- Verify model routing with `node .agent/tools/route.js "<task>" [files]`.

**Section sources**
- [AGENT_GUIDE.md:220-239](file://AGENT_GUIDE.md#L220-L239)
- [.agent/tools/worker.js:386-451](file://.agent/tools/worker.js#L386-L451)
- [.agent/tools/requests.js:25-50](file://.agent/tools/requests.js#L25-L50)

## Conclusion
The Agent Core System provides a secure, auditable, and cost-aware pipeline for turning ideas into reviewed changes. Its request lifecycle enforces human approval, its model routing balances capability and cost, and its memory system converts repeated lessons into signed rules. Operators retain final control over merging and pushing, ensuring safety while enabling efficient automation.

[No sources needed since this section summarizes without analyzing specific files]