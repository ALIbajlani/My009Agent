# Deployment and Distribution

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [companion/package.json](file://companion/package.json)
- [companion/start-companion.bat](file://companion/start-companion.bat)
- [companion/scripts/start.js](file://companion/scripts/start.js)
- [companion/src/main/main.js](file://companion/src/main/main.js)
- [companion/src/main/settings.js](file://companion/src/main/settings.js)
- [companion/src/shared/events.js](file://companion/src/shared/events.js)
- [.agent/tools/install-agent.js](file://.agent/tools/install-agent.js)
- [install-agent.bat](file://install-agent.bat)
- [node-agent009.cmd](file://node-agent009.cmd)
- [.agent/ui/server.js](file://.agent/ui/server.js)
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
This document explains how to package, distribute, and operate MySubAgent in production. It focuses on the Electron companion app packaging process, dependency management, distribution scripts, installation automation, and production considerations such as security hardening, performance optimization, monitoring, logging, and error reporting. Practical examples are provided for creating distributable packages, setting up production environments, and managing updates.

## Project Structure
MySubAgent consists of:
- A local control panel server that serves a dashboard UI and exposes APIs for approvals and checks.
- An Electron-based desktop companion that visualizes agent state and provides tray controls.
- Installation and distribution helpers that copy agent assets into target projects and configure settings.

```mermaid
graph TB
subgraph "Control Panel"
Srv[".agent/ui/server.js"]
end
subgraph "Electron Companion"
Pkg["companion/package.json"]
StartBat["companion/start-companion.bat"]
StartJS["companion/scripts/start.js"]
Main["companion/src/main/main.js"]
Settings["companion/src/main/settings.js"]
Events["companion/src/shared/events.js"]
end
subgraph "Installer"
InstallJS[".agent/tools/install-agent.js"]
InstallBat["install-agent.bat"]
NodeCmd["node-agent009.cmd"]
end
Pkg --> StartBat
StartBat --> StartJS
StartJS --> Main
Main --> Settings
Main --> Events
Srv --> Main
InstallBat --> InstallJS
NodeCmd --> InstallJS
```

**Diagram sources**
- [companion/package.json:1-19](file://companion/package.json#L1-L19)
- [companion/start-companion.bat:1-5](file://companion/start-companion.bat#L1-L5)
- [companion/scripts/start.js:1-23](file://companion/scripts/start.js#L1-L23)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/main/settings.js:1-77](file://companion/src/main/settings.js#L1-L77)
- [companion/src/shared/events.js:32-55](file://companion/src/shared/events.js#L32-L55)
- [.agent/tools/install-agent.js:1-233](file://.agent/tools/install-agent.js#L1-L233)
- [install-agent.bat:1-14](file://install-agent.bat#L1-L14)
- [node-agent009.cmd:1-3](file://node-agent009.cmd#L1-L3)

**Section sources**
- [README.md:1-75](file://README.md#L1-L75)

## Core Components
- Control panel server: hosts the dashboard and enforces session-based approvals.
- Electron companion: owns window/tray lifecycle, loads renderer, manages IPC, and renders agent state.
- Installer: copies agent assets into a project, merges permissions, updates CLAUDE.md, configures .gitignore, and optionally builds a knowledge graph.
- Distribution scripts: Windows batch files and Node entry points to start or install components.

Key responsibilities:
- Security: strict host allowlist, session cookies for approvals, input validation, and sandboxed renderer.
- Packaging: Electron dev dependency and launcher script; settings persistence with validation.
- Automation: installer script integrates agent into target projects safely.

**Section sources**
- [.agent/ui/server.js:872-922](file://.agent/ui/server.js#L872-L922)
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [companion/src/main/settings.js:1-77](file://companion/src/main/settings.js#L1-L77)
- [.agent/tools/install-agent.js:1-233](file://.agent/tools/install-agent.js#L1-L233)

## Architecture Overview
The system comprises three cooperating parts:
- Control panel server (Node.js) serving a browser-based dashboard at http://127.0.0.1:4317.
- Electron companion that connects to the control panel and displays live agent status.
- Installer that bootstraps the agent into any target project.

```mermaid
sequenceDiagram
participant User as "User"
participant Panel as "Control Panel Server<br/>.agent/ui/server.js"
participant Companion as "Electron Companion<br/>src/main/main.js"
participant Renderer as "Renderer Page"
participant Settings as "Settings Module<br/>src/main/settings.js"
User->>Panel : Open http : //127.0.0.1 : 4317
Panel-->>User : Dashboard HTML + API endpoints
User->>Companion : Start via start-companion.bat / scripts/start.js
Companion->>Renderer : Load index.html with preload bridge
Companion->>Settings : loadSettings()
Companion->>Panel : Connect and receive events
Panel-->>Companion : Agent state events
Companion->>Renderer : Send updates via IPC
Renderer-->>Companion : IPC requests (menu, drag, interactive)
Companion->>Settings : saveSettings() on changes
```

**Diagram sources**
- [.agent/ui/server.js:872-922](file://.agent/ui/server.js#L872-L922)
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [companion/src/main/settings.js:60-77](file://companion/src/main/settings.js#L60-L77)
- [companion/scripts/start.js:1-23](file://companion/scripts/start.js#L1-L23)

## Detailed Component Analysis

### Electron App Packaging and Distribution
- The companion is an Electron application declared in its package manifest.
- Development dependencies include Electron; runtime depends on Three.js.
- Launchers:
  - Windows batch file clears ELECTRON_RUN_AS_NODE and starts Electron directly.
  - Node script spawns Electron with environment cleanup and optional detach mode.

Packaging steps:
- Ensure Node.js 20+ and npm are available.
- Install dependencies in the companion directory.
- Build or bundle using your preferred Electron bundler (e.g., electron-builder), referencing the main entry point from the package manifest.
- Distribute the packaged app alongside required assets (characters folder).

Distribution scripts:
- Use the provided batch and Node launchers for development and quick testing.
- For production, integrate your CI/CD pipeline to build and sign the app, then publish artifacts.

```mermaid
flowchart TD
Start(["Start Companion"]) --> ClearEnv["Clear ELECTRON_RUN_AS_NODE"]
ClearEnv --> SpawnElectron["Spawn Electron with args"]
SpawnElectron --> LoadMain["Load src/main/main.js"]
LoadMain --> CreateWindow["Create BrowserWindow with secure webPreferences"]
CreateWindow --> LoadRenderer["Load renderer/index.html"]
LoadRenderer --> Ready["Ready-to-show -> send initial state"]
```

**Diagram sources**
- [companion/start-companion.bat:1-5](file://companion/start-companion.bat#L1-L5)
- [companion/scripts/start.js:1-23](file://companion/scripts/start.js#L1-L23)
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)

**Section sources**
- [companion/package.json:1-19](file://companion/package.json#L1-L19)
- [companion/start-companion.bat:1-5](file://companion/start-companion.bat#L1-L5)
- [companion/scripts/start.js:1-23](file://companion/scripts/start.js#L1-L23)

### Dependency Management
- Runtime dependency: Three.js for rendering.
- Dev dependency: Electron for building and running the desktop app.
- Lockfile is present to ensure reproducible installs.

Recommendations:
- Pin versions in package manifests.
- Keep lockfiles under version control.
- In CI, run npm ci to install exact versions.

**Section sources**
- [companion/package.json:1-19](file://companion/package.json#L1-L19)

### Installation Script Functionality
The installer performs safe, idempotent integration into a target project:
- Copies agent assets while skipping runtime state and tests.
- Preserves project hooks by importing them into the managed registry.
- Merges permission rules without overwriting existing ones.
- Adds a non-invasive section to CLAUDE.md.
- Ensures .gitignore entries for generated/private folders.
- Optionally builds a knowledge graph if graphify is installed.

Automated deployment:
- Use the Windows batch wrapper to prompt for the target path and invoke the installer.
- Integrate the installer into CI/CD to bootstrap new projects or update existing ones.

```mermaid
flowchart TD
A["Run install-agent.bat"] --> B["Invoke .agent/tools/install-agent.js"]
B --> C["Copy .agent/ (skip state/tests/custom)"]
C --> D["Import project hooks into registry"]
D --> E["Merge permissions into .claude/settings.json"]
E --> F["Add agent section to CLAUDE.md"]
F --> G["Ensure .gitignore lines"]
G --> H{"Build graph?"}
H --> |Yes| I["Run graphify update ."]
H --> |No| J["Skip graph"]
I --> K["Done"]
J --> K["Done"]
```

**Diagram sources**
- [.agent/tools/install-agent.js:1-233](file://.agent/tools/install-agent.js#L1-L233)
- [install-agent.bat:1-14](file://install-agent.bat#L1-L14)

**Section sources**
- [.agent/tools/install-agent.js:1-233](file://.agent/tools/install-agent.js#L1-L233)
- [install-agent.bat:1-14](file://install-agent.bat#L1-L14)

### Production Security Hardening
- Host allowlist and session tokens protect approval endpoints.
- Renderer uses context isolation, no nodeIntegration, and sandbox mode.
- Input validation is enforced across IPC and API handlers.
- Settings are validated before saving; broken files fall back to defaults.

Operational guidance:
- Serve the control panel only on localhost.
- Restrict outbound network access where possible.
- Sign the Electron app and use code signing best practices.
- Rotate secrets and keys; store sensitive data outside the repository.

**Section sources**
- [.agent/ui/server.js:872-922](file://.agent/ui/server.js#L872-L922)
- [companion/src/main/main.js:146-153](file://companion/src/main/main.js#L146-L153)
- [companion/src/main/settings.js:41-77](file://companion/src/main/settings.js#L41-L77)

### Performance Optimization
- Companion window is transparent and always-on-top; tune motion and size to reduce CPU/GPU usage.
- Idle sleep reduces activity when not in use.
- Reduce animation amplitude or disable motion for low-power devices.
- Avoid unnecessary IPC traffic by batching updates where applicable.

Configuration options:
- Size, walk speed, motion level, idle sleep, and sound volume are persisted and validated.

**Section sources**
- [companion/src/main/main.js:121-173](file://companion/src/main/main.js#L121-L173)
- [companion/src/main/settings.js:1-77](file://companion/src/main/settings.js#L1-L77)

### Monitoring Setup and Logging Strategies
- Companion logs console messages from the page and prints model errors.
- Event normalization ensures robust handling of malformed payloads.
- Control panel telemetry and monitor records can be used to track tasks and escalations.

Recommended practices:
- Centralize logs in a dedicated directory.
- Rotate logs and limit retention.
- Capture structured logs for tasks, models, and errors.
- Expose minimal diagnostics via the dashboard.

**Section sources**
- [companion/src/main/main.js:163-165](file://companion/src/main/main.js#L163-L165)
- [companion/src/main/main.js:451-455](file://companion/src/main/main.js#L451-L455)
- [companion/src/shared/events.js:32-55](file://companion/src/shared/events.js#L32-L55)

### Error Reporting Mechanisms
- Renderer-to-main IPC validates sender and payload types.
- Model loading errors are reported and logged; fallback behavior is implemented.
- Installer fails fast on invalid JSON or incorrect arguments.

Best practices:
- Report unhandled exceptions with stack traces in development.
- In production, capture error summaries and user context (without secrets).
- Provide actionable messages in the UI.

**Section sources**
- [companion/src/main/main.js:433-455](file://companion/src/main/main.js#L433-L455)
- [.agent/tools/install-agent.js:42-50](file://.agent/tools/install-agent.js#L42-L50)

### Creating Distributable Packages
Steps:
- Prepare the companion directory with dependencies installed.
- Configure your bundler to include assets (e.g., characters folder).
- Set the correct main entry point from the package manifest.
- Sign and notarize the app per platform requirements.
- Publish artifacts and provide checksums.

Environment setup:
- Use Node.js 20+ as required by the project.
- Ensure git is available if you rely on git-related workflows.

**Section sources**
- [companion/package.json:1-19](file://companion/package.json#L1-L19)
- [README.md:17-36](file://README.md#L17-L36)

### Managing Updates
- For the control panel and tools, re-run the installer to sync to the latest version.
- For the Electron app, rebuild and redistribute updated binaries.
- Preserve user settings; they are stored separately and validated on load.

**Section sources**
- [.agent/tools/install-agent.js:1-233](file://.agent/tools/install-agent.js#L1-L233)
- [companion/src/main/settings.js:60-77](file://companion/src/main/settings.js#L60-L77)

## Dependency Analysis
The companion’s runtime and dev dependencies are explicitly declared. The installer orchestrates file operations and external tooling (graphify) but does not introduce additional runtime dependencies for the target project beyond what it copies.

```mermaid
graph LR
Pkg["companion/package.json"] --> Three["three (runtime)"]
Pkg --> Electron["electron (dev)"]
StartJS["scripts/start.js"] --> Main["src/main/main.js"]
Main --> Settings["src/main/settings.js"]
Main --> Events["src/shared/events.js"]
InstallJS[".agent/tools/install-agent.js"] --> Graphify["graphify (optional)"]
```

**Diagram sources**
- [companion/package.json:1-19](file://companion/package.json#L1-L19)
- [companion/scripts/start.js:1-23](file://companion/scripts/start.js#L1-L23)
- [companion/src/main/main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [companion/src/main/settings.js:1-77](file://companion/src/main/settings.js#L1-L77)
- [companion/src/shared/events.js:32-55](file://companion/src/shared/events.js#L32-L55)
- [.agent/tools/install-agent.js:188-196](file://.agent/tools/install-agent.js#L188-L196)

**Section sources**
- [companion/package.json:1-19](file://companion/package.json#L1-L19)
- [.agent/tools/install-agent.js:188-196](file://.agent/tools/install-agent.js#L188-L196)

## Performance Considerations
- Minimize animation complexity and motion levels in constrained environments.
- Use reduced motion or off modes to lower CPU/GPU usage.
- Avoid frequent IPC calls; batch updates where feasible.
- Keep renderer resources small; preload only necessary modules.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Electron shows no window: ensure ELECTRON_RUN_AS_NODE is cleared before launching.
- Invalid settings file: the app falls back to defaults; fix or remove the corrupted file.
- Approval endpoint returns 403: open the link printed by the server to establish a trusted session.
- Installer fails on invalid JSON: repair .claude/settings.json and rerun.

Operational tips:
- Verify Node.js version matches requirements.
- Confirm localhost-only binding for the control panel.
- Check logs for renderer console messages and model errors.

**Section sources**
- [companion/start-companion.bat:1-5](file://companion/start-companion.bat#L1-L5)
- [companion/src/main/settings.js:60-77](file://companion/src/main/settings.js#L60-L77)
- [.agent/ui/server.js:872-922](file://.agent/ui/server.js#L872-L922)
- [.agent/tools/install-agent.js:42-50](file://.agent/tools/install-agent.js#L42-L50)

## Conclusion
MySubAgent’s deployment and distribution strategy centers on a secure Electron companion, a hardened control panel server, and a robust installer that integrates the agent into target projects. By following the packaging steps, enforcing security hardening, optimizing performance, and establishing monitoring and logging, teams can reliably distribute and operate MySubAgent in production environments.

[No sources needed since this section summarizes without analyzing specific files]