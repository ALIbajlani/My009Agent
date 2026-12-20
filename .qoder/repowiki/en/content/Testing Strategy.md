# Testing Strategy

<cite>
**Referenced Files in This Document**
- [package.json](file://companion/package.json)
- [run-all.js](file://companion/test/run-all.js)
- [agent-events.test.js](file://companion/test/agent-events.test.js)
- [state-controller.test.js](file://companion/test/state-controller.test.js)
- [hook.test.js](file://companion/test/hook.test.js)
- [movement.test.js](file://companion/test/movement.test.js)
- [pose.test.js](file://companion/test/pose.test.js)
- [settings.test.js](file://companion/test/settings.test.js)
- [sounds.test.js](file://companion/test/sounds.test.js)
- [droid-rig.test.js](file://companion/test/droid-rig.test.js)
- [trooper-rig.test.js](file://companion/test/trooper-rig.test.js)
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
This document describes the testing strategy for MySubAgent’s companion application and related agent-side hooks. It explains how unit tests validate companion components, state controllers, and memory systems; how integration tests exercise end-to-end workflows; and how test organization, mocking, utilities, and CI-friendly execution are structured. Practical guidance is provided for writing tests for hooks, skills, and UI components, along with performance considerations and debugging techniques for failing tests.

## Project Structure
The companion app uses a minimal, framework-free Node.js test runner that discovers and executes all files matching *.test.js under companion/test. Each test file exports an array of [name, fn] pairs where fn may return a promise. The runner orchestrates execution, prints results, and sets the process exit code based on failures.

```mermaid
flowchart TD
A["Node process"] --> B["companion/test/run-all.js"]
B --> C["Load *.test.js files"]
C --> D["Execute exported [name, fn] cases"]
D --> E{"fn() passes?"}
E --> |Yes| F["Print PASS"]
E --> |No| G["Print FAIL and increment counter"]
F --> H["Final summary and exitCode"]
G --> H
```

**Diagram sources**
- [run-all.js:1-35](file://companion/test/run-all.js#L1-L35)

Key points:
- Test discovery is automatic by filename pattern.
- Tests can be asynchronous (promises).
- A filter argument allows running a subset of tests by filename substring.
- Exit code reflects overall pass/fail status for CI compatibility.

**Section sources**
- [package.json:1-19](file://companion/package.json#L1-L19)
- [run-all.js:1-35](file://companion/test/run-all.js#L1-L35)

## Core Components
The companion’s test suite covers several core areas:
- Agent event ingestion and normalization
- State controller transitions and lifecycle rules
- Hook behavior for writing events to disk
- Movement logic and screen bounds handling
- Pose generation, blending, and lighting
- Sound synthesis and playback control
- Model rigging behaviors for droid and trooper characters
- Settings validation and persistence

These tests collectively ensure deterministic state transitions, robust error handling, and correct rendering-related behaviors without requiring a live UI or GPU.

**Section sources**
- [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98)
- [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125)
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)
- [movement.test.js:1-43](file://companion/test/movement.test.js#L1-L43)
- [pose.test.js:1-102](file://companion/test/pose.test.js#L1-L102)
- [sounds.test.js:1-87](file://companion/test/sounds.test.js#L1-L87)
- [droid-rig.test.js:1-143](file://companion/test/droid-rig.test.js#L1-L143)
- [trooper-rig.test.js:1-128](file://companion/test/trooper-rig.test.js#L1-L128)
- [settings.test.js:1-51](file://companion/test/settings.test.js#L1-L51)

## Architecture Overview
The companion’s runtime integrates three primary layers tested here:
- Event ingestion from agent hooks into a JSONL log
- State controller that converts events into a single visible animation state
- Renderer-facing concerns (poses, sounds, rigs) driven by the current state

```mermaid
graph TB
subgraph "Agent Side"
H["Hook writes events<br/>to .agent/state/events.jsonl"]
end
subgraph "Companion Main Process"
R["EventFileReader reads new lines"]
SC["CompanionStateController handles events"]
end
subgraph "Renderer Concerns"
P["Pose generator and light mapping"]
S["Sound synthesis and player"]
DR["Droid rig"]
TR["Trooper rig"]
end
H --> R
R --> SC
SC --> P
SC --> S
SC --> DR
SC --> TR
```

**Diagram sources**
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)
- [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98)
- [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125)
- [pose.test.js:1-102](file://companion/test/pose.test.js#L1-L102)
- [sounds.test.js:1-87](file://companion/test/sounds.test.js#L1-L87)
- [droid-rig.test.js:1-143](file://companion/test/droid-rig.test.js#L1-L143)
- [trooper-rig.test.js:1-128](file://companion/test/trooper-rig.test.js#L1-L128)

## Detailed Component Analysis

### Unit Testing Approach for Companion Components
- Movement: Validates taskbar detection, resting position, walking constraints, and area updates. Uses deterministic random inputs and boundary checks.
- Settings: Verifies defaults, clamping, type fallbacks, model path safety, sound defaults, and persisted settings recovery from broken files.
- Sounds: Ensures each state has a unique, audible tone within duration and frequency ranges; validates oscillator creation and silence conditions when disabled or volume is zero; verifies WAV export format.
- Pose: Confirms finite pose values across time, unknown-state fallbacks, reduced motion scaling, pose blending endpoints, and state-to-light mappings. Also validates clip mapping priorities and fallbacks to procedural animation.

Practical examples:
- Movement assertions cover edge detection and staying inside work area. See [movement.test.js:1-43](file://companion/test/movement.test.js#L1-L43).
- Settings validations include path traversal prevention and default character selection. See [settings.test.js:1-51](file://companion/test/settings.test.js#L1-L51).
- Sound playback mocks AudioContext and asserts oscillator counts and silence behavior. See [sounds.test.js:1-87](file://companion/test/sounds.test.js#L1-L87).
- Pose tests assert finite numbers, blending endpoints, and color/intensity expectations. See [pose.test.js:1-102](file://companion/test/pose.test.js#L1-L102).

**Section sources**
- [movement.test.js:1-43](file://companion/test/movement.test.js#L1-L43)
- [settings.test.js:1-51](file://companion/test/settings.test.js#L1-L51)
- [sounds.test.js:1-87](file://companion/test/sounds.test.js#L1-L87)
- [pose.test.js:1-102](file://companion/test/pose.test.js#L1-L102)

### State Controllers and Memory Systems
- State Controller: Tests enforce strict lifecycle rules—no false success, no flicker between tasks, duplicate completion ignored, needs-input priority, older events ignored, connection loss never shows success, sleep after idle, malformed events rejected, and listeners notified only on visible changes. Time is mocked via a now function and advance helper to simulate durations deterministically.
- Event Reader and Normalization: Tests verify starting at end-of-file, skipping invalid lines, waiting for partial lines, handling truncated files, missing files not causing errors, idempotent normalization, and integration with the state controller. Request diffing maps status changes to lifecycle events like started, working, completed, failed, cancelled, and needs_input.

```mermaid
sequenceDiagram
participant Hook as "Agent Hook"
participant FS as "events.jsonl"
participant Reader as "EventFileReader"
participant Ctrl as "CompanionStateController"
participant View as "View / Animations"
Hook->>FS : Append normalized event
Reader->>FS : Read new lines
Reader-->>Ctrl : Events batch
Ctrl->>Ctrl : Validate, dedupe, timestamp check
Ctrl->>View : Update anim/task if changed
Note over Ctrl,View : Only notify listeners on visible change
```

**Diagram sources**
- [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98)
- [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125)

Practical examples:
- Controller lifecycle includes thinking, working, typing, success brief celebration, error state, needs-input precedence, multi-task tracking, session reuse, connection loss, sleeping, and malformed input rejection. See [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125).
- Event reader handles partial/truncated/missing files and normalizes events before handing them to the controller. See [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98).

**Section sources**
- [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125)
- [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98)

### Integration Testing Strategies
- Hook End-to-End: Spawns the hook script with a temporary project root, feeds payloads, and inspects the resulting events.jsonl. Validates that prompts do not leak secret text, permission notifications map to needs_input, bad input does not break the agent, and the log rotates to keep size small.
- System Integration: Combines EventFileReader and CompanionStateController to assert that events read from the log produce the expected animation states and lifecycle events.

```mermaid
flowchart TD
A["Test spawns hook process"] --> B["Write payload to stdin"]
B --> C["Hook writes normalized events to events.jsonl"]
C --> D["Test reads events.jsonl"]
D --> E{"Assertions"}
E --> |Pass| F["Continue next case"]
E --> |Fail| G["Report failure"]
```

**Diagram sources**
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)

Practical examples:
- Hook tests confirm task.started, agent.status, and task.ended sequences, privacy of prompt text, and rotation behavior. See [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62).
- Event integration tests assert controller view animations for a sequence of events including working, idle, and needs_input. See [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98).

**Section sources**
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)
- [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98)

### Mocking Strategies
- AudioContext mock: A fake window.AudioContext creates oscillators and gains to assert one oscillator per note, idempotent play calls, and silent behavior when sound is off or volume is zero. See [sounds.test.js:1-87](file://companion/test/sounds.test.js#L1-L87).
- Three.js objects: Tests construct minimal Object3D/Bone hierarchies to simulate models and validate rig transformations without loading real assets. See [droid-rig.test.js:1-143](file://companion/test/droid-rig.test.js#L1-L143), [trooper-rig.test.js:1-128](file://companion/test/trooper-rig.test.js#L1-L128).
- Time mocking: The state controller tests provide a now function and advance helper to simulate elapsed time deterministically. See [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125).
- Filesystem isolation: Hook and settings tests use mkdtemp to isolate temporary directories and files, ensuring tests do not interfere with each other. See [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62), [settings.test.js:1-51](file://companion/test/settings.test.js#L1-L51).

**Section sources**
- [sounds.test.js:1-87](file://companion/test/sounds.test.js#L1-L87)
- [droid-rig.test.js:1-143](file://companion/test/droid-rig.test.js#L1-L143)
- [trooper-rig.test.js:1-128](file://companion/test/trooper-rig.test.js#L1-L128)
- [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125)
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)
- [settings.test.js:1-51](file://companion/test/settings.test.js#L1-L51)

### Test Utilities and Shared Fixtures
- Temporary directories: mkdtempSync ensures isolated environments for hook logs and settings files.
- Helper functions: line(obj) serializes JSONL entries; tmpFile() returns a temp path; run(root, eventName, payload, raw) spawns the hook process; events(root) parses the resulting log.
- Fake audio context: Provides createOscillator and createGain stubs to avoid real WebAudio dependencies.
- Minimal Three.js scenes: Construct named nodes and meshes to represent model parts required by rig tests.

These utilities are defined locally within their respective test files to keep tests self-contained and portable.

**Section sources**
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)
- [sounds.test.js:1-87](file://companion/test/sounds.test.js#L1-L87)
- [droid-rig.test.js:1-143](file://companion/test/droid-rig.test.js#L1-L143)
- [trooper-rig.test.js:1-128](file://companion/test/trooper-rig.test.js#L1-L128)

### Writing Tests for Hooks, Skills, and UI Components
- Hooks: Use spawnSync to invoke the hook script with controlled payloads and inspect the generated events.jsonl. Assert event types, timestamps, task IDs, and privacy constraints. See [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62).
- Skills: For skill modules, follow the same pattern as movement and settings tests—assert pure functions’ outputs, validate inputs, and ensure error paths fall back safely.
- UI Components: For renderer-facing components, construct minimal Three.js structures and assert transformations, colors, and intensities. Avoid loading heavy assets; rely on procedural fallbacks and known node names. See [pose.test.js:1-102](file://companion/test/pose.test.js#L1-L102), [droid-rig.test.js:1-143](file://companion/test/droid-rig.test.js#L1-L143), [trooper-rig.test.js:1-128](file://companion/test/trooper-rig.test.js#L1-L128).

**Section sources**
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)
- [pose.test.js:1-102](file://companion/test/pose.test.js#L1-L102)
- [droid-rig.test.js:1-143](file://companion/test/droid-rig.test.js#L1-L143)
- [trooper-rig.test.js:1-128](file://companion/test/trooper-rig.test.js#L1-L128)

## Dependency Analysis
The test suite depends on:
- Node.js standard library (fs, os, path, child_process, assert)
- Three.js for renderer-related tests
- Companion source modules under src/main and src/renderer

```mermaid
graph LR
T["Tests"] --> M1["src/main/state-controller"]
T --> M2["src/main/agent-events"]
T --> M3["src/main/movement"]
T --> M4["src/main/settings"]
T --> R1["src/renderer/pose"]
T --> R2["src/renderer/sounds"]
T --> R3["src/renderer/droid-rig"]
T --> R4["src/renderer/trooper-rig"]
T --> THREE["three (Three.js)"]
```

**Diagram sources**
- [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125)
- [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98)
- [movement.test.js:1-43](file://companion/test/movement.test.js#L1-L43)
- [settings.test.js:1-51](file://companion/test/settings.test.js#L1-L51)
- [pose.test.js:1-102](file://companion/test/pose.test.js#L1-L102)
- [sounds.test.js:1-87](file://companion/test/sounds.test.js#L1-L87)
- [droid-rig.test.js:1-143](file://companion/test/droid-rig.test.js#L1-L143)
- [trooper-rig.test.js:1-128](file://companion/test/trooper-rig.test.js#L1-L128)

**Section sources**
- [package.json:1-19](file://companion/package.json#L1-L19)

## Performance Considerations
- Deterministic timing: Use a mocked now function and advance helper to simulate time passage without real delays. This keeps tests fast and stable. See [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125).
- Lightweight fixtures: Construct minimal Three.js graphs instead of loading full models to reduce startup overhead. See [droid-rig.test.js:1-143](file://companion/test/droid-rig.test.js#L1-L143), [trooper-rig.test.js:1-128](file://companion/test/trooper-rig.test.js#L1-L128).
- File I/O limits: Ensure event logs rotate and remain small; tests assert size constraints to prevent runaway growth. See [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62).
- Audio synthesis: Generate tones programmatically and assert durations and frequencies rather than playing real audio. See [sounds.test.js:1-87](file://companion/test/sounds.test.js#L1-L87).

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and remedies:
- Test loader failures: If a test file cannot be required, the runner reports it as a failure with the first line of the error message. Check syntax and module paths. See [run-all.js:1-35](file://companion/test/run-all.js#L1-L35).
- Hook process errors: Bad input should not break the agent; ensure the hook exits 0 even on malformed payloads. See [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62).
- Malformed events: The state controller rejects invalid events; verify event shapes and timestamps. See [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125).
- Missing or truncated files: Event reader must handle missing files gracefully and re-read truncated logs. See [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98).
- Settings corruption: loadSettings should return defaults on broken files; ensure validation catches type and range errors. See [settings.test.js:1-51](file://companion/test/settings.test.js#L1-L51).

**Section sources**
- [run-all.js:1-35](file://companion/test/run-all.js#L1-L35)
- [hook.test.js:1-62](file://companion/test/hook.test.js#L1-L62)
- [state-controller.test.js:1-125](file://companion/test/state-controller.test.js#L1-L125)
- [agent-events.test.js:1-98](file://companion/test/agent-events.test.js#L1-L98)
- [settings.test.js:1-51](file://companion/test/settings.test.js#L1-L51)

## Conclusion
MySubAgent’s companion testing strategy emphasizes deterministic, lightweight, and isolated tests that validate critical behaviors across event ingestion, state management, and renderer-facing components. The custom runner enables simple discovery and execution, while targeted mocking and fixtures keep tests fast and reliable. By following these patterns—time mocking, filesystem isolation, minimal Three.js fixtures, and strict assertions—you can extend coverage to new hooks, skills, and UI components confidently.

[No sources needed since this section summarizes without analyzing specific files]