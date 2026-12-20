# Memory Storage Management

<cite>
**Referenced Files in This Document**
- [memory.js](file://.agent/tools/memory.js)
- [memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [README.md](file://.agent/memory/README.md)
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
This document explains the file-based memory storage system used by the agent to persist lessons, proposals, and decisions. It covers:
- The JSONL format for lessons.jsonl and decisions.jsonl
- The JSON format for proposals.json
- Atomic write operations using temporary files and rename to prevent corruption
- File path resolution via AGENT_ROOT and home directory key storage
- Directory creation, file read/write operations, and error handling strategies
- Practical examples for file operations, backup strategies, and data migration procedures
- Storage limits (MAX_LESSONS, MAX_RULES), cleanup policies, and performance considerations for large datasets

## Project Structure
The memory subsystem lives under .agent/tools and persists data under .agent/memory relative to the project root. Key responsibilities:
- memory.js: Core storage API for decisions, lessons, and proposals; atomic writes; path resolution; validation; signing; matching rules
- memory-distiller.js: Converts blocking reviews and failed checks into lessons and proposes rules when lessons repeat
- .agent/memory/README.md: Describes the three persisted files and their roles

```mermaid
graph TB
subgraph "Agent Tools"
M["memory.js"]
D["memory-distiller.js"]
end
subgraph "Memory Store (.agent/memory)"
L["lessons.jsonl"]
P["proposals.json"]
S["decisions.jsonl"]
end
subgraph "Key Store"
K["~/.agent009/memory.key"]
end
D --> M
M --> L
M --> P
M --> S
M --> K
```

**Diagram sources**
- [memory.js:27-34](file://.agent/tools/memory.js#L27-L34)
- [memory.js:69-90](file://.agent/tools/memory.js#L69-L90)
- [memory.js:95-113](file://.agent/tools/memory.js#L95-L113)
- [memory.js:160-174](file://.agent/tools/memory.js#L160-L174)
- [memory-distiller.js:12-18](file://.agent/tools/memory-distiller.js#L12-L18)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)
- [README.md:3-7](file://.agent/memory/README.md#L3-L7)

**Section sources**
- [memory.js:1-22](file://.agent/tools/memory.js#L1-L22)
- [memory.js:27-34](file://.agent/tools/memory.js#L27-L34)
- [memory.js:69-90](file://.agent/tools/memory.js#L69-L90)
- [memory.js:95-113](file://.agent/tools/memory.js#L95-L113)
- [memory.js:160-174](file://.agent/tools/memory.js#L160-L174)
- [memory-distiller.js:1-18](file://.agent/tools/memory-distiller.js#L1-L18)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)
- [README.md:3-7](file://.agent/memory/README.md#L3-L7)

## Core Components
- Decisions (decisions.jsonl): Signed lines representing approved rules. Only the control panel writes it. Each line is signed with a key stored outside the project at ~/.agent009/memory.key. Lines without a valid signature are ignored.
- Lessons (lessons.jsonl): Records what blocking reviews and failed checks taught. Written by memory-distiller.js. Not shown to the agent as rules.
- Proposals (proposals.json): Rules suggested from repeated lessons, waiting for user decision in the control panel’s memory tab.

Storage formats:
- decisions.jsonl and lessons.jsonl: JSONL (one JSON object per line)
- proposals.json: JSON array

Atomicity:
- All writes go through an atomic helper that writes to a .tmp file then renames it to the target, preventing partial writes on crash.

Path resolution:
- Base path resolves from AGENT_ROOT environment variable or falls back to the project root.
- Key file path uses os.homedir() to locate ~/.agent009/memory.key.

Limits and cleanup:
- MAX_LESSONS caps lessons retained in memory
- MAX_RULES caps active rules returned to context
- Additional constraints include rule length, forbidden patterns, scope validation, and block size for rules text

**Section sources**
- [memory.js:1-22](file://.agent/tools/memory.js#L1-L22)
- [memory.js:27-34](file://.agent/tools/memory.js#L27-L34)
- [memory.js:69-90](file://.agent/tools/memory.js#L69-L90)
- [memory.js:95-113](file://.agent/tools/memory.js#L95-L113)
- [memory.js:160-174](file://.agent/tools/memory.js#L160-L174)
- [README.md:3-7](file://.agent/memory/README.md#L3-L7)

## Architecture Overview
The memory subsystem provides a small, secure, and robust persistence layer for agent learning and user-approved rules.

```mermaid
sequenceDiagram
participant Caller as "Caller"
participant Distiller as "memory-distiller.js"
participant Memory as "memory.js"
participant FS as "File System"
participant Key as "~/.agent009/memory.key"
Caller->>Distiller : afterReview(request, reviewText, diff, run)
Distiller->>Memory : lessons()
Memory->>FS : readJsonl("lessons.jsonl")
FS-->>Memory : lines[]
Memory-->>Distiller : lessons[]
Distiller->>Memory : saveLessons(list)
Memory->>FS : ensureDir(.agent/memory)
Memory->>FS : writeAtomic("lessons.jsonl", text)
Note over Memory,FS : Write to .tmp then rename for atomicity
Caller->>Memory : decisions(now)
Memory->>Key : readKey()
Key-->>Memory : key or null
Memory->>FS : readJsonl("decisions.jsonl")
FS-->>Memory : lines[]
Memory->>Memory : verify signatures and compute state
Memory-->>Caller : {all, active, invalid}
```

**Diagram sources**
- [memory-distiller.js:95-106](file://.agent/tools/memory-distiller.js#L95-L106)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)
- [memory.js:69-90](file://.agent/tools/memory.js#L69-L90)
- [memory.js:95-113](file://.agent/tools/memory.js#L95-L113)

## Detailed Component Analysis

### Path Resolution and Key Storage
- Root resolution: Uses AGENT_ROOT if set; otherwise defaults to the project root.
- File paths: All memory files live under .agent/memory relative to the resolved root.
- Key storage: The signing key is read from ~/.agent009/memory.key. If missing or too short, decisions are treated as unsigned and ignored.

Practical implications:
- You can relocate the agent’s working directory by setting AGENT_ROOT to point to another location.
- The key must be at least 32 characters; otherwise, decisions will not validate.

**Section sources**
- [memory.js:27-34](file://.agent/tools/memory.js#L27-L34)
- [memory.js:36-41](file://.agent/tools/memory.js#L36-L41)

### Atomic Writes and Directory Creation
- Directory creation: Recursive ensureDir ensures parent directories exist before writing.
- Atomic write: writeAtomic writes to a .tmp file and renames it to the final name. This prevents half-written files on crash.

Error handling:
- Read operations return empty arrays or safe defaults when files are missing or malformed.
- Invalid JSON lines in JSONL are skipped (parsed as null and filtered).

**Section sources**
- [memory.js:69-90](file://.agent/tools/memory.js#L69-L90)
- [memory.js:75-82](file://.agent/tools/memory.js#L75-L82)

### Decisions: Signing, Validation, and Matching
- Format: decisions.jsonl is JSONL where each line is a decision object including id, scope, rule, rationale, source, timestamps, status, and sig.
- Signature: Each line is signed using HMAC-SHA256 over selected fields and the key from ~/.agent009/memory.key.
- State computation: Active decisions are computed based on status and expiry; expired or revoked decisions are excluded from active set.
- Rule matching:
  - Scope includes kind, project, and optional files pattern.
  - Pattern matching supports ** and * with normalization.
  - Specificity scoring prioritizes more specific rules first, then newest approvals.
- Limits:
  - MAX_RULES caps the number of active rules returned to context.
  - Rule text is cleaned and validated against forbidden patterns and length limits.

```mermaid
flowchart TD
Start([Load decisions]) --> ReadKey["Read key from ~/.agent009/memory.key"]
ReadKey --> ParseLines["Parse JSONL lines"]
ParseLines --> Verify{"Valid signature?"}
Verify --> |No| Skip["Skip line"]
Verify --> |Yes| BuildMap["Build map by id and order"]
BuildMap --> ComputeState["Compute state: active/expired/revoked"]
ComputeState --> FilterActive["Filter active decisions"]
FilterActive --> MatchScope["Match scope against context"]
MatchScope --> SortRules["Sort by specificity then date"]
SortRules --> Limit["Limit to MAX_RULES"]
Limit --> End([Return rules])
```

**Diagram sources**
- [memory.js:95-113](file://.agent/tools/memory.js#L95-L113)
- [memory.js:115-135](file://.agent/tools/memory.js#L115-L135)
- [memory.js:137-145](file://.agent/tools/memory.js#L137-L145)

**Section sources**
- [memory.js:95-113](file://.agent/tools/memory.js#L95-L113)
- [memory.js:115-135](file://.agent/tools/memory.js#L115-L135)
- [memory.js:137-145](file://.agent/tools/memory.js#L137-L145)
- [memory.js:43-56](file://.agent/tools/memory.js#L43-L56)

### Lessons: Recording, Deduplication, and Cleanup
- Format: lessons.jsonl is JSONL where each line is a lesson object with signature, category, files_pattern, root_cause, fix_pattern, suggested_rule, occurrences, requests, last_seen, and confirmed flags.
- Recording:
  - afterReview extracts changed files from diffs and calls parse to get lessons from model output.
  - checkFailed records a lesson directly from failing test output without calling the model.
  - record updates or creates lessons by signature, increments occurrences, tracks request IDs, and persists.
- Cleanup:
  - saveLessons keeps only the most recent MAX_LESSONS entries.
- Proposals:
  - propose generates proposals when lessons reach PROPOSE_AT occurrences and have a suggested_rule.
  - Proposals are saved atomically to proposals.json.

```mermaid
flowchart TD
A(["afterReview / checkFailed"]) --> B["Extract files and raw text"]
B --> C["parse(raw) -> lessons[]"]
C --> D["record(request, items)"]
D --> E{"Lesson exists by signature?"}
E --> |No| F["Create new lesson"]
E --> |Yes| G["Update existing lesson"]
F --> H["Increment occurrences, update metadata"]
G --> H
H --> I["saveLessons(list)"]
I --> J["propose(list)"]
J --> K{"occurrences >= PROPOSE_AT and suggested_rule?"}
K --> |Yes| L["Add proposal if not already present"]
K --> |No| M["Do nothing"]
L --> N["saveProposals(proposals)"]
M --> O(["Done"])
N --> O
```

**Diagram sources**
- [memory-distiller.js:95-106](file://.agent/tools/memory-distiller.js#L95-L106)
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)
- [memory-distiller.js:45-68](file://.agent/tools/memory-distiller.js#L45-L68)
- [memory.js:160-174](file://.agent/tools/memory.js#L160-L174)

**Section sources**
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:40-43](file://.agent/tools/memory-distiller.js#L40-L43)
- [memory-distiller.js:45-68](file://.agent/tools/memory-distiller.js#L45-L68)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)
- [memory.js:160-174](file://.agent/tools/memory.js#L160-L174)

### Proposals: Waiting for User Decision
- Format: proposals.json is a JSON array of proposal objects with id, scope, rule, rationale, evidence, created_at, status, decided_at, and decision_id.
- Lifecycle:
  - Created when lessons repeat enough times and suggest a rule.
  - Pending until the user decides in the control panel.
  - Saved atomically to proposals.json.

**Section sources**
- [memory-distiller.js:45-68](file://.agent/tools/memory-distiller.js#L45-L68)
- [memory.js:167-174](file://.agent/tools/memory.js#L167-L174)

## Dependency Analysis
- memory-distiller.js depends on memory.js for reading/writing lessons and proposals, and for utilities like oneLine and FILES_PATTERN.
- memory.js depends on Node fs, os, path, crypto modules.
- Decisions rely on a signing key located outside the project directory.

```mermaid
graph LR
MD["memory-distiller.js"] --> M["memory.js"]
M --> FS["fs"]
M --> OS["os"]
M --> PATH["path"]
M --> CRYPTO["crypto"]
M --> KEY["~/.agent009/memory.key"]
```

**Diagram sources**
- [memory-distiller.js:12](file://.agent/tools/memory-distiller.js#L12)
- [memory.js:11-14](file://.agent/tools/memory.js#L11-L14)
- [memory.js:34](file://.agent/tools/memory.js#L34)

**Section sources**
- [memory-distiller.js:12](file://.agent/tools/memory-distiller.js#L12)
- [memory.js:11-14](file://.agent/tools/memory.js#L11-L14)
- [memory.js:34](file://.agent/tools/memory.js#L34)

## Performance Considerations
- File I/O:
  - JSONL parsing splits lines and parses each line individually; malformed lines are skipped.
  - Atomic writes use synchronous fs APIs; consider batching updates to reduce disk churn.
- Limits:
  - MAX_LESSONS caps lessons retained; older entries are dropped automatically.
  - MAX_RULES caps active rules returned to context; this bounds prompt size.
  - Rule text is trimmed and limited; blocks are truncated to MAX_BLOCK to keep prompts manageable.
- Pattern matching:
  - fileMatches compiles regexes per call; cache patterns if called frequently in tight loops.
- Large datasets:
  - For very large decisions.jsonl, avoid loading entire file into memory repeatedly; consider streaming or incremental reads.
  - Keep lessons.jsonl bounded by MAX_LESSONS to prevent unbounded growth.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Missing key file:
  - Ensure ~/.agent009/memory.key exists and contains at least 32 characters. Without a valid key, all decisions are considered invalid and ignored.
- Corrupted or partial files:
  - Atomic writes protect against partial writes; if corruption occurs, remove the affected file and let the system recreate it safely.
- Unexpected empty lessons or proposals:
  - Check that memory-distiller.js is invoked after reviews and checks. Validate that parse returns a lessons array.
- Rule not applied:
  - Verify scope kind, project, and files pattern match the current context. Check specificity ordering and MAX_RULES limit.
- Path resolution issues:
  - Confirm AGENT_ROOT points to the intended project root. If unset, paths resolve relative to the script’s parent directory.

Operational tips:
- Backup strategy:
  - Copy .agent/memory/*.jsonl and .agent/memory/proposals.json to a safe location before any bulk edits.
  - Back up ~/.agent009/memory.key separately; it is outside the project.
- Data migration:
  - To migrate lessons or proposals, copy the files to the new AGENT_ROOT destination and preserve permissions.
  - When moving decisions.jsonl, ensure the key remains accessible at ~/.agent009/memory.key.

**Section sources**
- [memory.js:36-41](file://.agent/tools/memory.js#L36-L41)
- [memory.js:69-90](file://.agent/tools/memory.js#L69-L90)
- [memory.js:95-113](file://.agent/tools/memory.js#L95-L113)
- [memory.js:160-174](file://.agent/tools/memory.js#L160-L174)
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)

## Conclusion
The memory storage system provides a secure, atomic, and bounded persistence layer for agent learning and user-approved rules. By leveraging JSONL for lessons and decisions, JSON for proposals, and atomic writes with a strong signing key, it balances safety, simplicity, and performance. Adhering to the documented limits and operational practices ensures reliable behavior even under failure conditions and large datasets.

[No sources needed since this section summarizes without analyzing specific files]