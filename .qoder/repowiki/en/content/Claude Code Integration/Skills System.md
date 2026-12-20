# Skills System

<cite>
**Referenced Files in This Document**
- [CLAUDE.md](file://CLAUDE.md)
- [AGENT_GUIDE.md](file://AGENT_GUIDE.md)
- [README.md](file://README.md)
- [.agent/skills/graphify-lookup.md](file://.agent/skills/graphify-lookup.md)
- [.agent/skills/project-builder.md](file://.agent/skills/project-builder.md)
- [.agent/skills/compatibility-checker.md](file://.agent/skills/compatibility-checker.md)
- [.agent/skills/prompt-polish.md](file://.agent/skills/prompt-polish.md)
- [.agent/skills/test-driven-development.md](file://.agent/skills/test-driven-development.md)
- [.agent/skills/ui-design.md](file://.agent/skills/ui-design.md)
- [.agent/skills/ui-prompt-from-idea.md](file://.agent/skills/ui-prompt-from-idea.md)
- [.agent/tools/worker.js](file://.agent/tools/worker.js)
- [.agent/ui/index.html](file://.agent/ui/index.html)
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
This document explains the Skills System for task-specific procedure definitions. It covers how skills are defined, structured, and authored; how they are loaded into the agent workflow; how they are executed by Claude Code; and how to integrate them with tools, hooks, modes, and the control panel. It also documents skill metadata, parameter expectations, output formats, composition patterns, dependency management, versioning considerations, testing and validation, troubleshooting, authoring best practices, and performance optimization.

## Project Structure
Skills live as Markdown files under `.agent/skills/`. They are registered in `CLAUDE.md` so the agent can discover them at session start. The control panel UI provides a way to search, create, edit, and delete skills. The worker uses skills when building projects or applying updates.

```mermaid
graph TB
A["User"] --> B["Claude Code Session"]
B --> C["CLAUDE.md<br/>Skills index"]
C --> D[".agent/skills/*.md"]
B --> E["Tools<br/>graph-deps.js"]
B --> F["Hooks<br/>post-file-edit.js<br/>pre-commit-check.js"]
B --> G["Control Panel UI<br/>.agent/ui/index.html"]
H["Worker<br/>.agent/tools/worker.js"] --> D
H --> I["PLAN.md / UPDATES/<id>.md"]
```

**Diagram sources**
- [CLAUDE.md:19-29](file://CLAUDE.md#L19-L29)
- [.agent/ui/index.html:308-341](file://.agent/ui/index.html#L308-L341)
- [.agent/tools/worker.js:150-165](file://.agent/tools/worker.js#L150-L165)

**Section sources**
- [CLAUDE.md:19-29](file://CLAUDE.md#L19-L29)
- [AGENT_GUIDE.md:95-103](file://AGENT_GUIDE.md#L95-L103)
- [.agent/ui/index.html:308-341](file://.agent/ui/index.html#L308-L341)

## Core Components
- Skill definition files: Markdown procedures that describe when to use a skill, its inputs, step-by-step procedure, rules, and related skills.
- Registration index: `CLAUDE.md` lists skills and their trigger conditions.
- Control panel: UI for managing skills (search, create from idea, edit, delete).
- Worker integration: The worker references the project-builder skill when building or updating projects.
- Tools and hooks: Skills may call tools (for example graph queries) and rely on hooks (for example compatibility checks).

Key responsibilities:
- Authoring: Define clear “When to use”, “Inputs”, “Procedure”, “Rules”, and “Related” sections.
- Loading: Register in `CLAUDE.md`; the agent reads it at session start.
- Execution: Claude Code follows the numbered steps; tools and hooks support execution.
- Composition: Skills reference other skills and modes via `[[name]]`.

**Section sources**
- [CLAUDE.md:19-29](file://CLAUDE.md#L19-L29)
- [AGENT_GUIDE.md:155-167](file://AGENT_GUIDE.md#L155-L167)
- [.agent/tools/worker.js:150-165](file://.agent/tools/worker.js#L150-L165)

## Architecture Overview
The skills system is a lightweight, file-based orchestration layer over Claude Code. Skills are plain Markdown instructions. The agent loads them from `CLAUDE.md`, executes them during tasks, and integrates with tools and hooks. The control panel manages lifecycle operations, while the worker consumes skills during builds.

```mermaid
sequenceDiagram
participant U as "User"
participant CC as "Claude Code"
participant CL as "CLAUDE.md"
participant SK as ".agent/skills/*.md"
participant TP as "Tools"
participant HK as "Hooks"
participant WP as "Worker"
U->>CC : Start session
CC->>CL : Read skills index
CL-->>CC : List of skills and triggers
U->>CC : Task matching a skill
CC->>SK : Load skill procedure
CC->>TP : Execute tool calls (e.g., graph queries)
TP-->>CC : Results
CC->>HK : Trigger hooks (e.g., pre-commit check)
HK-->>CC : Decision/output
CC-->>U : Followed steps and result
Note over WP,SK : Worker references project-builder.md during build/update
```

**Diagram sources**
- [CLAUDE.md:19-29](file://CLAUDE.md#L19-L29)
- [.agent/tools/worker.js:150-165](file://.agent/tools/worker.js#L150-L165)

## Detailed Component Analysis

### Skill Definition Format and Syntax
A skill is a Markdown file with a consistent structure:
- Title line: `# Skill: <name>`
- When to use: Triggers and scenarios
- Inputs: Required files, commands, tools, and environment
- Procedure: Numbered steps with exact commands and decisions
- Rules: Constraints and prohibitions
- Related: Links to other skills and modes using `[[name]]`

Examples of this format are present across all skill files.

```mermaid
flowchart TD
Start(["Skill File"]) --> Title["Title: # Skill: name"]
Title --> When["When to use"]
When --> Inputs["Inputs"]
Inputs --> Procedure["Procedure (numbered steps)"]
Procedure --> Rules["Rules"]
Rules --> Related["Related [[name]]"]
Related --> End(["Ready for registration"])
```

[No sources needed since this diagram shows conceptual workflow, not actual code structure]

**Section sources**
- [AGENT_GUIDE.md:155-167](file://AGENT_GUIDE.md#L155-L167)
- [.agent/skills/graphify-lookup.md:1-62](file://.agent/skills/graphify-lookup.md#L1-L62)
- [.agent/skills/project-builder.md:1-54](file://.agent/skills/project-builder.md#L1-L54)
- [.agent/skills/compatibility-checker.md:1-69](file://.agent/skills/compatibility-checker.md#L1-L69)
- [.agent/skills/prompt-polish.md:1-52](file://.agent/skills/prompt-polish.md#L1-L52)
- [.agent/skills/test-driven-development.md:1-43](file://.agent/skills/test-driven-development.md#L1-L43)
- [.agent/skills/ui-design.md:1-31](file://.agent/skills/ui-design.md#L1-L31)
- [.agent/skills/ui-prompt-from-idea.md:1-39](file://.agent/skills/ui-prompt-from-idea.md#L1-L39)

### Skill Metadata, Parameters, and Output Formats
Metadata and parameters are expressed within the skill’s sections:
- Metadata: Title, “When to use”, “Related”.
- Parameters: “Inputs” section enumerates required files, commands, and tools.
- Outputs: “Procedure” defines what to produce (reports, changed files, logs), and “Rules” constrain outputs.

Examples:
- graphify-lookup: Inputs include `graphify-out/graph.json`; outputs are candidate files and relations.
- project-builder: Inputs include request brief; outputs include PLAN.md and changelog entries.
- compatibility-checker: Inputs include target runtime profile; outputs include checker results and fixes.

**Section sources**
- [.agent/skills/graphify-lookup.md:16-24](file://.agent/skills/graphify-lookup.md#L16-L24)
- [.agent/skills/project-builder.md:7-20](file://.agent/skills/project-builder.md#L7-L20)
- [.agent/skills/compatibility-checker.md:9-19](file://.agent/skills/compatibility-checker.md#L9-L19)

### Skill Loading and Integration
- Registration: Skills are listed in `CLAUDE.md` under the Skills section. The agent reads this index at session start.
- Discovery: The control panel searches and displays skills; new skills are created through requests and processed by the agent.
- Invocation: The agent matches tasks to skills based on “When to use” and user prompts.

```mermaid
graph LR
CL["CLAUDE.md Skills index"] --> AG["Agent"]
AG --> SK["Loaded skill files"]
UI["Control Panel UI"] --> REG["Register/Edit/Delete"]
REG --> CL
```

**Diagram sources**
- [CLAUDE.md:19-29](file://CLAUDE.md#L19-L29)
- [.agent/ui/index.html:308-341](file://.agent/ui/index.html#L308-L341)

**Section sources**
- [CLAUDE.md:19-29](file://CLAUDE.md#L19-L29)
- [AGENT_GUIDE.md:95-103](file://AGENT_GUIDE.md#L95-L103)
- [.agent/ui/index.html:308-341](file://.agent/ui/index.html#L308-L341)

### Skill Execution Workflow
Execution follows the numbered steps in the skill’s “Procedure”. Tools and hooks support execution:
- Tools: For example, graph queries via `graph-deps.js`.
- Hooks: For example, pre-commit compatibility checks.

```mermaid
sequenceDiagram
participant Agent as "Agent"
participant Skill as "Skill Procedure"
participant Tool as "Tool"
participant Hook as "Hook"
Agent->>Skill : Execute steps
Skill->>Tool : Run command (e.g., graph query)
Tool-->>Skill : Return data
Skill->>Hook : Trigger hook (e.g., pre-commit check)
Hook-->>Skill : Decision/output
Skill-->>Agent : Result and report
```

**Diagram sources**
- [.agent/skills/graphify-lookup.md:25-49](file://.agent/skills/graphify-lookup.md#L25-L49)
- [.agent/skills/compatibility-checker.md:52-62](file://.agent/skills/compatibility-checker.md#L52-L62)

**Section sources**
- [.agent/skills/graphify-lookup.md:25-49](file://.agent/skills/graphify-lookup.md#L25-L49)
- [.agent/skills/compatibility-checker.md:52-62](file://.agent/skills/compatibility-checker.md#L52-L62)

### Practical Examples

#### graphify-lookup
Purpose: Find affected files before reading source code.
- Inputs: Graph file and layout details.
- Procedure: Ensure graph is current; resolve names; get file-level dependencies; get symbol-level impact; open only necessary files; report findings.
- Rules: Do not rely on exact line content; treat inferred links as leads.

```mermaid
flowchart TD
S(["Start"]) --> G["Ensure graph is current"]
G --> R["Resolve name to node"]
R --> FD["Get file-level dependencies"]
FD --> SI{"Symbol-level impact needed?"}
SI --> |Yes| SY["Get symbol-level impact"]
SI --> |No| OF["Open only needed files"]
SY --> OF
OF --> RP["Report candidates and relations"]
RP --> E(["End"])
```

**Diagram sources**
- [.agent/skills/graphify-lookup.md:25-49](file://.agent/skills/graphify-lookup.md#L25-L49)

**Section sources**
- [.agent/skills/graphify-lookup.md:1-62](file://.agent/skills/graphify-lookup.md#L1-L62)

#### project-builder
Purpose: Plan and build a project from scratch or apply updates.
- Inputs: Request brief and folder location.
- Procedure: Phase 1 plan (decide stack, users, features; write PLAN.md; submit for approval); Phase 2 build (run-once, milestones with TDD, review, finish).
- Rules: Never build without approval; never commit on base branch; add changelog entries; keep screens RTL/LTR.

```mermaid
flowchart TD
P0(["Request received"]) --> P1["Read brief and decide stack/users/features"]
P1 --> P2["Create folder and install agent"]
P2 --> P3["Write PLAN.md"]
P3 --> P4["Submit plan for approval"]
P4 --> P5{"Approved?"}
P5 --> |No| P4
P5 --> |Yes| P6["Run worker run-once"]
P6 --> P7["Milestones: test-driven development"]
P7 --> P8["Review"]
P8 --> P9{"Verdict OK?"}
P9 --> |No| P7
P9 --> |Yes| P10["Finish commit on agent/<id>"]
P10 --> P11["Report verified and skipped items"]
```

**Diagram sources**
- [.agent/skills/project-builder.md:11-31](file://.agent/skills/project-builder.md#L11-L31)

**Section sources**
- [.agent/skills/project-builder.md:1-54](file://.agent/skills/project-builder.md#L1-L54)

### Skill Composition Patterns
- Cross-references: Use `[[name]]` to link related skills and modes.
- Mode integration: Skills reference modes such as plan-mode and code-mode.
- Tool chaining: Skills call tools in sequence (for example graph queries then file reads).
- Hook gating: Skills rely on hooks for enforcement (for example compatibility checks).

**Section sources**
- [.agent/skills/graphify-lookup.md:57-61](file://.agent/skills/graphify-lookup.md#L57-L61)
- [.agent/skills/project-builder.md:48-53](file://.agent/skills/project-builder.md#L48-L53)
- [.agent/skills/compatibility-checker.md:52-62](file://.agent/skills/compatibility-checker.md#L52-L62)

### Dependency Management and Versioning
- Dependencies: Skills depend on tools and external binaries (for example graphify).
- Versioning: Skills are versioned implicitly by file changes; register changes in `CLAUDE.md` and update related skills/modes together.
- Target profiles: Compatibility-checker depends on project configuration (`package.json`, `tsconfig.json`). Update both the table and hook rules when the target differs.

**Section sources**
- [AGENT_GUIDE.md:208-218](file://AGENT_GUIDE.md#L208-L218)
- [.agent/skills/compatibility-checker.md:9-19](file://.agent/skills/compatibility-checker.md#L9-L19)

### Skill Testing, Validation, and Troubleshooting
- Testing: Use test-driven-development skill to validate behavior; run tests and ensure clean output.
- Validation: Validate settings JSON for hooks; pipe sample payloads to hooks; confirm exit codes.
- Troubleshooting: Common issues include missing graph, invalid settings JSON, and silent hooks.

```mermaid
flowchart TD
T0(["Test Skill"]) --> T1["Write failing test"]
T1 --> T2["Run and confirm failure"]
T2 --> T3["Implement smallest fix"]
T3 --> T4["Run full suite"]
T4 --> T5{"All pass?"}
T5 --> |No| T3
T5 --> |Yes| T6["Refactor if needed"]
T6 --> T7["Report results"]
```

**Diagram sources**
- [.agent/skills/test-driven-development.md:13-21](file://.agent/skills/test-driven-development.md#L13-L21)

**Section sources**
- [AGENT_GUIDE.md:111-132](file://AGENT_GUIDE.md#L111-L132)
- [AGENT_GUIDE.md:220-233](file://AGENT_GUIDE.md#L220-L233)
- [.agent/skills/test-driven-development.md:13-21](file://.agent/skills/test-driven-development.md#L13-L21)

### Authoring Best Practices and Performance Optimization
- Keep skills short and exact; give commands, not descriptions.
- Put fixed parts first in prompts to benefit from caching.
- Avoid editing CLAUDE.md, skills, or prompts mid-task; batch changes between tasks.
- Prefer graph queries over scanning multiple files.
- Use model routing to choose appropriate models for tasks.

**Section sources**
- [AGENT_GUIDE.md:155-167](file://AGENT_GUIDE.md#L155-L167)
- [.agent/skills/prompt-polish.md:33-40](file://.agent/skills/prompt-polish.md#L33-L40)
- [CLAUDE.md:59-62](file://CLAUDE.md#L59-L62)

## Dependency Analysis
Skills depend on:
- CLAUDE.md for discovery and registration.
- Tools for executing commands (for example graph queries).
- Hooks for enforcing constraints (for example compatibility checks).
- Modes for defining read-only vs. code-changing scopes.

```mermaid
graph TB
SK["Skills"] --> CL["CLAUDE.md"]
SK --> TP["Tools"]
SK --> HK["Hooks"]
SK --> MD["Modes"]
WP["Worker"] --> SK
```

**Diagram sources**
- [CLAUDE.md:19-29](file://CLAUDE.md#L19-L29)
- [.agent/tools/worker.js:150-165](file://.agent/tools/worker.js#L150-L165)

**Section sources**
- [CLAUDE.md:19-29](file://CLAUDE.md#L19-L29)
- [.agent/tools/worker.js:150-165](file://.agent/tools/worker.js#L150-L165)

## Performance Considerations
- Prompt cache: Keep fixed context stable; put variable parts last.
- Model routing: Choose cheaper models for small tasks; escalate after failures.
- Graph queries: Prefer small graph queries over reading many files.
- Post-edit hook: On large repos, consider longer timeouts for graph rebuilds.

**Section sources**
- [AGENT_GUIDE.md:327-351](file://AGENT_GUIDE.md#L327-L351)
- [.agent/skills/graphify-lookup.md:50-55](file://.agent/skills/graphify-lookup.md#L50-L55)

## Troubleshooting Guide
Common symptoms and fixes:
- Hook never fires: Settings created after session start; restart or open `/hooks`.
- Invalid JSON in settings: Validate with provided command.
- Graph not found: Build graph with `graphify update .`.
- Commit blocked: Fix reported compatibility errors; do not bypass hooks.
- Obsidian vault missing: Run export manually and check errors.

**Section sources**
- [AGENT_GUIDE.md:220-233](file://AGENT_GUIDE.md#L220-L233)

## Conclusion
The Skills System provides a simple, extensible way to define reusable task procedures as Markdown files. Skills are discovered via `CLAUDE.md`, executed by Claude Code, and integrated with tools and hooks. Clear metadata, precise procedures, and disciplined composition enable reliable workflows. Testing, validation, and troubleshooting guidance help maintain robustness. Following best practices ensures performance and stability.

## Appendices

### Appendix A: Skill Index and Descriptions
- compatibility-checker: Enforce target runtime constraints on every code change.
- graphify-lookup: Query the knowledge graph before reading source.
- project-builder: Plan and build projects or apply updates with approvals and reviews.
- prompt-polish: Finalize prompts for clarity and completeness.
- test-driven-development: Write failing tests first, then minimal passing code.
- ui-design: Design and improve UI components with accessibility and direction.
- ui-prompt-from-idea: Turn vague ideas into specific prompts for design/code generators.

**Section sources**
- [CLAUDE.md:19-29](file://CLAUDE.md#L19-L29)