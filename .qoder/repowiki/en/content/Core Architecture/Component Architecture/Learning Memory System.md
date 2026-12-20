# Learning Memory System

<cite>
**Referenced Files in This Document**
- [memory.js](file://.agent/tools/memory.js)
- [memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [worker.js](file://.agent/tools/worker.js)
- [server.js](file://.agent/ui/server.js)
- [distill-rules.md](file://.agent/prompts/distill-rules.md)
- [README.md](file://.agent/memory/README.md)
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
The learning memory system turns repeated failures into approved, context-aware rules that guide future work without blocking development. It extracts lessons from failed reviews and quality gate failures, proposes rules when a lesson repeats, and enforces rule integrity with cryptographic signing. Approved rules are filtered by project context, request kind, and affected files, then injected as a concise rules block into prompts. A dedicated distiller processes review feedback to generate improvement suggestions, while the main workflow remains independent so learning operations never block tasks.

## Project Structure
The memory system spans three layers:
- Storage and policy: `.agent/tools/memory.js` manages decisions (approved rules), lessons, proposals, scope validation, file pattern matching, and active rule selection.
- Distillation: `.agent/tools/memory-distiller.js` converts review text and check output into structured lessons and proposals.
- Orchestration: `.agent/tools/worker.js` integrates distillation into build/review/finish flows and injects active rules into prompts. The UI server writes signed decisions and exposes proposal approval endpoints.

```mermaid
graph TB
subgraph "Memory Layer"
M["memory.js<br/>decisions.jsonl, lessons.jsonl, proposals.json"]
end
subgraph "Distiller"
D["memory-distiller.js<br/>lessons + proposals"]
end
subgraph "Worker"
W["worker.js<br/>build / review / finish"]
end
subgraph "UI Server"
S["server.js<br/>signed decisions, proposals API"]
end
P["distill-rules.md<br/>system prompt for distiller"]
W --> D
D --> M
W --> M
S --> M
D --> P
```

**Diagram sources**
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [worker.js:168-194](file://.agent/tools/worker.js#L168-L194)
- [server.js:301-353](file://.agent/ui/server.js#L301-L353)
- [distill-rules.md:1-18](file://.agent/prompts/distill-rules.md#L1-L18)

**Section sources**
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [worker.js:168-194](file://.agent/tools/worker.js#L168-L194)
- [server.js:301-353](file://.agent/ui/server.js#L301-L353)
- [distill-rules.md:1-18](file://.agent/prompts/distill-rules.md#L1-L18)
- [README.md:1-8](file://.agent/memory/README.md#L1-L8)
- [AGENT_GUIDE.md:353-369](file://AGENT_GUIDE.md#L353-L369)

## Core Components
- Decisions (approved rules): Signed JSON lines stored in `decisions.jsonl`. Each decision has an id, scope (kind, project, files), rule text, rationale, timestamps, status, and signature. Only the UI server writes decisions; they are validated on read.
- Lessons: JSON lines in `lessons.jsonl` capturing categories, root causes, fix patterns, suggested rules, occurrences, and associated requests. Written only by the distiller.
- Proposals: Pending rule suggestions derived from repeated lessons. Stored in `proposals.json`, awaiting user approval or rejection via the UI.
- Active rules filtering: Rules are filtered by request kind, project path, and affected files, sorted by specificity and recency, capped at a limit, and rendered as a compact rules block.
- Cryptographic signing: Every decision is signed using HMAC-SHA256 over selected fields with a key outside the project. Invalid signatures are ignored.
- Distiller: Converts review text and check output into lessons and triggers proposals when lessons repeat beyond a threshold.

**Section sources**
- [memory.js:27-65](file://.agent/tools/memory.js#L27-L65)
- [memory.js:92-156](file://.agent/tools/memory.js#L92-L156)
- [memory.js:158-187](file://.agent/tools/memory.js#L158-L187)
- [memory-distiller.js:20-38](file://.agent/tools/memory-distiller.js#L20-L38)
- [memory-distiller.js:40-91](file://.agent/tools/memory-distiller.js#L40-L91)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [server.js:301-353](file://.agent/ui/server.js#L301-L353)

## Architecture Overview
The system separates learning from execution:
- Worker orchestrates builds, reviews, and finishes. On BLOCKER verdicts or failed checks, it calls the distiller.
- Distiller uses a fixed system prompt to extract lessons and records them. When a lesson repeats, it creates a proposal.
- UI server signs and persists decisions, exposes endpoints to approve proposals, revoke decisions, and query state.
- Active rules are computed per step based on request kind, project folder, and affected files, then appended to prompts as a rules block.

```mermaid
sequenceDiagram
participant Dev as "Developer"
participant UI as "UI Server"
participant Worker as "Worker"
participant Distiller as "Distiller"
participant Memory as "Memory Store"
Dev->>UI : Approve proposal / Add decision
UI->>Memory : Append signed decision
Worker->>Distiller : afterReview(reviewText, diff)
Distiller->>Memory : Record lessons / propose if repeated
Worker->>Memory : activeRules(ctx)
Memory-->>Worker : Sorted active rules
Worker->>Worker : rulesBlock(rules)
Worker-->>Dev : Build with rules block in prompt
```

**Diagram sources**
- [server.js:301-353](file://.agent/ui/server.js#L301-L353)
- [worker.js:168-194](file://.agent/tools/worker.js#L168-L194)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [memory.js:137-156](file://.agent/tools/memory.js#L137-L156)

## Detailed Component Analysis

### Lesson Extraction from Reviews and Quality Gates
- Review-based extraction:
  - The worker invokes the distiller after a review with a BLOCKER verdict.
  - The distiller parses model output into lessons, validates categories, normalizes fields, and records up to a limit per review.
  - It also captures changed files from diffs to scope lessons.
- Check failure extraction:
  - For failed quality gates, the distiller records the first failing line as a lesson without calling a model.
  - It scopes the lesson to the affected file when available.

```mermaid
flowchart TD
Start(["Trigger"]) --> Type{"BLOCKER review or failed check?"}
Type --> |Review| ParseModel["Parse model lessons<br/>validate category & fields"]
Type --> |Check| ExtractLine["Extract first failing line"]
ParseModel --> Record["Record lessons<br/>update occurrences & last_seen"]
ExtractLine --> Record
Record --> Propose{"Occurrences >= threshold?"}
Propose --> |Yes| CreateProposal["Create pending proposal"]
Propose --> |No| End(["Done"])
CreateProposal --> End
```

**Diagram sources**
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [worker.js:183-194](file://.agent/tools/worker.js#L183-L194)

**Section sources**
- [memory-distiller.js:20-38](file://.agent/tools/memory-distiller.js#L20-L38)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [worker.js:183-194](file://.agent/tools/worker.js#L183-L194)

### Proposal Generation Workflow
- Thresholding: A lesson becomes a proposal once its occurrences reach the configured threshold and it includes a suggested rule.
- Deduplication: Proposals are deduplicated by evidence signatures so the same lesson does not create multiple pending items.
- Persistence: Proposals are written atomically and exposed to the UI for editing and approval.

```mermaid
flowchart TD
Lessons["Lessons list"] --> Filter["Filter by occurrences & suggested_rule"]
Filter --> Dedup{"Already proposed?"}
Dedup --> |Yes| Skip["Skip"]
Dedup --> |No| CleanRule["Validate rule text"]
CleanRule --> Save["Append to proposals.json"]
Save --> UI["Available in UI for approval"]
```

**Diagram sources**
- [memory-distiller.js:40-68](file://.agent/tools/memory-distiller.js#L40-L68)
- [memory.js:167-174](file://.agent/tools/memory.js#L167-L174)

**Section sources**
- [memory-distiller.js:40-68](file://.agent/tools/memory-distiller.js#L40-L68)
- [memory.js:167-174](file://.agent/tools/memory.js#L167-L174)

### Rule Approval Mechanism
- Creation: The UI server validates inputs, computes expiration, and appends a signed decision to `decisions.jsonl`.
- Revocation: Revoke appends a new line marking the decision revoked; nothing is rewritten.
- Proposal decision: Approving a proposal creates a signed decision and marks the proposal approved; rejecting marks it rejected.

```mermaid
sequenceDiagram
participant User as "User"
participant UI as "UI Server"
participant Memory as "Memory Store"
User->>UI : POST /api/memory/decisions
UI->>Memory : sign(decision) + append
User->>UI : POST /api/memory/proposals/{id}/decision
UI->>Memory : addDecision() if approve
UI->>Memory : saveProposals(list)
User->>UI : POST /api/memory/decisions/{id}/revoke
UI->>Memory : append revoked line
```

**Diagram sources**
- [server.js:301-353](file://.agent/ui/server.js#L301-L353)
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)

**Section sources**
- [server.js:301-353](file://.agent/ui/server.js#L301-L353)
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)

### Cryptographic Signing and Integrity
- Key location: The signing key is read from a file outside the project directory.
- Signature computation: HMAC-SHA256 over a deterministic set of fields including id, scope parts, rule, rationale, source, and timestamps/status.
- Validation: On read, each decision’s signature is recomputed; invalid entries are counted and excluded from active sets.

```mermaid
flowchart TD
ReadKey["Read key from home dir"] --> Sign["Compute HMAC-SHA256 over fields"]
Sign --> Append["Append signed decision"]
Append --> ReadDecisions["Read decisions.jsonl"]
ReadDecisions --> Verify{"sig matches?"}
Verify --> |Yes| Include["Include in active/all"]
Verify --> |No| CountInvalid["Count invalid"]
```

**Diagram sources**
- [memory.js:27-46](file://.agent/tools/memory.js#L27-L46)
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)

**Section sources**
- [memory.js:27-46](file://.agent/tools/memory.js#L27-L46)
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)

### Active Rules Filtering and Rules Block Generation
- Matching:
  - Kind filter: Only rules whose kind matches the request kind (or any) apply.
  - Project filter: Rules scoped to a specific project must match the normalized project path.
  - File filter: Glob-like patterns support `*` within one name and `**` across folders; rules are omitted when files are known and none match.
- Sorting:
  - Specificity score favors file-scoped rules, then project-scoped, then kind-specific.
  - Tie-breaker is newest approval time.
- Rendering:
  - A header plus bullet points are appended until a maximum block size is reached.
  - The block is empty when no rules match.

```mermaid
flowchart TD
Ctx["Context: kinds, projects, files, filesUnknown"] --> Match["Filter by kind/project/files"]
Match --> Score["Score specificity"]
Score --> Sort["Sort by specificity then approval time"]
Sort --> Slice["Cap at limit"]
Slice --> Render["Render rules block"]
```

**Diagram sources**
- [memory.js:115-156](file://.agent/tools/memory.js#L115-L156)
- [worker.js:168-176](file://.agent/tools/worker.js#L168-L176)

**Section sources**
- [memory.js:115-156](file://.agent/tools/memory.js#L115-L156)
- [worker.js:168-176](file://.agent/tools/worker.js#L168-L176)

### Memory Distiller Role and Improvement Suggestions
- Input handling:
  - After a BLOCKER review, the distiller asks the cheapest model (no tools) to produce up to three lessons.
  - After a failed check, it records the first failing line as a lesson without a model call.
- Output structure:
  - Lessons include category, files_pattern, root_cause, fix_pattern, and suggested_rule.
  - The distiller normalizes and trims fields, validates categories, and caps per-review counts.
- Improvement suggestions:
  - When a lesson repeats, the distiller proposes a rule derived from the lesson’s suggested_rule, scoped to the files pattern, and waits for user approval.

```mermaid
classDiagram
class Distiller {
+parse(raw)
+afterReview(request, reviewText, diff, run)
+checkFailed(request, step, output)
+afterFinish(request)
}
class Memory {
+lessons()
+saveLessons(list)
+proposals()
+saveProposals(list)
+cleanRule(text)
}
Distiller --> Memory : "reads/writes lessons & proposals"
```

**Diagram sources**
- [memory-distiller.js:20-38](file://.agent/tools/memory-distiller.js#L20-L38)
- [memory-distiller.js:40-91](file://.agent/tools/memory-distiller.js#L40-L91)
- [memory.js:158-187](file://.agent/tools/memory.js#L158-L187)

**Section sources**
- [memory-distiller.js:20-38](file://.agent/tools/memory-distiller.js#L20-L38)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [memory.js:158-187](file://.agent/tools/memory.js#L158-L187)

### Separation Between Learning Operations and Main Workflow
- Isolation:
  - Learning functions are wrapped in a try/catch that logs errors and returns zero, ensuring failures do not block builds or reviews.
  - The distiller writes only lessons and proposals; it never touches decisions or CLAUDE.md.
- Integration points:
  - Worker calls distiller after BLOCKER reviews and failed checks.
  - Active rules are appended to prompts per step, keeping cached prefixes stable.

```mermaid
flowchart TD
Build["Build step"] --> Rules["activeRules(ctx) -> rulesBlock"]
Build --> Run["Run model task"]
Run --> Gate{"Quality gate passed?"}
Gate --> |No| Learn["learn('check', DISTILL.checkFailed)"]
Gate --> |Yes| Next["Next step"]
Review["Review"] --> Verdict{"BLOCKER?"}
Verdict --> |Yes| LearnR["learn('review', DISTILL.afterReview)"]
Verdict --> |No| Finish["Continue"]
```

**Diagram sources**
- [worker.js:168-194](file://.agent/tools/worker.js#L168-L194)
- [worker.js:347-369](file://.agent/tools/worker.js#L347-L369)
- [worker.js:493-498](file://.agent/tools/worker.js#L493-L498)

**Section sources**
- [worker.js:168-194](file://.agent/tools/worker.js#L168-L194)
- [worker.js:347-369](file://.agent/tools/worker.js#L347-L369)
- [worker.js:493-498](file://.agent/tools/worker.js#L493-L498)

## Dependency Analysis
- Worker depends on:
  - Route for model selection.
  - Task planner and scheduler for plan parsing and scheduling.
  - Memory for active rules and rules blocks.
  - Distiller for lesson extraction and proposals.
- UI server depends on:
  - Memory for signing decisions and managing proposals.
  - Request and hook management unrelated to memory but part of orchestration.

```mermaid
graph LR
Worker["worker.js"] --> Route["route.js"]
Worker --> Tasks["task-decomposer.js"]
Worker --> Scheduler["safe-scheduler.js"]
Worker --> Memory["memory.js"]
Worker --> Distiller["memory-distiller.js"]
UI["server.js"] --> Memory
Distiller --> Memory
```

**Diagram sources**
- [worker.js:22-35](file://.agent/tools/worker.js#L22-L35)
- [server.js:301-353](file://.agent/ui/server.js#L301-L353)
- [memory-distiller.js:9-18](file://.agent/tools/memory-distiller.js#L9-L18)

**Section sources**
- [worker.js:22-35](file://.agent/tools/worker.js#L22-L35)
- [server.js:301-353](file://.agent/ui/server.js#L301-L353)
- [memory-distiller.js:9-18](file://.agent/tools/memory-distiller.js#L9-L18)

## Performance Considerations
- Atomic writes: Lessons and proposals are written atomically to avoid partial files on crash.
- Limits:
  - Max lessons retained, max rules per block, and max characters per rule prevent unbounded growth.
  - Max rules applied per step keeps prompt size manageable.
- Model cost:
  - Distiller uses the cheapest model and disables tools to reduce token usage.
  - Usage is recorded per phase for visibility.
- Matching efficiency:
  - File pattern matching compiles a single regex per invocation and short-circuits on first match.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Invalid decision signatures:
  - If a decision lacks a valid signature, it is ignored and counted as invalid. Ensure the signing key exists and is correct.
- Empty or malformed lessons:
  - The distiller drops items that fail validation. Check the model output format and category values.
- No active rules:
  - Verify request kind, project path, and affected files match the rule scope. Ensure filesUnknown is set correctly when files are unknown.
- Proposal not appearing:
  - Ensure the lesson has reached the occurrence threshold and includes a suggested rule. Check for duplicate evidence signatures.

**Section sources**
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)
- [memory.js:115-156](file://.agent/tools/memory.js#L115-L156)
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:40-68](file://.agent/tools/memory-distiller.js#L40-L68)

## Conclusion
The learning memory system provides a robust, secure, and non-blocking mechanism to convert repeated failures into actionable rules. By separating learning from execution, enforcing cryptographic integrity, and filtering rules by precise context, it improves agent behavior over time while preserving developer control through proposals and approvals.

[No sources needed since this section summarizes without analyzing specific files]