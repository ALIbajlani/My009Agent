# Model Routing System

<cite>
**Referenced Files in This Document**
- [route.js](file://.agent/tools/route.js)
- [worker.js](file://.agent/tools/worker.js)
- [task-decomposer.js](file://.agent/tools/task-decomposer.js)
- [memory.js](file://.agent/tools/memory.js)
- [routing.test.js](file://.agent/ui/test/routing.test.js)
- [agent.json](file://.agent/state/agent.json)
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
This document explains the model routing system that automatically selects an appropriate AI model for each task based on complexity, operation type, and historical learning. It covers how planning and review operations are routed to the strongest model, how build tasks are scored and assigned to Haiku, Sonnet, or Opus, and how failed attempts escalate one step up the model ladder. It also documents configuration via models.json, cost optimization strategies, and integration with the worker system for automatic selection during builds and reviews.

## Project Structure
The routing logic is implemented as a small, focused module used by the worker and task decomposition pipeline:
- The router computes a difficulty score and maps it to a model tier.
- The worker invokes the router for each build step and review.
- Task decomposition summarizes approved plans with per-task model choices.
- Memory contributes repeated-failure signals to increase difficulty when needed.

```mermaid
graph TB
A["Worker<br/>executes steps"] --> B["Router<br/>.agent/tools/route.js"]
C["Task Decomposer<br/>.agent/tools/task-decomposer.js"] --> B
D["Memory<br/>.agent/tools/memory.js"] --> B
E["Models Config<br/>.agent/state/models.json"] --> B
B --> F["Model Tier<br/>Haiku / Sonnet / Opus"]
A --> G["Claude Calls<br/>with selected model"]
```

**Diagram sources**
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [worker.js:315-384](file://.agent/tools/worker.js#L315-L384)
- [task-decomposer.js:29-36](file://.agent/tools/task-decomposer.js#L29-L36)
- [memory.js:176-179](file://.agent/tools/memory.js#L176-L179)

**Section sources**
- [route.js:1-112](file://.agent/tools/route.js#L1-L112)
- [worker.js:315-384](file://.agent/tools/worker.js#L315-L384)
- [task-decomposer.js:29-36](file://.agent/tools/task-decomposer.js#L29-L36)
- [memory.js:176-179](file://.agent/tools/memory.js#L176-L179)

## Core Components
- Router: Computes a difficulty score from task text, affected files, and memory signals; returns a model identifier and tier.
- Escalation: Moves a model one step up the ladder after failure.
- Worker Integration: Uses the router for every build step and forces Opus for review.
- Task Decomposition: Summarizes approved plans with per-task model assignments.
- Configuration: Reads default model identifiers and allows overrides through models.json.

Key behaviors:
- Planning and review always use the strongest model (Opus).
- Build tasks are scored and mapped to Haiku, Sonnet, or Opus.
- Failed builds retry once with the next stronger model.
- Repeated failures on specific files can increase difficulty.

**Section sources**
- [route.js:18-47](file://.agent/tools/route.js#L18-L47)
- [route.js:58-97](file://.agent/tools/route.js#L58-L97)
- [worker.js:315-384](file://.agent/tools/worker.js#L315-L384)
- [task-decomposer.js:29-36](file://.agent/tools/task-decomposer.js#L29-L36)

## Architecture Overview
The routing system sits between the worker and the model provider. It receives a task description and context, scores complexity, and returns a model choice. The worker then executes the task with that model and escalates if needed.

```mermaid
sequenceDiagram
participant W as "Worker"
participant R as "Router"
participant M as "Models Config"
participant Y as "Memory"
participant C as "Claude Provider"
W->>R : route({ kind, text, affectedFiles })
R->>M : models()
M-->>R : { haiku, sonnet, opus }
R->>Y : repeatedLessonFor(affectedFiles)
Y-->>R : boolean
R-->>W : { model, tier, reason }
W->>C : runClaude(prompt, model)
alt failure
W->>R : escalate(model)
R-->>W : next model
W->>C : runClaude(prompt, escalated model)
end
```

**Diagram sources**
- [route.js:35-47](file://.agent/tools/route.js#L35-L47)
- [route.js:58-97](file://.agent/tools/route.js#L58-L97)
- [worker.js:321-346](file://.agent/tools/worker.js#L321-L346)
- [memory.js:176-179](file://.agent/tools/memory.js#L176-L179)

## Detailed Component Analysis

### Router: Scoring and Tier Selection
The router determines the model tier using:
- Operation kind: plan and review force Opus.
- Topic keywords: critical topics add higher points; complex topics and large scope add moderate points.
- Affected file count: more files increase points.
- Text length: longer descriptions increase points.
- Previous failures: failedAttempts increases points.
- Simple actions: trivial edits cap the score at Haiku unless overridden by critical/complex/large-scope signals.
- Memory signal: repeated lessons for affected files add points.

Score-to-tier mapping:
- 0–1 points: Haiku
- 2–3 points: Sonnet
- 4+ points: Opus

Escalation moves one step up the ladder; Opus stays Opus.

```mermaid
flowchart TD
Start(["Start route(task)"]) --> Kind{"kind == 'plan' or 'review'?"}
Kind --> |Yes| ForceOpus["Return Opus"]
Kind --> |No| Score["Compute score(task)"]
Score --> MapTier["Map score to tier:<br/><=1 -> Haiku<br/><=3 -> Sonnet<br/>>=4 -> Opus"]
MapTier --> Return["Return {model, tier, reason}"]
ForceOpus --> Return
```

**Diagram sources**
- [route.js:79-97](file://.agent/tools/route.js#L79-L97)

**Section sources**
- [route.js:18-47](file://.agent/tools/route.js#L18-L47)
- [route.js:58-97](file://.agent/tools/route.js#L58-L97)

### Worker Integration: Builds and Reviews
- For each build step, the worker calls the router with kind 'build' and the step’s text and affected files.
- If the build fails, the worker escalates once to the next model and retries.
- For review, the worker routes with kind 'review', which forces Opus.

```mermaid
sequenceDiagram
participant W as "Worker"
participant R as "Router"
participant C as "Claude Provider"
W->>R : route({ kind : 'build', text, affectedFiles })
R-->>W : { model, tier }
W->>C : runClaude(prompt, model)
alt exit code != 0
W->>R : escalate(model)
R-->>W : next model
W->>C : runClaude(prompt, escalated model)
end
Note over W,C : Review uses kind 'review' -> Opus
```

**Diagram sources**
- [worker.js:321-346](file://.agent/tools/worker.js#L321-L346)
- [worker.js:486-490](file://.agent/tools/worker.js#L486-L490)

**Section sources**
- [worker.js:315-384](file://.agent/tools/worker.js#L315-L384)
- [worker.js:486-490](file://.agent/tools/worker.js#L486-L490)

### Task Decomposition: Per-Task Model Assignment
Approved task plans are validated and summarized. Each task receives a model assignment via the router, enabling different tiers across tasks within a single request.

```mermaid
flowchart TD
Plan["Approved Tasks JSON"] --> Validate["Validate DAG and fields"]
Validate --> Summarize["Summarize tasks"]
Summarize --> RouteEach["ROUTE.route({ kind:'build', text, affectedFiles })"]
RouteEach --> Assign["Attach tier and model to each task"]
Assign --> Output["Output summarized plan"]
```

**Diagram sources**
- [task-decomposer.js:8-36](file://.agent/tools/task-decomposer.js#L8-L36)

**Section sources**
- [task-decomposer.js:29-36](file://.agent/tools/task-decomposer.js#L29-L36)

### Configuration: models.json Overrides
Default model identifiers are defined in the router. An optional state file can override any identifier:
- Default keys: haiku, sonnet, opus, fable.
- Override file path: .agent/state/models.json.
- If the file is missing or malformed, defaults remain in place.

Cost optimization strategy:
- Use Haiku for simple changes to minimize cost.
- Escalate only when necessary to balance performance and expense.
- Reserve Opus for planning, review, and high-complexity tasks.

**Section sources**
- [route.js:18-47](file://.agent/tools/route.js#L18-L47)

### Learning Memory: Repeated Failures Increase Difficulty
When the same files have caused repeated failures, the router adds a point to reflect increased difficulty. This helps avoid repeatedly failing on the cheapest model for problematic areas.

**Section sources**
- [memory.js:176-179](file://.agent/tools/memory.js#L176-L179)
- [route.js:72-76](file://.agent/tools/route.js#L72-L76)

## Dependency Analysis
The router depends on:
- Models configuration (defaults and optional overrides).
- Memory for repeated-failure signals.
- Worker and task decomposer for invocation contexts.

```mermaid
graph LR
ROUTE["route.js"] --> CFG[".agent/state/models.json"]
ROUTE --> MEM["memory.js"]
WORKER["worker.js"] --> ROUTE
DECOMP["task-decomposer.js"] --> ROUTE
```

**Diagram sources**
- [route.js:35-47](file://.agent/tools/route.js#L35-L47)
- [route.js:72-76](file://.agent/tools/route.js#L72-L76)
- [worker.js:321-346](file://.agent/tools/worker.js#L321-L346)
- [task-decomposer.js:29-36](file://.agent/tools/task-decomposer.js#L29-L36)

**Section sources**
- [route.js:35-47](file://.agent/tools/route.js#L35-L47)
- [worker.js:321-346](file://.agent/tools/worker.js#L321-L346)
- [task-decomposer.js:29-36](file://.agent/tools/task-decomposer.js#L29-L36)

## Performance Considerations
- Prefer Haiku for low-complexity tasks to reduce cost and latency.
- Use Sonnet for medium complexity where additional reasoning is beneficial.
- Reserve Opus for planning, review, and high-stakes or highly complex work.
- Escalation is limited to one step to avoid excessive retries and costs.
- Memory-based difficulty adjustments help avoid repeated failures without broad escalation.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Unexpected model selection:
  - Check task text for critical or complex topic keywords that raise the score.
  - Verify affectedFiles count and whether memory reports repeated lessons.
  - Confirm models.json does not override identifiers unexpectedly.
- Frequent escalations:
  - Inspect logs for recurring failures on specific files; consider targeted fixes or rules.
  - Ensure affectedFiles accurately reflects changed files to avoid inflated complexity.
- Review always uses Opus:
  - This is intentional; planning and review require the strongest model.

**Section sources**
- [route.js:58-97](file://.agent/tools/route.js#L58-L97)
- [worker.js:321-346](file://.agent/tools/worker.js#L321-L346)
- [routing.test.js:145-162](file://.agent/ui/test/routing.test.js#L145-L162)

## Conclusion
The model routing system balances cost and capability by scoring task complexity and selecting the cheapest capable model. Planning and review consistently use Opus, while builds are dynamically assigned to Haiku, Sonnet, or Opus. Escalation provides resilience without unbounded cost growth, and memory-driven difficulty adjustments improve long-term reliability. Configuration via models.json enables flexible model identity management.

[No sources needed since this section summarizes without analyzing specific files]