# Proposal Generation Workflow

<cite>
**Referenced Files in This Document**
- [memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [memory.js](file://.agent/tools/memory.js)
- [server.js](file://.agent/ui/server.js)
- [memory.test.js](file://.agent/ui/test/memory.test.js)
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
This document explains the Proposal Generation Workflow that converts repeated lessons into rule proposals awaiting user approval. It covers how repeated lesson patterns are aggregated, how scope is determined, how rule text is generated and validated, how duplicate detection and scope optimization work, and how proposals are stored and presented for approval in the control panel. It also documents configuration options such as proposal thresholds and approval workflow behavior.

## Project Structure
The proposal generation workflow spans three primary modules:
- Lesson aggregation and proposal creation live in the distiller module.
- Storage, validation, signing, and matching logic live in the memory module.
- The control panel server exposes endpoints to approve or reject proposals and integrates with signed decisions.

```mermaid
graph TB
subgraph "Lesson Aggregation"
D["memory-distiller.js"]
end
subgraph "Memory & Validation"
M["memory.js"]
end
subgraph "Control Panel"
S["server.js"]
end
D --> M
S --> M
S --> D
```

**Diagram sources**
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [server.js:312-372](file://.agent/ui/server.js#L312-L372)

**Section sources**
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [server.js:312-372](file://.agent/ui/server.js#L312-L372)

## Core Components
- Distiller: Parses model-provided lessons, records them, tracks occurrences, and proposes rules when thresholds are met.
- Memory: Persists lessons and proposals, validates and cleans rule text and scopes, computes file pattern matches, and manages signed decisions.
- Server: Exposes API to approve/reject proposals, creates signed decisions on approval, and serves pending proposals to the control panel.

Key responsibilities:
- Lesson parsing and normalization
- Signature-based deduplication
- Occurrence counting and thresholding
- Rule cleaning and forbidden content checks
- Scope cleaning and specificity scoring
- Atomic storage of lessons and proposals
- Signed decision lifecycle (create, revoke, expiry)

**Section sources**
- [memory-distiller.js:20-91](file://.agent/tools/memory-distiller.js#L20-L91)
- [memory.js:43-65](file://.agent/tools/memory.js#L43-L65)
- [memory.js:117-145](file://.agent/tools/memory.js#L117-L145)
- [server.js:312-372](file://.agent/ui/server.js#L312-L372)

## Architecture Overview
The workflow proceeds from review or failed check events to lesson recording, then to proposal creation once a lesson repeats enough times. Users can approve or reject proposals via the control panel; approvals produce signed decisions that apply to future work.

```mermaid
sequenceDiagram
participant Review as "Review/Check Event"
participant Distiller as "memory-distiller.js"
participant Memory as "memory.js"
participant Panel as "server.js"
participant Store as "proposals.json / lessons.jsonl"
Review->>Distiller : afterReview(request, reviewText, diff, run)
Distiller->>Distiller : parse(raw) -> items[]
Distiller->>Memory : saveLessons(list)
Distiller->>Distiller : propose(list)
Distiller->>Memory : proposals()
Distiller->>Store : saveProposals(proposals)
Note over Store : proposals.json updated
Panel->>Memory : proposals()
Panel-->>Panel : decideProposal(id, body)
alt approve
Panel->>Panel : addDecision(...)
Panel->>Memory : appendDecision(decision)
else reject
Panel->>Memory : no new decision
end
Panel->>Memory : saveProposals(list)
```

**Diagram sources**
- [memory-distiller.js:95-106](file://.agent/tools/memory-distiller.js#L95-L106)
- [memory-distiller.js:46-68](file://.agent/tools/memory-distiller.js#L46-L68)
- [memory.js:160-174](file://.agent/tools/memory.js#L160-L174)
- [server.js:312-353](file://.agent/ui/server.js#L312-L353)

## Detailed Component Analysis

### Lesson Aggregation and Proposal Creation
- Parsing: The distiller parses model output into normalized lesson items, enforcing categories, line length limits, and safe file patterns.
- Recording: Lessons are recorded per signature (category + files_pattern + seed), incrementing occurrence counts and tracking request IDs.
- Thresholding: A lesson becomes a proposal only when occurrences meet or exceed the configured threshold and a suggested rule exists.
- Duplicate detection: Proposals are not created if an existing proposal already references the same lesson signature.
- Rule validation: Proposed rules are cleaned and checked against forbidden content before being added.

```mermaid
flowchart TD
Start(["afterReview(request, reviewText, diff, run)"]) --> Parse["parse(raw) -> items[]"]
Parse --> Record["record(request, items[])"]
Record --> SaveLessons["saveLessons(list)"]
SaveLessons --> Propose["propose(list)"]
Propose --> CheckThreshold{"occurrences >= PROPOSE_AT<br/>and suggested_rule present?"}
CheckThreshold --> |No| End(["Exit"])
CheckThreshold --> |Yes| Dedup{"Already proposed for this signature?"}
Dedup --> |Yes| End
Dedup --> |No| CleanRule["cleanRule(suggested_rule)"]
CleanRule --> PushProposal["push proposal {id, scope, rule, rationale, evidence, ...}"]
PushProposal --> SaveProposals["saveProposals(proposals)"]
SaveProposals --> End
```

**Diagram sources**
- [memory-distiller.js:95-106](file://.agent/tools/memory-distiller.js#L95-L106)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)
- [memory-distiller.js:46-68](file://.agent/tools/memory-distiller.js#L46-L68)

**Section sources**
- [memory-distiller.js:20-38](file://.agent/tools/memory-distiller.js#L20-L38)
- [memory-distiller.js:40-43](file://.agent/tools/memory-distiller.js#L40-L43)
- [memory-distiller.js:46-68](file://.agent/tools/memory-distiller.js#L46-L68)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)

### Proposal Data Structure
A proposal includes:
- id: Unique identifier prefixed with a stable prefix and derived from timestamp and signature.
- scope: Object with kind, project, and files fields. For auto-generated proposals, kind defaults to any, project defaults to *, and files is set from the lesson’s files_pattern.
- rule: Cleaned rule text.
- rationale: Root cause explanation from the lesson.
- evidence: Contains lessons signatures, associated requests, and occurrence count.
- created_at, decided_at, status, decision_id: Lifecycle timestamps and state.

Validation and constraints:
- Rule text must be non-empty, within maximum length, and free of forbidden patterns.
- Scope files must match allowed character sets; project path must be valid and short.
- Status transitions: pending -> approved or rejected upon user decision.

Storage:
- proposals.json is written atomically to avoid partial writes.

**Section sources**
- [memory-distiller.js:54-64](file://.agent/tools/memory-distiller.js#L54-L64)
- [memory.js:50-65](file://.agent/tools/memory.js#L50-L65)
- [memory.js:167-174](file://.agent/tools/memory.js#L167-L174)

### Scope Determination and Optimization
- Default scope for auto-generated proposals: kind = any, project = *, files = lesson.files_pattern.
- Scope cleaning enforces allowed characters and lengths.
- Specificity scoring influences rule selection order: files > project != * > kind != any.
- Matching considers context kinds, projects, and files; file patterns support ** and * semantics.

```mermaid
flowchart TD
InputScope["Input scope {kind, project, files}"] --> Clean["cleanScope(input)"]
Clean --> ValidateFiles{"files pattern valid?"}
ValidateFiles --> |No| Error["Throw error"]
ValidateFiles --> |Yes| Normalize["Normalize project/files"]
Normalize --> Score["specificity(scope)"]
Score --> MatchCtx["matches(scope, ctx)"]
MatchCtx --> Result["Apply rule if matched"]
```

**Diagram sources**
- [memory.js:58-65](file://.agent/tools/memory.js#L58-L65)
- [memory.js:117-135](file://.agent/tools/memory.js#L117-L135)

**Section sources**
- [memory.js:58-65](file://.agent/tools/memory.js#L58-L65)
- [memory.js:117-135](file://.agent/tools/memory.js#L117-L135)

### Control Panel Approval Workflow
- Approve: Validates decision input, optionally edits rule/scope/days, creates a signed decision, updates proposal status to approved, and persists changes.
- Reject: Updates proposal status to rejected without creating a decision.
- Revoke: Creates a new signed line marking an active decision as revoked.
- Ineffectiveness: If a lesson reappears after approval, the related decision is marked ineffective.

```mermaid
sequenceDiagram
participant User as "User"
participant Panel as "server.js"
participant Memory as "memory.js"
participant Store as "decisions.jsonl"
User->>Panel : POST decideProposal(id, {decision, rule?, scope?, days?})
Panel->>Panel : validate decision
alt approve
Panel->>Panel : addDecision({rule, scope, rationale, days}, source='proposal : id')
Panel->>Store : appendDecision(decision)
else reject
Panel->>Panel : no decision
end
Panel->>Memory : update proposal status (approved/rejected)
Panel->>Memory : saveProposals(list)
```

**Diagram sources**
- [server.js:312-353](file://.agent/ui/server.js#L312-L353)
- [server.js:330-337](file://.agent/ui/server.js#L330-L337)

**Section sources**
- [server.js:312-353](file://.agent/ui/server.js#L312-L353)
- [server.js:330-337](file://.agent/ui/server.js#L330-L337)

### Cryptographic Signing Preparation
- Decisions are signed using HMAC-SHA256 over selected fields (id, scope.kind, scope.project, scope.files, rule, rationale, source, approved_at, expires_at, status).
- The signing key is read from a secure location outside the project; if missing, it is generated and persisted securely.
- Only decisions with valid signatures are considered active; invalid entries are counted but ignored.

```mermaid
flowchart TD
CreateDecision["Create decision object"] --> Sign["sign(d, key)"]
Sign --> Append["appendDecision(decision)"]
Append --> Persist["Write to decisions.jsonl"]
ReadDecisions["Read decisions.jsonl"] --> Verify["Verify sig === sign(d, key)"]
Verify --> Active["Filter active decisions"]
```

**Diagram sources**
- [memory.js:36-46](file://.agent/tools/memory.js#L36-L46)
- [memory.js:94-113](file://.agent/tools/memory.js#L94-L113)
- [server.js:285-299](file://.agent/ui/server.js#L285-L299)

**Section sources**
- [memory.js:36-46](file://.agent/tools/memory.js#L36-L46)
- [memory.js:94-113](file://.agent/tools/memory.js#L94-L113)
- [server.js:285-299](file://.agent/ui/server.js#L285-L299)

### Practical Examples
- Multiple lesson sources:
  - Blocking reviews generate lessons via afterReview; failed checks generate lessons via checkFailed without model calls.
  - Each lesson increments occurrences; once the threshold is met, a single proposal is created per unique signature.
- Scope calculation:
  - Auto-generated proposals use files_pattern from lessons; users may edit scope during approval.
  - Specificity scoring ensures more specific rules take precedence.
- Integration with control panel:
  - Pending proposals are served by memoryState; users approve/reject via decideProposal.
  - Approvals create signed decisions; rejections leave proposals marked rejected.

Tests demonstrate:
- One occurrence does not trigger a proposal; multiple occurrences do.
- Forbidden rules prevent proposal creation.
- Approving a proposal creates a signed decision and marks the proposal approved.
- Decisions become ineffective when their underlying lessons recur after approval.

**Section sources**
- [memory-distiller.js:108-125](file://.agent/tools/memory-distiller.js#L108-L125)
- [memory.test.js:144-186](file://.agent/ui/test/memory.test.js#L144-L186)
- [memory.test.js:188-197](file://.agent/ui/test/memory.test.js#L188-L197)

## Dependency Analysis
- memory-distiller.js depends on memory.js for persistence, validation, and signing utilities.
- server.js depends on memory.js for decisions, proposals, and lessons; it also uses distiller functions indirectly through tests and workflows.
- File pattern matching and scope specificity influence which rules apply to current work contexts.

```mermaid
graph LR
Distiller["memory-distiller.js"] --> Memory["memory.js"]
Server["server.js"] --> Memory
Server --> Distiller
```

**Diagram sources**
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [server.js:312-372](file://.agent/ui/server.js#L312-L372)

**Section sources**
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [server.js:312-372](file://.agent/ui/server.js#L312-L372)

## Performance Considerations
- Atomic writes prevent corruption during crashes; proposals and lessons are saved atomically.
- Occurrence counting and signature hashing are lightweight; deduplication avoids redundant proposals.
- Rule block construction respects maximum block size to keep context manageable.
- File pattern matching compiles regexes per pattern; reuse across matches is efficient for typical workloads.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- No proposal created:
  - Ensure occurrences meet or exceed the threshold and a suggested rule exists.
  - Verify rule text passes cleanRule validation and is not forbidden.
- Proposal created but not shown:
  - Confirm proposal status is pending; only pending proposals appear in the control panel.
- Decision ineffective:
  - If the underlying lesson recurs after approval, the decision is marked ineffective; consider revising the rule or scope.
- Signing issues:
  - Ensure the signing key exists and is readable; invalid signatures are ignored and counted.

**Section sources**
- [memory-distiller.js:46-68](file://.agent/tools/memory-distiller.js#L46-L68)
- [memory.js:50-65](file://.agent/tools/memory.js#L50-L65)
- [memory.js:94-113](file://.agent/tools/memory.js#L94-L113)
- [server.js:355-372](file://.agent/ui/server.js#L355-L372)

## Conclusion
The Proposal Generation Workflow transforms repeated lessons into actionable rule proposals with robust validation, deduplication, and scope handling. Users retain full control via the control panel, where they can approve or reject proposals, adjust rule text and scope, and manage signed decisions with cryptographic integrity. Configuration options like the proposal threshold ensure proposals reflect genuine repetition rather than noise.

[No sources needed since this section summarizes without analyzing specific files]