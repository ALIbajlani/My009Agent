# Lesson Extraction Process

<cite>
**Referenced Files in This Document**
- [memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [memory.js](file://.agent/tools/memory.js)
- [worker.js](file://.agent/tools/worker.js)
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
This document explains how the system converts failed reviews and quality gate failures into structured lessons that can be reused to prevent recurring issues. It covers:
- How blocking reviews, failed checks, and build failures are captured
- The lesson data structure and validation rules
- Repeated lesson detection using file pattern matching and occurrence counting
- Parsing lessons from model responses and error logs
- Storage in lessons.jsonl format
- Practical examples and configuration options for retention limits and filtering criteria

## Project Structure
The lesson extraction pipeline spans three core modules:
- memory-distiller.js: orchestrates lesson parsing, recording, and proposal generation
- memory.js: persistence layer for lessons.jsonl and proposals.json, plus pattern matching utilities
- worker.js: integration points that trigger lesson extraction after reviews and failed checks

```mermaid
graph TB
subgraph "Extraction Pipeline"
W["worker.js<br/>Build + Review"] --> D["memory-distiller.js<br/>Parse + Record + Propose"]
D --> M["memory.js<br/>lessons.jsonl / proposals.json"]
end
subgraph "Storage"
M --- L["lessons.jsonl"]
M --- P["proposals.json"]
end
```

**Diagram sources**
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)
- [memory-distiller.js:70-128](file://.agent/tools/memory-distiller.js#L70-L128)
- [memory.js:160-179](file://.agent/tools/memory.js#L160-L179)

**Section sources**
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [worker.js:330-384](file://.agent/tools/worker.js#L330-L384)

## Core Components
- memory-distiller.js
  - Parses model-provided lessons from review text
  - Records lessons and updates occurrences
  - Generates proposals when lessons repeat
  - Handles failed check output without a model call
- memory.js
  - Reads/writes lessons.jsonl and proposals.json atomically
  - Validates file patterns and rule text
  - Implements fileMatches() for glob-like pattern matching
  - Exposes repeatedLessonFor() to detect recurring failures
- worker.js
  - Triggers distillation after a BLOCKER review
  - Captures failed quality checks and invokes checkFailed()
  - Escalates models on failure and records usage

Key responsibilities:
- Capture: worker.js detects BLOCKER verdicts and failed checks
- Parse: memory-distiller.js parses model output or extracts first failing line
- Validate: safePattern(), oneLine(), CATEGORIES filter
- Store: memory.js writes lessons.jsonl and proposals.json
- Detect repetition: signatureOf() + occurrences + fileMatches()

**Section sources**
- [memory-distiller.js:20-128](file://.agent/tools/memory-distiller.js#L20-L128)
- [memory.js:48-187](file://.agent/tools/memory.js#L48-L187)
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)

## Architecture Overview
End-to-end flow from failure to lesson and proposal:

```mermaid
sequenceDiagram
participant Build as "worker.js"
participant Distill as "memory-distiller.js"
participant Mem as "memory.js"
participant FS as "Filesystem"
Note over Build : Build step runs
Build->>Build : taskCheck(...)
alt Check fails
Build->>Distill : checkFailed(request, step, output)
Distill->>Mem : record(items)
Mem->>FS : write lessons.jsonl (atomic)
Distill->>Mem : propose(list)
Mem->>FS : write proposals.json (atomic)
else Review blocks
Build->>Distill : afterReview(request, reviewText, diff)
Distill->>Distill : parse(raw)
Distill->>Mem : record(items)
Mem->>FS : write lessons.jsonl (atomic)
Distill->>Mem : propose(list)
Mem->>FS : write proposals.json (atomic)
end
```

**Diagram sources**
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [memory.js:160-179](file://.agent/tools/memory.js#L160-L179)

## Detailed Component Analysis

### Lesson Data Structure
Lessons are persisted per occurrence with fields used for deduplication, display, and proposal generation.

- kind: 'review' or 'check'
- category: one of allowed categories (e.g., logic, missing-test, security, etc.)
- files_pattern: validated file pattern string
- root_cause: normalized one-line description
- fix_pattern: optional normalized one-line fix hint
- suggested_rule: optional normalized one-line rule suggestion
- signature: stable hash derived from category + files_pattern + seed
- occurrences: count of times this lesson has been seen
- requests: last up to 20 request IDs associated with this lesson
- last_seen: ISO timestamp of most recent occurrence
- confirmed: boolean set when a related request finishes successfully

Validation and normalization:
- safePattern(): trims, normalizes backslashes, validates against FILES_PATTERN regex; invalid becomes empty
- oneLine(): collapses whitespace and truncates to configured max length
- CATEGORIES: enforced whitelist of valid categories
- MAX_PER_REVIEW: caps parsed items per review

Example fields in practice:
- files_pattern: 'src/**/*.css'
- occurrences: 3
- root_cause: 'AssertionError: expected ...'
- signature: sha256-based short hex

**Section sources**
- [memory-distiller.js:20-43](file://.agent/tools/memory-distiller.js#L20-L43)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)
- [memory.js:16-22](file://.agent/tools/memory.js#L16-L22)
- [memory.js:48-56](file://.agent/tools/memory.js#L48-L56)

### Blocking Reviews to Lessons
When a review returns a BLOCKER verdict, the system:
- Extracts changed files from the diff (limited to 40 entries)
- Sends them along with the review text to the model via run(prompt)
- Parses the model’s JSON response into lessons
- Records each lesson and proposes rules if thresholds are met

```mermaid
flowchart TD
Start(["Blocking Review"]) --> Diff["Extract Changed Files from Diff"]
Diff --> Prompt["Build Prompt with Files + Review Text"]
Prompt --> Run["Call Model via run(prompt)"]
Run --> Parse["parse(raw) -> lessons[]"]
Parse --> Valid{"Valid & Allowed Category?"}
Valid --> |Yes| Record["record(request, items)"]
Valid --> |No| Drop["Drop Item"]
Record --> Save["MEMORY.saveLessons(list)"]
Save --> Propose["propose(list)"]
Propose --> End(["Done"])
```

**Diagram sources**
- [memory-distiller.js:93-106](file://.agent/tools/memory-distiller.js#L93-L106)
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)

**Section sources**
- [memory-distiller.js:93-106](file://.agent/tools/memory-distiller.js#L93-L106)
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)

### Failed Quality Checks to Lessons
For failed checks, no model call is made:
- Split output into lines, trim, drop empty
- Pick the first line matching fail/error/assert/not ok, otherwise the last line
- Create a single lesson with kind 'check', category 'failed-check', and a seed derived from the line

```mermaid
flowchart TD
Start(["Failed Check Output"]) --> Lines["Split into Lines"]
Lines --> Filter["Filter First Matched Line<br/>(fail|error|assert|not ok)"]
Filter --> Fallback{"Match Found?"}
Fallback --> |No| Last["Use Last Non-Empty Line"]
Fallback --> |Yes| Use["Use Matched Line"]
Use --> Make["Create Lesson {kind:'check', category:'failed-check', files_pattern, root_cause, seed}"]
Last --> Make
Make --> Record["record(request, [lesson])"]
Record --> Save["MEMORY.saveLessons(list)"]
Save --> End(["Done"])
```

**Diagram sources**
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)

**Section sources**
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)

### Repeated Lesson Detection and Proposal Generation
- Each lesson has a signature computed from category, files_pattern, and seed
- Occurrences increment on each new match
- When occurrences reach PROPOSE_AT and a suggested_rule exists, a proposal is created once per signature
- Proposals include evidence (signatures, requests, occurrences) and are stored in proposals.json

```mermaid
classDiagram
class Lesson {
+string signature
+string kind
+string category
+string files_pattern
+string root_cause
+string fix_pattern
+string suggested_rule
+number occurrences
+string[] requests
+string last_seen
+boolean confirmed
}
class Proposal {
+string id
+object scope
+string rule
+string rationale
+object evidence
+string created_at
+string status
+string decided_at
+string decision_id
}
class Memory {
+lessons()
+saveLessons(list)
+proposals()
+saveProposals(list)
+repeatedLessonFor(files)
}
Lesson --> Memory : "persisted in lessons.jsonl"
Proposal --> Memory : "persisted in proposals.json"
```

**Diagram sources**
- [memory-distiller.js:40-68](file://.agent/tools/memory-distiller.js#L40-L68)
- [memory.js:160-179](file://.agent/tools/memory.js#L160-L179)

**Section sources**
- [memory-distiller.js:40-68](file://.agent/tools/memory-distiller.js#L40-L68)
- [memory.js:160-179](file://.agent/tools/memory.js#L160-L179)

### File Pattern Matching Algorithm
- Safe validation: FILES_PATTERN enforces allowed characters and length
- Matching: fileMatches() converts a simple glob pattern to a case-insensitive regular expression
  - Escapes special regex characters
  - Translates '**/' to any-depth path segment
  - Translates '*' to single-segment wildcard
- Used by:
  - safePattern() to validate incoming patterns
  - repeatedLessonFor() to detect recurring failures across files
  - Rule scoping and active rule selection

```mermaid
flowchart TD
A["Input Pattern"] --> B["Validate with FILES_PATTERN"]
B --> |Invalid| C["Return Empty Pattern"]
B --> |Valid| D["Normalize Path Separators"]
D --> E["Escape Regex Special Chars"]
E --> F["Replace '**/' with Any-Depth Marker"]
F --> G["Replace '*' with Single-Segment Wildcard"]
G --> H["Compile Case-Insensitive Regex"]
H --> I["Test Against Normalized File Paths"]
```

**Diagram sources**
- [memory.js:17-22](file://.agent/tools/memory.js#L17-L22)
- [memory.js:115-131](file://.agent/tools/memory.js#L115-L131)
- [memory.js:177-179](file://.agent/tools/memory.js#L177-L179)

**Section sources**
- [memory.js:17-22](file://.agent/tools/memory.js#L17-L22)
- [memory.js:115-131](file://.agent/tools/memory.js#L115-L131)
- [memory.js:177-179](file://.agent/tools/memory.js#L177-L179)

### Integration with Worker and Memory Distiller
- After a BLOCKER review, worker.js calls distill(id, reviewText, diff), which uses DISTILL.afterReview()
- On failed quality checks, worker.js calls learn('check', DISTILL.checkFailed(...))
- After successful finish, worker.js calls DISTILL.afterFinish() to mark lessons confirmed

```mermaid
sequenceDiagram
participant W as "worker.js"
participant D as "memory-distiller.js"
participant M as "memory.js"
W->>D : afterReview(request, reviewText, diff)
D->>M : saveLessons(list)
D->>M : saveProposals(proposals)
W->>D : checkFailed(request, step, output)
D->>M : saveLessons(list)
W->>D : afterFinish(request)
D->>M : saveLessons(list)
```

**Diagram sources**
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

**Section sources**
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)

### Practical Examples
- From a blocking review:
  - Model returns lessons with category, files_pattern, root_cause, and optional rule
  - System validates and records each lesson, increments occurrences, and may propose a rule
- From a failed check:
  - System picks the first failing line or last line, creates a 'check' lesson, and records it
- Repeated lesson:
  - Same signature appears multiple times; occurrences increase
  - Once occurrences >= PROPOSE_AT and suggested_rule is present, a proposal is added

These behaviors are verified by tests that assert occurrences, files_pattern, and proposal creation.

**Section sources**
- [memory.test.js:144-206](file://.agent/ui/test/memory.test.js#L144-L206)

## Dependency Analysis
- memory-distiller.js depends on:
  - memory.js for storage, validation, and pattern matching
  - worker.js for CLI invocation and state paths
- memory.js provides:
  - Atomic file writes for lessons.jsonl and proposals.json
  - Glob-like pattern matching and rule scoping
- worker.js integrates:
  - Build execution, quality checks, and review orchestration
  - Calls to DISTILL functions at key lifecycle points

```mermaid
graph LR
W["worker.js"] --> D["memory-distiller.js"]
D --> M["memory.js"]
M --> L["lessons.jsonl"]
M --> P["proposals.json"]
```

**Diagram sources**
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)

**Section sources**
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)

## Performance Considerations
- Parsed lessons per review are capped by MAX_PER_REVIEW to limit processing overhead
- Lessons list is truncated to MAX_LESSONS on save to bound storage growth
- One-line normalization reduces payload size and prevents long strings from bloating context
- Atomic writes avoid partial file corruption during crashes
- Pattern matching compiles a single regex per match operation; keep patterns concise

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- No lessons recorded after a review:
  - Ensure the model returns a valid JSON object with a lessons array
  - Verify categories are within the allowed list
  - Confirm parse() does not throw due to malformed content
- Lessons not proposed:
  - Check occurrences < PROPOSE_AT or missing suggested_rule
  - Ensure files_pattern passes safePattern() validation
- Failed check lesson missing:
  - Confirm checkFailed() receives non-empty output
  - Verify affectedFiles is provided so files_pattern is set
- Repeated lesson not detected:
  - Ensure files_pattern matches the actual affected files via fileMatches()
  - Confirm occurrences >= 2 for repeatedLessonFor()

Operational tips:
- Use the CLI mode to reprocess a specific request’s review file
- Inspect lessons.jsonl and proposals.json for current state
- Validate patterns using the same regex constraints as FILES_PATTERN

**Section sources**
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [memory.js:16-22](file://.agent/tools/memory.js#L16-L22)
- [memory.js:115-131](file://.agent/tools/memory.js#L115-L131)
- [memory.js:177-179](file://.agent/tools/memory.js#L177-L179)

## Conclusion
The lesson extraction process reliably turns blocking reviews and failed checks into durable, reusable knowledge. By validating inputs, normalizing text, hashing signatures, and tracking occurrences with file pattern matching, the system surfaces actionable proposals while keeping storage bounded and robust. Configuration knobs like MAX_PER_REVIEW, MAX_LESSONS, PROPOSE_AT, and FILES_PATTERN provide control over behavior and safety.

[No sources needed since this section summarizes without analyzing specific files]