# Rule Approval Workflow

<cite>
**Referenced Files in This Document**
- [memory.js](file://.agent/tools/memory.js)
- [server.js](file://.agent/ui/server.js)
- [build-rules.md](file://.agent/prompts/build-rules.md)
- [requests-inbox.js](file://.agent/hooks/requests-inbox.js)
- [route.js](file://.agent/tools/route.js)
- [index.html](file://.agent/ui/index.html)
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
This document explains the complete lifecycle of approved rules from proposal to active state, including validation, cryptographic signing, storage format, and runtime application during builds. It covers how rules are proposed, reviewed, approved or revoked, how they are filtered by scope and specificity, and how they are injected into the agent context. Security considerations, key management best practices, and expiration handling are also included.

## Project Structure
The rule approval workflow spans a small set of focused components:
- Control panel server that accepts approvals, signs decisions, and persists them.
- Memory module that validates, signs, reads, filters, and formats rules for injection.
- Hooks and prompts that inject active rules into the agent context at build time.
- Routing utilities that influence model selection based on task complexity (not directly part of rule approval but relevant to build-time behavior).

```mermaid
graph TB
subgraph "Control Panel"
UI["Browser UI<br/>.agent/ui/index.html"]
Server[".agent/ui/server.js"]
end
subgraph "Memory Layer"
Memory[".agent/tools/memory.js"]
KeyFile["User home<br/>memory.key"]
Decisions[".agent/memory/decisions.jsonl"]
end
subgraph "Build-Time Integration"
InboxHook[".agent/hooks/requests-inbox.js"]
BuildRulesPrompt[".agent/prompts/build-rules.md"]
RouteTool[".agent/tools/route.js"]
end
UI --> Server
Server --> Memory
Memory --> KeyFile
Memory --> Decisions
InboxHook --> Memory
InboxHook --> BuildRulesPrompt
RouteTool --> Memory
```

**Diagram sources**
- [server.js:285-352](file://.agent/ui/server.js#L285-L352)
- [memory.js:36-67](file://.agent/tools/memory.js#L36-L67)
- [memory.js:92-156](file://.agent/tools/memory.js#L92-L156)
- [requests-inbox.js:1-27](file://.agent/hooks/requests-inbox.js#L1-L27)
- [build-rules.md:1-14](file://.agent/prompts/build-rules.md#L1-L14)
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)

**Section sources**
- [server.js:285-352](file://.agent/ui/server.js#L285-L352)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [requests-inbox.js:1-27](file://.agent/hooks/requests-inbox.js#L1-L27)
- [build-rules.md:1-14](file://.agent/prompts/build-rules.md#L1-L14)
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)

## Core Components
- Control panel server: Accepts approve/reject actions, validates inputs, computes expiry, signs decisions, and appends to decisions.jsonl.
- Memory module: Validates rule text and scope, enforces forbidden patterns, computes HMAC-SHA256 signatures, reads decisions, filters active ones, sorts by specificity and recency, and produces the rules block for injection.
- Hook integration: Injects active rules into the agent context at session start or when rules change.
- Build prompt: Provides fixed worker rules; active user-approved rules are appended alongside.
- Routing tool: Selects models based on task difficulty; may consult memory lessons indirectly.

Key responsibilities:
- Validation: Text cleaning, forbidden pattern detection, scope normalization and constraints.
- Signing: HMAC-SHA256 over deterministic fields using an external key.
- Storage: Append-only JSONL with id, scope, rule, rationale, source, approved_at, expires_at, status, and sig.
- Filtering: Active, non-expired, non-revoked rules matching kind/project/files.
- Sorting: Most specific first, then newest.
- Injection: Compact rules block appended to system prompt.

**Section sources**
- [server.js:285-352](file://.agent/ui/server.js#L285-L352)
- [memory.js:36-67](file://.agent/tools/memory.js#L36-L67)
- [memory.js:92-156](file://.agent/tools/memory.js#L92-L156)
- [requests-inbox.js:1-27](file://.agent/hooks/requests-inbox.js#L1-L27)
- [build-rules.md:1-14](file://.agent/prompts/build-rules.md#L1-L14)

## Architecture Overview
The rule approval workflow is append-only and signature-verified. The control panel is the only writer of decisions.jsonl. Readers verify signatures and compute current state (active/expired/revoked). At build time, active rules are filtered by scope and injected into the agent context.

```mermaid
sequenceDiagram
participant User as "User"
participant UI as "Browser UI"
participant Panel as "Control Panel Server"
participant Mem as "Memory Module"
participant Store as "decisions.jsonl"
participant Hook as "Inbox Hook"
participant Agent as "Agent Context"
User->>UI : Approve/Reject proposal
UI->>Panel : POST decision (approve/reject)
Panel->>Mem : cleanScope + cleanRule
Panel->>Mem : sign(decision, key)
Panel->>Store : append signed decision
Note over Store : Append-only; last line per id wins
Hook->>Mem : decisions()
Mem->>Store : read all lines
Mem-->>Hook : {all, active, invalid}
Hook->>Agent : Inject rules block (top N)
```

**Diagram sources**
- [server.js:285-352](file://.agent/ui/server.js#L285-L352)
- [memory.js:92-156](file://.agent/tools/memory.js#L92-L156)
- [requests-inbox.js:1-27](file://.agent/hooks/requests-inbox.js#L1-L27)

## Detailed Component Analysis

### Proposal to Decision Lifecycle
- Proposals are stored separately and can be edited before approval.
- Approving a proposal creates a new signed decision with computed expiry and status active.
- Rejection updates proposal status without creating a decision.
- Revocation appends a new line with status revoked for the same id.

```mermaid
flowchart TD
Start(["Proposal received"]) --> Validate["Validate proposal fields"]
Validate --> Decision{"Approve?"}
Decision --> |No| Reject["Set proposal rejected"]
Decision --> |Yes| CreateDecision["Create decision:<br/>id, scope, rule, rationale,<br/>source, approved_at, expires_at, status=active"]
CreateDecision --> Sign["Compute HMAC-SHA256 signature"]
Sign --> Persist["Append to decisions.jsonl"]
Persist --> End(["Active decision available"])
Reject --> End
```

**Diagram sources**
- [server.js:339-352](file://.agent/ui/server.js#L339-L352)
- [server.js:301-327](file://.agent/ui/server.js#L301-L327)
- [memory.js:43-46](file://.agent/tools/memory.js#L43-L46)

**Section sources**
- [server.js:339-352](file://.agent/ui/server.js#L339-L352)
- [server.js:301-327](file://.agent/ui/server.js#L301-L327)

### Rule Validation and Scope Enforcement
- Rule text is normalized to a single line, length-limited, and checked against forbidden patterns that attempt to bypass checks, modify settings, or alter permissions.
- Scope is normalized: kind must be one of allowed values; project path is constrained; files pattern is validated against a strict character set.
- Forbidden patterns include attempts to skip reviews, approvals, hooks, tests, or to modify configuration files.

```mermaid
flowchart TD
Input(["Raw rule text and scope"]) --> CleanText["Normalize and trim<br/>Enforce max length"]
CleanText --> ForbiddenCheck{"Forbidden pattern?"}
ForbiddenCheck --> |Yes| Error["Reject input"]
ForbiddenCheck --> |No| NormalizeScope["Normalize kind, project, files"]
NormalizeScope --> PatternCheck{"Files pattern valid?"}
PatternCheck --> |No| Error
PatternCheck --> |Yes| Validated(["Validated rule and scope"])
```

**Diagram sources**
- [memory.js:48-65](file://.agent/tools/memory.js#L48-L65)

**Section sources**
- [memory.js:48-65](file://.agent/tools/memory.js#L48-L65)

### Cryptographic Signing Mechanism
- Each decision includes a deterministic signature computed over a fixed field list using HMAC-SHA256.
- The signing key is stored outside the project in the user’s home directory and is created with restrictive permissions if missing.
- Readers verify the signature; invalid entries are counted and ignored.

```mermaid
classDiagram
class Decision {
+string id
+object scope
+string rule
+string rationale
+string source
+string approved_at
+string expires_at
+string status
+string sig
}
class MemoryModule {
+readKey() string
+sign(d, key) string
+decisions(now) object
}
Decision --> MemoryModule : "sig = sign(Decision, key)"
```

**Diagram sources**
- [memory.js:36-46](file://.agent/tools/memory.js#L36-L46)
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)
- [server.js:292-305](file://.agent/ui/server.js#L292-L305)

**Section sources**
- [memory.js:36-46](file://.agent/tools/memory.js#L36-L46)
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)
- [server.js:292-305](file://.agent/ui/server.js#L292-L305)

### Decision Storage Format (decisions.jsonl)
Each line is a JSON object with the following fields:
- id: Unique identifier for the decision.
- scope: Object with kind, project, and files.
- rule: Cleaned, validated rule text.
- rationale: Short explanation for the decision.
- source: Origin of the decision (e.g., user or proposal).
- approved_at: ISO timestamp when approved.
- expires_at: ISO timestamp when the decision becomes inactive.
- status: active or revoked.
- sig: HMAC-SHA256 signature over deterministic fields.

Readers compute current state:
- If status is not active, state is revoked.
- If expires_at is present and in the past, state is expired.
- Otherwise, state is active.

**Section sources**
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)
- [server.js:312-327](file://.agent/ui/server.js#L312-L327)

### Rule Application During Builds
- Active rules are filtered by context: kind, project, and files.
- Specificity scoring prioritizes more precise scopes:
  - files presence adds specificity.
  - project constraint adds specificity.
  - kind constraint adds specificity.
- Rules are sorted by specificity descending, then by approved_at descending.
- A compact rules block is generated and appended to the agent context, capped by a maximum block size and limited to a maximum number of rules.

```mermaid
flowchart TD
Load(["Load decisions"]) --> Filter["Filter by kind/project/files"]
Filter --> Score["Score specificity"]
Score --> Sort["Sort by specificity desc, then approved_at desc"]
Sort --> Slice["Limit to top N rules"]
Slice --> Block["Build rules block"]
Block --> Inject["Inject into agent context"]
```

**Diagram sources**
- [memory.js:115-156](file://.agent/tools/memory.js#L115-L156)

**Section sources**
- [memory.js:115-156](file://.agent/tools/memory.js#L115-L156)

### Practical Examples

#### Approving a Rule Through the Control Panel
- Open the control panel link printed by the server.
- Submit an approve action with optional edits to rule, scope, and days.
- The server validates inputs, computes expiry, signs the decision, and appends it to decisions.jsonl.

```mermaid
sequenceDiagram
participant User as "User"
participant UI as "Browser UI"
participant Panel as "Control Panel Server"
participant Mem as "Memory Module"
participant Store as "decisions.jsonl"
User->>UI : Fill form (rule, scope, days)
UI->>Panel : POST approve
Panel->>Mem : cleanScope + cleanRule
Panel->>Mem : sign(decision, key)
Panel->>Store : append signed decision
Store-->>Panel : success
Panel-->>UI : updated list
```

**Diagram sources**
- [server.js:312-327](file://.agent/ui/server.js#L312-L327)
- [server.js:301-305](file://.agent/ui/server.js#L301-L305)

#### Verifying a Signature
- Read decisions.jsonl and recompute the signature using the external key.
- Compare the recomputed signature with the stored sig; mismatches are counted as invalid and ignored.

```mermaid
flowchart TD
Read(["Read decisions.jsonl"]) --> Verify["Recompute HMAC-SHA256(sig fields, key)"]
Verify --> Match{"Matches stored sig?"}
Match --> |Yes| Keep["Include decision"]
Match --> |No| Ignore["Count invalid and ignore"]
```

**Diagram sources**
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)
- [memory.js:43-46](file://.agent/tools/memory.js#L43-L46)

#### Injecting Rules Into Agent Context
- At session start or when rules change, the hook reads active rules and appends a concise rules block to the agent context.
- The build prompt provides fixed worker rules; active user-approved rules are appended alongside.

```mermaid
sequenceDiagram
participant Hook as "Inbox Hook"
participant Mem as "Memory Module"
participant Prompt as "Build Rules Prompt"
participant Agent as "Agent Context"
Hook->>Mem : decisions()
Mem-->>Hook : active rules
Hook->>Prompt : load fixed rules
Hook->>Agent : append fixed rules + active rules block
```

**Diagram sources**
- [requests-inbox.js:1-27](file://.agent/hooks/requests-inbox.js#L1-L27)
- [build-rules.md:1-14](file://.agent/prompts/build-rules.md#L1-L14)
- [memory.js:147-156](file://.agent/tools/memory.js#L147-L156)

### Security Considerations and Key Management Best Practices
- The signing key resides outside the project in the user’s home directory and is created with restrictive file permissions.
- Only the control panel writes decisions.jsonl; readers ignore any entry with an invalid signature.
- Use short-lived expirations for temporary rules and revoke decisions promptly when no longer needed.
- Avoid editing decisions.jsonl manually; always use the control panel to ensure signatures remain valid.
- Treat the key as secret; back it up securely and restrict access.

**Section sources**
- [memory.js:33-41](file://.agent/tools/memory.js#L33-L41)
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)
- [server.js:292-305](file://.agent/ui/server.js#L292-L305)

### Rule Expiration Handling
- Expiry is computed from approved_at plus days provided during approval.
- When reading decisions, any active decision whose expires_at is in the past is treated as expired and excluded from active rules.
- Tests confirm that revoked and expired decisions are not considered active.

**Section sources**
- [memory.js:105-113](file://.agent/tools/memory.js#L105-L113)
- [server.js:312-327](file://.agent/ui/server.js#L312-L327)

## Dependency Analysis
- Control panel depends on memory module for validation, signing, and decision management.
- Memory module depends on filesystem I/O and crypto for HMAC-SHA256.
- Hook integration depends on memory module to fetch active rules and on build prompt for fixed worker rules.
- Routing tool may consult memory lessons indirectly to adjust model selection.

```mermaid
graph LR
Server[".agent/ui/server.js"] --> Memory[".agent/tools/memory.js"]
Hook[".agent/hooks/requests-inbox.js"] --> Memory
Prompt[".agent/prompts/build-rules.md"] --> Hook
Route[".agent/tools/route.js"] --> Memory
```

**Diagram sources**
- [server.js:285-352](file://.agent/ui/server.js#L285-L352)
- [memory.js:92-156](file://.agent/tools/memory.js#L92-L156)
- [requests-inbox.js:1-27](file://.agent/hooks/requests-inbox.js#L1-L27)
- [build-rules.md:1-14](file://.agent/prompts/build-rules.md#L1-L14)
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)

**Section sources**
- [server.js:285-352](file://.agent/ui/server.js#L285-L352)
- [memory.js:92-156](file://.agent/tools/memory.js#L92-L156)
- [requests-inbox.js:1-27](file://.agent/hooks/requests-inbox.js#L1-L27)
- [build-rules.md:1-14](file://.agent/prompts/build-rules.md#L1-L14)
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)

## Performance Considerations
- decisions.jsonl is append-only; readers process all lines once per call. For large histories, consider pruning old decisions via revocations or periodic cleanup.
- Specificity sorting is O(n log n) where n is the number of active rules; keep the number of active rules small (default limit applies).
- File pattern matching compiles a regex per match; avoid overly complex patterns.
- Rules block generation truncates content to fit within a maximum block size to prevent context bloat.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Invalid signature: Ensure the external key exists and matches what was used to sign decisions. Entries with mismatched sig are ignored and counted as invalid.
- Expired rules: Check expires_at timestamps; expired decisions are not active.
- Revoked rules: Confirm status is active; revoked decisions are excluded from active rules.
- Scope mismatches: Verify kind, project, and files pattern align with the build context.
- Input errors: The control panel returns 400 errors with reasons for invalid rule text, scope, or days.

**Section sources**
- [memory.js:92-113](file://.agent/tools/memory.js#L92-L113)
- [server.js:307-327](file://.agent/ui/server.js#L307-L327)

## Conclusion
The rule approval workflow ensures that only validated, signed, and scoped rules become active in the agent context. Append-only persistence and HMAC-SHA256 signatures protect integrity, while scope filtering and specificity-based sorting ensure precise and timely rule application. Expiration and revocation provide safe lifecycles, and the control panel centralizes secure approvals. Following the key management and security recommendations maintains robust protection against tampering and misuse.