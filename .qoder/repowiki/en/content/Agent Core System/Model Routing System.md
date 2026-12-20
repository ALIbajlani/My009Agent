# Model Routing System

<cite>
**Referenced Files in This Document**
- [route.js](file://.agent/tools/route.js)
- [worker.js](file://.agent/tools/worker.js)
- [memory.js](file://.agent/tools/memory.js)
- [routing.test.js](file://.agent/ui/test/routing.test.js)
- [README.md](file://README.md)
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
10. [Appendices](#appendices)

## Introduction
This document explains the Model Routing System that automatically selects the most appropriate Claude model for a task based on complexity assessment. It covers the routing decision algorithm, cost optimization strategies, escalation mechanisms when builds fail, and how affected files influence model selection. It also documents configuration options for model preferences, complexity thresholds, and escalation rules, with practical examples and performance considerations.

## Project Structure
The routing system is implemented as a small Node module and integrated into the worker pipeline:
- The router lives in .agent/tools/route.js and exposes models(), route(), escalate(), and score().
- The worker in .agent/tools/worker.js calls ROUTE.route() for each build step and review, records usage, and escalates on failure.
- Memory integration in .agent/tools/memory.js provides repeated-lesson detection that can increase difficulty for files with recurring issues.
- Tests in .agent/ui/test/routing.test.js validate routing behavior and escalation.

```mermaid
graph TB
A["Worker (worker.js)"] --> B["Router (route.js)"]
B --> C["Models config (.agent/state/models.json)"]
B --> D["Memory (memory.js)"]
A --> E["Claude CLI via runClaude()"]
A --> F["Usage recording & monitoring"]
```

**Diagram sources**
- [worker.js:24-29](file://.agent/tools/worker.js#L24-L29)
- [route.js:31-47](file://.agent/tools/route.js#L31-L47)
- [memory.js:176-179](file://.agent/tools/memory.js#L176-L179)

**Section sources**
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [worker.js:24-29](file://.agent/tools/worker.js#L24-L29)
- [memory.js:1-187](file://.agent/tools/memory.js#L1-L187)
- [routing.test.js:1-275](file://.agent/ui/test/routing.test.js#L1-L275)

## Core Components
- Router module:
  - models(): loads default model identifiers and overrides from .agent/state/models.json.
  - score(task): computes a numeric difficulty score from text patterns, file count, length, failed attempts, and memory lessons.
  - route(task): returns { model, tier, score, affectedFiles, reason } using thresholds to pick haiku, sonnet, or opus.
  - escalate(model): moves one step up the ladder; opus stays opus.
- Worker integration:
  - Calls ROUTE.route() per task, runs Claude with the chosen model, records usage, and escalates once on failure.
  - Uses ROUTE.models().haiku for distillation tasks.
  - Review always uses Opus via ROUTE.route({ kind: 'review' }).model.
- Memory integration:
  - repeatedLessonFor(files) increases difficulty by 1 point if files have caused repeated failures.

**Section sources**
- [route.js:18-99](file://.agent/tools/route.js#L18-L99)
- [worker.js:183-194](file://.agent/tools/worker.js#L183-L194)
- [worker.js:218-221](file://.agent/tools/worker.js#L218-L221)
- [worker.js:321-383](file://.agent/tools/worker.js#L321-L383)
- [worker.js:486-498](file://.agent/tools/worker.js#L486-L498)
- [memory.js:176-179](file://.agent/tools/memory.js#L176-L179)

## Architecture Overview
The routing system sits between the worker and the model provider. The worker decides which task to execute, asks the router for the cheapest capable model, executes it, and escalates on failure. Memory influences scoring for files with repeated issues.

```mermaid
sequenceDiagram
participant W as "Worker"
participant R as "Router"
participant M as "Models Config"
participant Y as "Memory"
participant C as "Claude CLI"
W->>R : route({kind : 'build', text, affectedFiles})
R->>M : models()
M-->>R : {haiku, sonnet, opus, fable}
R->>Y : repeatedLessonFor(affectedFiles)?
Y-->>R : boolean
R-->>W : {model, tier, score, affectedFiles, reason}
W->>C : runClaude(prompt, model)
alt failure and not at top
W->>R : escalate(model)
R-->>W : next model
W->>C : runClaude(prompt, escalated model)
end
W->>W : recordUsage(id, phase, model, usage)
```

**Diagram sources**
- [route.js:31-99](file://.agent/tools/route.js#L31-L99)
- [worker.js:321-383](file://.agent/tools/worker.js#L321-L383)
- [memory.js:176-179](file://.agent/tools/memory.js#L176-L179)

## Detailed Component Analysis

### Route Algorithm and Thresholds
The router evaluates a task’s difficulty score and maps it to a model tier:
- Critical topics add 4 points.
- Complex topics add 2 points.
- Large scope adds 2 points.
- Affected files: >10 adds 3; >=4 adds 2; >1 adds 1.
- Task text length: >1200 adds 2; >400 adds 1.
- Failed attempts: +2 points.
- Simple action heuristics cap points to 1 unless overridden by critical/complex/large-scope or many files.
- Repeated lesson for affected files: +1 point.
- Tier mapping:
  - 0–1 points → haiku
  - 2–3 points → sonnet
  - ≥4 points → opus
- Planning and review tasks always use opus regardless of score.

```mermaid
flowchart TD
Start(["Start route(task)"]) --> Kind{"kind == plan or review?"}
Kind --> |Yes| UseOpus["Return opus"]
Kind --> |No| Score["score(task)"]
Score --> Points{"points <= 1 ?"}
Points --> |Yes| Haiku["tier = haiku"]
Points --> |No| CheckSonnet{"points <= 3 ?"}
CheckSonnet --> |Yes| Sonnet["tier = sonnet"]
CheckSonnet --> |No| Opus["tier = opus"]
Haiku --> Return["Return {model, tier, score, affectedFiles, reason}"]
Sonnet --> Return
Opus --> Return
```

**Diagram sources**
- [route.js:58-88](file://.agent/tools/route.js#L58-L88)

**Section sources**
- [route.js:25-30](file://.agent/tools/route.js#L25-L30)
- [route.js:58-88](file://.agent/tools/route.js#L58-L88)

### Escalation Mechanism
Escalation moves one step up the model ladder after a failed attempt:
- haiku → sonnet
- sonnet → opus
- opus → opus (no further escalation)

The worker escalates once per task before failing permanently.

```mermaid
flowchart TD
Fail["Build failed"] --> Top{"Is current model at top?"}
Top --> |Yes| Abort["Fail request"]
Top --> |No| Next["escalate(model)"]
Next --> Retry["Retry with next model"]
Retry --> Success{"Success?"}
Success --> |Yes| Done["Complete task"]
Success --> |No| Abort
```

**Diagram sources**
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)
- [worker.js:339-346](file://.agent/tools/worker.js#L339-L346)

**Section sources**
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)
- [worker.js:339-346](file://.agent/tools/worker.js#L339-L346)

### Configuration: models.json
Model identifiers are defined by defaults and can be overridden by .agent/state/models.json:
- Defaults: haiku, sonnet, opus, fable.
- The router merges any string overrides found in models.json.
- Fable is not auto-selected; set it explicitly in models.json when desired.

Practical guidance:
- To change model IDs without changing code, edit .agent/state/models.json.
- Keep keys lowercase matching the internal names (haiku, sonnet, opus, fable).

**Section sources**
- [route.js:18-23](file://.agent/tools/route.js#L18-L23)
- [route.js:35-47](file://.agent/tools/route.js#L35-L47)

### Integration with the Worker System
The worker integrates routing across the build lifecycle:
- For each task, it calls ROUTE.route() with kind='build', text, and affectedFiles.
- It runs Claude with the routed model and records usage.
- On failure, it escalates once and retries.
- Review tasks use kind='review' and always select opus.
- Distillation uses the cheapest model (haiku) to minimize cost.

```mermaid
sequenceDiagram
participant W as "Worker"
participant R as "Router"
participant C as "Claude CLI"
W->>R : route({kind : 'build', text, affectedFiles})
R-->>W : {model, tier, ...}
W->>C : runClaude(prompt, model)
alt failure
W->>R : escalate(model)
R-->>W : next model
W->>C : runClaude(prompt, escalated model)
end
W->>W : recordUsage(...)
```

**Diagram sources**
- [worker.js:321-383](file://.agent/tools/worker.js#L321-L383)
- [worker.js:183-194](file://.agent/tools/worker.js#L183-L194)
- [worker.js:486-498](file://.agent/tools/worker.js#L486-L498)

**Section sources**
- [worker.js:321-383](file://.agent/tools/worker.js#L321-L383)
- [worker.js:183-194](file://.agent/tools/worker.js#L183-L194)
- [worker.js:486-498](file://.agent/tools/worker.js#L486-L498)

### Practical Routing Scenarios
Examples validated by tests:
- Small single-file typo fix → Haiku.
- Multi-file feature (e.g., product list with filters and cart) → Sonnet.
- Security/architecture or large brief → Opus.
- Simple edit remains Haiku even in large repos when affectedFiles is small.
- Unknown affectedFiles count treated as zero.
- Critical security tasks use Opus even with one affected file.
- Arabic security descriptions classified as critical.
- Large multi-file changes may still route to Sonnet depending on score.
- Planning and review always use Opus.
- Failed attempt escalates one step; Opus stays Opus.

These scenarios demonstrate how text semantics, affected files, and failure history drive model selection.

**Section sources**
- [routing.test.js:66-124](file://.agent/ui/test/routing.test.js#L66-L124)
- [routing.test.js:126-162](file://.agent/ui/test/routing.test.js#L126-L162)

### Cost Optimization Strategies
- Automatic tiering ensures cheaper models are used whenever possible.
- Prompt cache stability reduces token costs by keeping fixed context byte-identical.
- Distillation uses the cheapest model (Haiku) to extract lessons.
- Usage recording tracks input/output/cache/cost per run for visibility and tuning.

Guidance:
- Keep prompts stable and avoid frequent edits to fixed context files during runs.
- Use affectedFiles to limit scope and keep scores low for simple tasks.
- Monitor recorded usage to identify opportunities for caching or prompt refinement.

**Section sources**
- [AGENT_GUIDE.md:327-351](file://AGENT_GUIDE.md#L327-L351)
- [worker.js:138-148](file://.agent/tools/worker.js#L138-L148)
- [worker.js:183-194](file://.agent/tools/worker.js#L183-L194)

## Dependency Analysis
The routing system has clear dependencies:
- Worker depends on Router for model selection and escalation.
- Router depends on Models config and Memory for scoring.
- Memory provides repeated-lesson signals that affect difficulty.

```mermaid
graph LR
Worker["worker.js"] --> Router["route.js"]
Router --> Models[".agent/state/models.json"]
Router --> Memory["memory.js"]
Worker --> Claude["Claude CLI"]
```

**Diagram sources**
- [worker.js:24-29](file://.agent/tools/worker.js#L24-L29)
- [route.js:31-47](file://.agent/tools/route.js#L31-L47)
- [memory.js:176-179](file://.agent/tools/memory.js#L176-L179)

**Section sources**
- [worker.js:24-29](file://.agent/tools/worker.js#L24-L29)
- [route.js:31-47](file://.agent/tools/route.js#L31-L47)
- [memory.js:176-179](file://.agent/tools/memory.js#L176-L179)

## Performance Considerations
- Complexity scoring is deterministic and lightweight, relying on regex checks and simple arithmetic.
- AffectedFiles prioritization prevents repository size from inflating scores for tiny tasks.
- Escalation is limited to one retry per task to avoid excessive cost.
- Prompt cache benefits come from stable fixed context; avoid mid-run edits to rule files.
- Usage metrics enable ongoing optimization of prompts and model choices.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Unexpected model selection:
  - Verify affectedFiles is provided and accurate; unknown counts default to zero.
  - Check task text for critical/complex/large-scope keywords that raise score.
  - Confirm failedAttempts and memory lessons are not inflating score unexpectedly.
- Escalation not happening:
  - Ensure the first attempt truly fails; escalation only triggers on non-zero exit or error flag.
  - Opus cannot escalate further; verify the initial tier was not already opus.
- Configuration not applied:
  - Ensure .agent/state/models.json exists and contains valid JSON strings for keys haiku/sonnet/opus/fable.
  - Broken JSON leaves defaults in place; check syntax.

Operational tips:
- Use the CLI to preview routing: node .agent/tools/route.js "<task text>" [files].
- Inspect recorded usage in the control panel to understand token and cost distribution.

**Section sources**
- [route.js:101-111](file://.agent/tools/route.js#L101-L111)
- [route.js:35-47](file://.agent/tools/route.js#L35-L47)
- [worker.js:138-148](file://.agent/tools/worker.js#L138-L148)

## Conclusion
The Model Routing System balances cost and capability by scoring tasks and selecting the cheapest capable model, with robust escalation and memory-aware adjustments. Its integration with the worker ensures consistent behavior across builds and reviews, while configuration flexibility allows teams to tailor model identifiers and maintain cost efficiency through prompt caching and measured usage.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Configuration Options Summary
- Model identifiers:
  - Keys: haiku, sonnet, opus, fable.
  - Location: .agent/state/models.json.
  - Behavior: Overrides defaults; broken JSON falls back to defaults.
- Complexity thresholds:
  - Critical topics: +4 points.
  - Complex topics: +2 points.
  - Large scope: +2 points.
  - Affected files: >10 (+3), >=4 (+2), >1 (+1).
  - Text length: >1200 (+2), >400 (+1).
  - Failed attempts: +2 points.
  - Simple action heuristic caps score to 1 unless overridden.
  - Repeated lesson for affected files: +1 point.
  - Tier mapping: 0–1 → haiku, 2–3 → sonnet, ≥4 → opus.
- Escalation rules:
  - One-step escalation on failure; opus stays opus.

**Section sources**
- [route.js:25-30](file://.agent/tools/route.js#L25-L30)
- [route.js:58-88](file://.agent/tools/route.js#L58-L88)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)
- [route.js:35-47](file://.agent/tools/route.js#L35-L47)