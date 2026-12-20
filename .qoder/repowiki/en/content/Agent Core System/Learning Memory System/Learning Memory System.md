# Learning Memory System

<cite>
**Referenced Files in This Document**
- [memory.js](file://.agent/tools/memory.js)
- [memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [server.js](file://.agent/ui/server.js)
- [distill-rules.md](file://.agent/prompts/distill-rules.md)
- [README.md](file://.agent/memory/README.md)
- [memory.test.js](file://.agent/ui/test/memory.test.js)
- [index.html](file://.agent/ui/index.html)
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
- [ARCHITECTURE_AR.md](file://ARCHITECTURE_AR.md)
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
The Learning Memory System turns repeated failures into approved, signed rules that improve future work without weakening safety gates. Lessons are extracted from blocking reviews and failed quality checks. When a lesson repeats, the system proposes a rule for your review. Only you can approve a rule through the control panel; each approved decision is cryptographically signed so only trusted changes take effect. During builds, the most specific active rules are injected into the agent context to prevent recurring mistakes.

## Project Structure
The memory system lives under `.agent` with three main parts:
- Tools: `memory.js` (storage, signing, filtering, rule block generation) and `memory-distiller.js` (lesson extraction and proposal creation).
- Prompts: `distill-rules.md` (fixed instructions for the model when extracting lessons).
- UI server: `server.js` (only writer of decisions, key management, proposal approval workflow).
- Data: `.agent/memory/` stores lessons, proposals, and signed decisions.

```mermaid
graph TB
subgraph "Tools"
M["memory.js"]
D["memory-distiller.js"]
end
subgraph "Prompts"
P["distill-rules.md"]
end
subgraph "UI Server"
S["server.js"]
end
subgraph "Memory Store"
L["lessons.jsonl"]
R["proposals.json"]
Dc["decisions.jsonl"]
K["~/.agent009/memory.key"]
end
D --> M
S --> M
D --> P
S --> K
M --> L
M --> R
S --> Dc
```

**Diagram sources**
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [server.js:285-353](file://.agent/ui/server.js#L285-L353)
- [distill-rules.md:1-18](file://.agent/prompts/distill-rules.md#L1-L18)
- [README.md:1-8](file://.agent/memory/README.md#L1-L8)

**Section sources**
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [server.js:285-353](file://.agent/ui/server.js#L285-L353)
- [distill-rules.md:1-18](file://.agent/prompts/distill-rules.md#L1-L18)
- [README.md:1-8](file://.agent/memory/README.md#L1-L8)

## Core Components
- Lesson extraction: Converts blocking reviews or failed checks into structured lessons.
- Proposal generation: Repeated lessons become pending proposals awaiting your decision.
- Rule approval: The control panel signs and publishes approved rules with scope and expiry.
- Active rule filtering: Rules are filtered by request kind, project path, and file patterns, then ordered by specificity.
- Rule injection: A bounded text block of approved rules is added to the build context.
- Cryptographic signing: Each decision line is HMAC-signed using a local key outside the project.

Key responsibilities:
- `memory.js`: storage, validation, signing, matching, sorting, and rule block generation.
- `memory-distiller.js`: parsing model output, recording lessons, proposing rules, and confirming fixes.
- `server.js`: key lifecycle, decision writing, proposal approval, and state exposure.

**Section sources**
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [server.js:285-353](file://.agent/ui/server.js#L285-L353)

## Architecture Overview
The flow starts at a blocking review or failed check, produces lessons, escalates to proposals, and becomes signed rules after approval. Builds consume only active, scoped rules.

```mermaid
sequenceDiagram
participant Review as "Review / Check"
participant Distiller as "memory-distiller.js"
participant Memory as "memory.js"
participant Panel as "server.js"
participant Build as "Build Context"
Review->>Distiller : Blocking review or failed check
Distiller->>Memory : Record lessons
Distiller->>Memory : Propose if repeated
Note over Distiller,Memory : Lessons stay out of agent context
Panel->>Memory : Read proposals
Panel->>Panel : Approve/reject proposal
Panel->>Memory : Append signed decision
Build->>Memory : activeRules(ctx)
Memory-->>Build : rulesBlock(rules)
```

**Diagram sources**
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [memory.js:92-156](file://.agent/tools/memory.js#L92-L156)
- [server.js:312-353](file://.agent/ui/server.js#L312-L353)

## Detailed Component Analysis

### Lesson Extraction and Quality Gate Integration
- After a blocking review, the distiller asks the cheapest model (no tools) to return up to three lessons. It parses JSON, validates categories, and normalizes fields.
- After a failed quality check, it records the first failing line as a lesson without calling the model.
- Lessons are stored in `lessons.jsonl`. Each entry tracks occurrences, last seen time, affected files pattern, root cause, fix hint, and suggested rule.
- The fixed prompt file defines the expected lesson schema and constraints.

```mermaid
flowchart TD
Start(["Entry"]) --> Trigger{"Trigger type"}
Trigger --> |Blocking review| CallModel["Call model with diff + review"]
Trigger --> |Failed check| ParseOutput["Parse first failing line"]
CallModel --> ParseJSON["Parse { lessons: [...] }"]
ParseJSON --> Validate["Validate category and fields"]
Validate --> Record["Record or update lesson"]
ParseOutput --> Record
Record --> Repeat{"Occurrences >= 2?"}
Repeat --> |Yes| Propose["Create pending proposal"]
Repeat --> |No| End(["Done"])
Propose --> End
```

**Diagram sources**
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [distill-rules.md:1-18](file://.agent/prompts/distill-rules.md#L1-L18)

**Section sources**
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:93-128](file://.agent/tools/memory-distiller.js#L93-L128)
- [distill-rules.md:1-18](file://.agent/prompts/distill-rules.md#L1-L18)

### Proposal Generation Workflow
- A lesson becomes a proposal when its occurrence count reaches the threshold and a suggested rule exists.
- Proposals include evidence (lesson signatures, related requests, occurrences), created timestamp, and pending status.
- The UI shows pending proposals for editing and approval.

```mermaid
flowchart TD
Lessons["Lessons list"] --> Filter["Filter by occurrences >= 2 and suggested_rule present"]
Filter --> Dedup["Skip if already proposed"]
Dedup --> CleanRule["Clean and validate rule text"]
CleanRule --> CreateProposal["Create proposal with scope and evidence"]
CreateProposal --> Save["Save proposals.json"]
```

**Diagram sources**
- [memory-distiller.js:45-68](file://.agent/tools/memory-distiller.js#L45-L68)

**Section sources**
- [memory-distiller.js:45-68](file://.agent/tools/memory-distiller.js#L45-L68)

### Rule Approval Process and Cryptographic Signing
- The control panel is the sole writer of `decisions.jsonl`.
- On approval, the panel creates a signed decision with scope, rule, rationale, source, timestamps, and status.
- Signing uses an HMAC-SHA256 over selected fields and a key stored outside the project.
- Revocation appends a new line marking the same id as revoked; no record is ever rewritten.

```mermaid
sequenceDiagram
participant User as "User"
participant Panel as "server.js"
participant Key as "~/.agent009/memory.key"
participant Store as "decisions.jsonl"
User->>Panel : Approve proposal (optionally edit rule/scope/days)
Panel->>Key : Read or generate key
Panel->>Panel : cleanScope() and cleanRule()
Panel->>Store : AppendDecision({id,scope,rule,rationale,source,approved_at,expires_at,status,sig})
Store-->>Panel : Signed line persisted
```

**Diagram sources**
- [server.js:292-327](file://.agent/ui/server.js#L292-L327)
- [memory.js:36-56](file://.agent/tools/memory.js#L36-L56)

**Section sources**
- [server.js:292-327](file://.agent/ui/server.js#L292-L327)
- [memory.js:36-56](file://.agent/tools/memory.js#L36-L56)

### Active Rule Filtering by Project and File Context
- Matching considers request kind, normalized project path, and file glob patterns.
- If files are known and none match a file-scoped rule, that rule is excluded unless `filesUnknown` is set.
- Rules are sorted by specificity (files > project > kind), then newest first, capped at five.

```mermaid
flowchart TD
Ctx["Context: kinds, projects, files, filesUnknown"] --> MatchKind{"kind matches?"}
MatchKind --> |No| Exclude["Exclude rule"]
MatchKind --> |Yes| MatchProject{"project matches?"}
MatchProject --> |No| Exclude
MatchProject --> |Yes| MatchFiles{"files pattern matches?"}
MatchFiles --> |No and files known| Exclude
MatchFiles --> |Yes or files unknown| Include["Include rule"]
Include --> Sort["Sort by specificity then date"]
Sort --> Limit["Limit to top N"]
```

**Diagram sources**
- [memory.js:115-145](file://.agent/tools/memory.js#L115-L145)

**Section sources**
- [memory.js:115-145](file://.agent/tools/memory.js#L115-L145)

### Rule Injection via rulesBlock()
- `rulesBlock()` prepends a header and appends bullet points for each rule until a maximum block size is reached.
- Empty input returns an empty string; otherwise, it returns the formatted block for inclusion in prompts.

```mermaid
flowchart TD
Input["Rules array"] --> Empty{"Empty?"}
Empty --> |Yes| ReturnEmpty["Return ''"]
Empty --> |No| Header["Prepend header"]
Header --> Loop["Append '- rule' lines while within MAX_BLOCK"]
Loop --> Output["Return assembled block"]
```

**Diagram sources**
- [memory.js:147-156](file://.agent/tools/memory.js#L147-L156)

**Section sources**
- [memory.js:147-156](file://.agent/tools/memory.js#L147-L156)

### Memory Distiller Functionality
- Parses model responses, enforces allowed categories, and truncates fields safely.
- Records lessons with deduplication by signature, updates occurrences, and links related requests.
- Confirms lessons when a request finishes successfully with an OK review.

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
+oneLine(value, max)
}
Distiller --> Memory : "reads/writes lessons and proposals"
```

**Diagram sources**
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)
- [memory-distiller.js:117-125](file://.agent/tools/memory-distiller.js#L117-L125)
- [memory.js:160-179](file://.agent/tools/memory.js#L160-L179)

**Section sources**
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:70-91](file://.agent/tools/memory-distiller.js#L70-L91)
- [memory-distiller.js:117-125](file://.agent/tools/memory-distiller.js#L117-L125)
- [memory.js:160-179](file://.agent/tools/memory.js#L160-L179)

### Practical Examples

- Extracting a lesson from a blocking review:
  - The worker calls the distiller after a review with verdict BLOCKER.
  - The distiller parses model output and records lessons.
  - See paths: [memory-distiller.js:93-106](file://.agent/tools/memory-distiller.js#L93-L106), [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38).

- Submitting a proposal:
  - When a lesson’s occurrences reach the threshold, a pending proposal appears in the UI.
  - See paths: [memory-distiller.js:45-68](file://.agent/tools/memory-distiller.js#L45-L68), [server.js:340-353](file://.agent/ui/server.js#L340-L353).

- Approving a rule:
  - Edit rule, scope, and days in the panel, then approve.
  - The panel signs the decision and appends it to `decisions.jsonl`.
  - See paths: [server.js:312-327](file://.agent/ui/server.js#L312-L327), [memory.js:36-56](file://.agent/tools/memory.js#L36-L56).

- Applying rules during builds:
  - The build computes active rules for the current context and injects the rules block.
  - See paths: [memory.js:137-156](file://.agent/tools/memory.js#L137-L156).

- UI display of memory state:
  - The memory tab renders decisions, proposals, and recent lessons.
  - See paths: [index.html:538-551](file://.agent/ui/index.html#L538-L551).

**Section sources**
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:45-68](file://.agent/tools/memory-distiller.js#L45-L68)
- [memory-distiller.js:93-106](file://.agent/tools/memory-distiller.js#L93-L106)
- [server.js:312-353](file://.agent/ui/server.js#L312-L353)
- [memory.js:137-156](file://.agent/tools/memory.js#L137-L156)
- [index.html:538-551](file://.agent/ui/index.html#L538-L551)

## Dependency Analysis
- `memory-distiller.js` depends on `memory.js` for storage, validation, and proposal handling.
- `server.js` depends on `memory.js` for reading decisions and signing/appending decisions.
- `distill-rules.md` provides fixed instructions used by the distiller’s model call.
- Tests verify rule selection, forbidden rule rejection, and integration with the worker.

```mermaid
graph LR
Distiller["memory-distiller.js"] --> Memory["memory.js"]
Server["server.js"] --> Memory
Distiller --> Prompt["distill-rules.md"]
Tests["memory.test.js"] --> Server
Tests --> Memory
```

**Diagram sources**
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [server.js:285-353](file://.agent/ui/server.js#L285-L353)
- [memory.test.js:123-142](file://.agent/ui/test/memory.test.js#L123-L142)

**Section sources**
- [memory-distiller.js:1-144](file://.agent/tools/memory-distiller.js#L1-L144)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [server.js:285-353](file://.agent/ui/server.js#L285-L353)
- [memory.test.js:123-142](file://.agent/ui/test/memory.test.js#L123-L142)

## Performance Considerations
- Keep lessons concise; the distiller limits parsed items per review and truncates fields.
- Active rule filtering sorts by specificity and caps results to five, minimizing context size.
- Rule block generation stops at a maximum block length to avoid oversized prompts.
- Atomic writes prevent corruption on crashes and reduce read contention.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Invalid or unsigned decisions are ignored; the reader reports an invalid count.
  - See: [memory.js:92-113](file://.agent/tools/memory.js#L92-L113).
- Forbidden rule content (approvals, merging, pushing, skipping checks, settings edits) is rejected.
  - See: [memory.js:50-56](file://.agent/tools/memory.js#L50-L56), [server.js:312-327](file://.agent/ui/server.js#L312-L327).
- Expired or revoked decisions do not appear as active.
  - See: [memory.js:105-113](file://.agent/tools/memory.js#L105-L113).
- If a lesson reappears after approval, the decision is marked ineffective in the UI.
  - See: [server.js:355-372](file://.agent/ui/server.js#L355-L372).
- Tests cover rule selection, forbidden rule rejection, and worker integration.
  - See: [memory.test.js:123-142](file://.agent/ui/test/memory.test.js#L123-L142), [memory.test.js:230-251](file://.agent/ui/test/memory.test.js#L230-L251).

**Section sources**
- [memory.js:50-56](file://.agent/tools/memory.js#L50-L56)
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)
- [server.js:312-327](file://.agent/ui/server.js#L312-L327)
- [server.js:355-372](file://.agent/ui/server.js#L355-L372)
- [memory.test.js:123-142](file://.agent/ui/test/memory.test.js#L123-L142)
- [memory.test.js:230-251](file://.agent/ui/test/memory.test.js#L230-L251)

## Conclusion
The Learning Memory System converts repeated failures into safe, scoped, and signed rules. Lessons are never sent to the agent as rules; only approved decisions travel into contexts. The control panel remains the single authority for approvals, and cryptographic signing ensures integrity. Active rule filtering keeps injections precise and bounded, improving reliability across builds.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Configuration Options
- Memory storage location: `.agent/memory/` (per machine, not committed).
  - See: [README.md:1-8](file://.agent/memory/README.md#L1-L8).
- Decision default expiry: 90 days, maximum 3650 days.
  - See: [server.js:289-290](file://.agent/ui/server.js#L289-L290).
- Rule scope: kind (`any`, `project`, `update`, `hook`, `skill`, `mode`, `other`), project path, and file glob pattern.
  - See: [memory.js:16-18](file://.agent/tools/memory.js#L16-L18), [memory.js:58-65](file://.agent/tools/memory.js#L58-L65).
- Rule limits: maximum rule length, maximum block size, maximum rules injected, maximum lessons retained.
  - See: [memory.js:17-21](file://.agent/tools/memory.js#L17-L21), [memory.js:137-156](file://.agent/tools/memory.js#L137-L156), [memory.js:162-165](file://.agent/tools/memory.js#L162-L165).
- Approval workflow: proposals require user decision; revocation appends a new signed line.
  - See: [server.js:330-353](file://.agent/ui/server.js#L330-L353).

**Section sources**
- [README.md:1-8](file://.agent/memory/README.md#L1-L8)
- [server.js:289-290](file://.agent/ui/server.js#L289-L290)
- [memory.js:16-21](file://.agent/tools/memory.js#L16-L21)
- [memory.js:58-65](file://.agent/tools/memory.js#L58-L65)
- [memory.js:137-156](file://.agent/tools/memory.js#L137-L156)
- [memory.js:162-165](file://.agent/tools/memory.js#L162-L165)
- [server.js:330-353](file://.agent/ui/server.js#L330-L353)

### Implementation Details Summary
- Lesson parsing: strict JSON shape, allowed categories, field normalization, and truncation.
  - See: [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38), [distill-rules.md:1-18](file://.agent/prompts/distill-rules.md#L1-L18).
- Proposal creation: threshold-based, deduplicated, with evidence and pending status.
  - See: [memory-distiller.js:45-68](file://.agent/tools/memory-distiller.js#L45-L68).
- Rule validation: forbidden keywords enforced, scope cleaned, lengths checked.
  - See: [memory.js:50-65](file://.agent/tools/memory.js#L50-L65).
- rulesBlock(): header plus bullets bounded by maximum block size.
  - See: [memory.js:147-156](file://.agent/tools/memory.js#L147-L156).

**Section sources**
- [memory-distiller.js:25-38](file://.agent/tools/memory-distiller.js#L25-L38)
- [memory-distiller.js:45-68](file://.agent/tools/memory-distiller.js#L45-L68)
- [memory.js:50-65](file://.agent/tools/memory.js#L50-L65)
- [memory.js:147-156](file://.agent/tools/memory.js#L147-L156)
- [distill-rules.md:1-18](file://.agent/prompts/distill-rules.md#L1-L18)

### Build Integration Notes
- The worker passes the approved rules into the build message; only rules matching the current context are included.
- A blocked review increases lesson occurrences; successful completion confirms earlier lessons.
- See: [AGENT_GUIDE.md:353-369](file://AGENT_GUIDE.md#L353-L369), [ARCHITECTURE_AR.md:201-216](file://ARCHITECTURE_AR.md#L201-L216).

**Section sources**
- [AGENT_GUIDE.md:353-369](file://AGENT_GUIDE.md#L353-L369)
- [ARCHITECTURE_AR.md:201-216](file://ARCHITECTURE_AR.md#L201-L216)