# Quality Gates and Testing

<cite>
**Referenced Files in This Document**
- [worker.js](file://.agent/tools/worker.js)
- [memory-distiller.js](file://.agent/tools/memory-distiller.js)
- [route.js](file://.agent/tools/route.js)
- [routing.test.js](file://.agent/ui/test/routing.test.js)
- [runner-hardening.test.js](file://tests/runner-hardening.test.js)
- [run-all.js](file://companion/test/run-all.js)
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
This document explains the Quality Gates and Testing system centered on the taskCheck function that validates build outputs through configurable test runners. It covers supported test commands, timeout handling, buffer limits, output capture, automatic repair workflow, model escalation, learning integration, log management, and failure detection. Practical examples demonstrate configuration, runner setup, failure scenarios, and the repair process with escalation logic.

## Project Structure
The quality gate is implemented in the worker tooling and integrates with routing (model selection), memory distillation (learning), and tests that validate behavior end-to-end.

```mermaid
graph TB
subgraph "Worker"
W["worker.js<br/>taskCheck(), runOnce()"]
end
subgraph "Learning"
D["memory-distiller.js<br/>checkFailed()"]
end
subgraph "Routing"
R["route.js<br/>escalate()"]
end
subgraph "Tests"
T1["routing.test.js<br/>quality gate blocks task"]
T2["runner-hardening.test.js<br/>timeout & buffer limits"]
T3["run-all.js<br/>test harness"]
end
W --> D
W --> R
T1 --> W
T2 --> W
T3 --> T1
```

**Diagram sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)
- [routing.test.js:245-259](file://.agent/ui/test/routing.test.js#L245-L259)
- [runner-hardening.test.js:11-21](file://tests/runner-hardening.test.js#L11-L21)
- [run-all.js:1-34](file://companion/test/run-all.js#L1-L34)

**Section sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)
- [routing.test.js:245-259](file://.agent/ui/test/routing.test.js#L245-L259)
- [runner-hardening.test.js:11-21](file://tests/runner-hardening.test.js#L11-L21)
- [run-all.js:1-34](file://companion/test/run-all.js#L1-L34)

## Core Components
- taskCheck: Executes a fixed, operator-selected test runner for npm-test or node-test with strict timeouts and buffer limits, capturing combined stdout/stderr into a check log.
- Automatic repair: On quality gate failure, records a lesson via the learning system, escalates to a stronger model, generates a repair prompt including recent test output, re-runs the model, and re-validates with taskCheck.
- Learning integration: Failed checks are recorded as lessons without invoking the model; repeated failures can lead to proposals for rules.
- Routing and escalation: Escalation moves from cheaper to stronger models; Opus remains at the top.

Key behaviors:
- Supported commands: npm-test, node-test.
- Timeout: 10 minutes per test run.
- Buffer limit: 4 MB per test run.
- Output capture: Combined stdout + stderr + error message written to a per-step check log.

**Section sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)

## Architecture Overview
The quality gate runs after a successful build step when a DAG plan is present and a taskCheck is configured. It executes the selected test runner, writes logs, detects failures, triggers learning, escalates models, attempts repair, and re-validates.

```mermaid
sequenceDiagram
participant Worker as "worker.js"
participant Runner as "Test Runner"
participant Distill as "memory-distiller.js"
participant Route as "route.js"
Worker->>Runner : spawnSync(taskCheck command)<br/>timeout=10m, maxBuffer=4MB
Runner-->>Worker : {status, stdout, stderr}
Worker->>Worker : write check.log
alt check.code != 0
Worker->>Distill : learn('check', checkFailed(request, step, output))
Worker->>Route : escalate(model)
Route-->>Worker : next model
Worker->>Worker : generate repairPrompt (append last 8000 chars of output)
Worker->>Worker : runClaude(repairPrompt)
alt run.code == 0
Worker->>Runner : re-run taskCheck
Runner-->>Worker : new check result
end
else check.code == 0
Worker->>Worker : continue
end
```

**Diagram sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)

## Detailed Component Analysis

### taskCheck Implementation
- Input: folder path and request object containing taskCheck.
- Supported values: npm-test, node-test.
- Execution: Uses child_process.spawnSync with shell disabled, encoding utf8, cwd set to project folder.
- Constraints:
  - Timeout: 10 minutes.
  - Max buffer: 4 MB.
- Output: Returns code and concatenated output string (stdout + stderr + error message).
- Logging: The caller writes the output to a per-step check log under state/runs.

```mermaid
flowchart TD
Start(["taskCheck(folder, request)"]) --> CheckConfig{"request.taskCheck defined?"}
CheckConfig --> |No| Skip["Return {code:0, skipped:true}"]
CheckConfig --> |Yes| ResolveCmd["Resolve command by taskCheck"]
ResolveCmd --> Valid{"Supported command?"}
Valid --> |No| Unsupported["Return {code:2, output:'unsupported ...'}"]
Valid --> |Yes| Spawn["spawnSync(cmd[0], cmd[1], {cwd,folder,<br/>timeout:10m, maxBuffer:4MB})"]
Spawn --> Result["Build {code,status,null->1,<br/>output=stdout+stderr+error.message}"]
Result --> End(["Return result"])
```

**Diagram sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)

**Section sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)

### Automatic Repair Workflow
- Triggered when run.code == 0 but check.code != 0.
- Records a lesson via DISTILL.checkFailed(request, step, check.output).
- If escalation is possible, switches to a stronger model.
- Generates a repair prompt by appending the original prompt plus the last 8000 characters of test output.
- Runs the model again with the repair prompt and writes a repair log.
- Re-runs taskCheck to validate the fix and updates the check log.

```mermaid
flowchart TD
A["Build step succeeded"] --> B["Run taskCheck()"]
B --> C{"check.code == 0?"}
C --> |Yes| D["Continue"]
C --> |No| E["learn('check', checkFailed(...))"]
E --> F{"Can escalate model?"}
F --> |No| G["Fail with check.code"]
F --> |Yes| H["Escalate to stronger model"]
H --> I["Generate repairPrompt = prompt + last 8000 chars of output"]
I --> J["runClaude(repairPrompt) -> repair.log"]
J --> K{"run.code == 0?"}
K --> |Yes| L["Re-run taskCheck() and update check.log"]
K --> |No| M["Fail with check.code"]
L --> N{"check.code == 0?"}
N --> |Yes| O["Success"]
N --> |No| M
```

**Diagram sources**
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)

**Section sources**
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)

### Learning System Integration
- checkFailed extracts the first failing line matching common failure patterns or falls back to the last line.
- Creates a lesson with kind 'check', category 'failed-check', files_pattern derived from affectedFiles, and root_cause limited to one line.
- Lessons are persisted and may later be proposed as rules if repeated.

```mermaid
classDiagram
class MemoryDistiller {
+checkFailed(request, step, output) void
+afterReview(request, reviewText, diff, run) number
+afterFinish(request) void
}
class Worker {
+taskCheck(folder, request) object
+runOnce() void
}
Worker --> MemoryDistiller : "learns from failed checks"
```

**Diagram sources**
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)

**Section sources**
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)

### Test Command Execution and Log Management
- Execution uses spawnSync with explicit arguments; no shell is used to avoid arbitrary command injection.
- Logs:
  - Build logs: per-step logs under state/runs.
  - Check logs: per-step check logs under state/runs with filename pattern including request id and step id.
  - Repair logs: per-step repair logs under state/runs.
- Failure detection:
  - Exit status maps to code; null status treated as failure.
  - Non-zero exit from taskCheck triggers quality gate failure.

**Section sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)

### Model Escalation Logic
- Escalation moves up the model ladder: haiku -> sonnet -> opus.
- Opus cannot escalate further.
- Used both for initial build retries and for repair attempts after quality gate failures.

**Section sources**
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)
- [worker.js:337-368](file://.agent/tools/worker.js#L337-L368)

### Practical Examples

- Configure quality gates:
  - Set taskCheck to npm-test or node-test in the request metadata.
  - Ensure package.json scripts.test exists for npm-test or Node test runner is available for node-test.

- Test runner setup:
  - npm-test: runs npm test within the project folder.
  - node-test: runs Node’s built-in test runner with --test flag.

- Failure scenarios:
  - Tests fail: quality gate returns non-zero; a lesson is recorded; model escalates; repair prompt includes recent test output; re-validation occurs.
  - Timeouts: if a test run exceeds 10 minutes, the process is terminated and treated as a failure.
  - Buffer overflow: if output exceeds 4 MB, the process is terminated and treated as a failure.

- Repair process with escalation:
  - After a failed check, the worker escalates to a stronger model, appends the last 8000 characters of test output to the prompt, runs the model again, and re-runs the quality gate.

Validation references:
- Quality gate blocking behavior is verified by an integration test that sets taskCheck to npm-test and asserts the request fails when tests fail.
- Hardening tests verify timeout and output limit behavior for the async runner used elsewhere in the system.

**Section sources**
- [routing.test.js:245-259](file://.agent/ui/test/routing.test.js#L245-L259)
- [runner-hardening.test.js:11-21](file://tests/runner-hardening.test.js#L11-L21)
- [run-all.js:1-34](file://companion/test/run-all.js#L1-L34)

## Dependency Analysis
Quality gate dependencies and relationships:

```mermaid
graph LR
WC["worker.js<br/>taskCheck(), runOnce()"] --> MD["memory-distiller.js<br/>checkFailed()"]
WC --> RT["route.js<br/>escalate()"]
WC --> FS["Filesystem<br/>state/runs/*.log"]
WC --> CP["child_process<br/>spawnSync()"]
TRT["routing.test.js"] --> WC
RHT["runner-hardening.test.js"] --> WC
```

**Diagram sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)
- [routing.test.js:245-259](file://.agent/ui/test/routing.test.js#L245-L259)
- [runner-hardening.test.js:11-21](file://tests/runner-hardening.test.js#L11-L21)

**Section sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [memory-distiller.js:108-115](file://.agent/tools/memory-distiller.js#L108-L115)
- [route.js:90-97](file://.agent/tools/route.js#L90-L97)
- [routing.test.js:245-259](file://.agent/ui/test/routing.test.js#L245-L259)
- [runner-hardening.test.js:11-21](file://tests/runner-hardening.test.js#L11-L21)

## Performance Considerations
- Use npm-test or node-test to leverage existing test infrastructure without introducing custom shells.
- Keep test suites fast and deterministic to stay within the 10-minute timeout.
- Avoid excessive logging in tests to remain under the 4 MB buffer limit.
- Prefer targeted test commands and flags (e.g., runInBand for npm) to reduce flakiness and resource contention.
- When using DAG plans, ensure each step’s tests are scoped to affected files where possible to minimize runtime.

## Troubleshooting Guide
Common issues and resolutions:
- Unsupported taskCheck value:
  - Symptom: check returns code 2 with unsupported message.
  - Resolution: Set taskCheck to npm-test or node-test.

- Tests exceed timeout:
  - Symptom: process terminated due to timeout.
  - Resolution: Optimize slow tests, split large suites, or adjust test configuration to run faster.

- Output exceeds buffer:
  - Symptom: process terminated due to buffer limit.
  - Resolution: Reduce test verbosity, filter logs, or use reporters that write to files instead of stdout.

- Quality gate fails repeatedly:
  - Symptom: repeated failures trigger learning and repair attempts.
  - Resolution: Inspect check logs and repair logs; address root causes reported in lessons; consider adding or updating rules based on recurring lessons.

- Escalation does not help:
  - Symptom: repair attempt still fails.
  - Resolution: Review repair prompt and test output; ensure affected files are correct; consider splitting tasks or fixing underlying defects.

Log locations:
- Build logs: state/runs/<requestId>.log or state/runs/<requestId>-<stepId>.log
- Check logs: state/runs/<requestId>-<stepId>-check.log
- Retry logs: state/runs/<requestId>-<stepId>-retry.log
- Repair logs: state/runs/<requestId>-<stepId>-repair.log

**Section sources**
- [worker.js:237-247](file://.agent/tools/worker.js#L237-L247)
- [worker.js:347-368](file://.agent/tools/worker.js#L347-L368)

## Conclusion
The quality gate system provides robust validation of build outputs through configurable test runners with strict timeouts and buffer limits. It integrates learning to capture failures, escalates models for repair, and re-validates automatically. By following the configuration guidance and troubleshooting steps, teams can maintain high-quality builds and continuously improve their processes through lessons and proposals.