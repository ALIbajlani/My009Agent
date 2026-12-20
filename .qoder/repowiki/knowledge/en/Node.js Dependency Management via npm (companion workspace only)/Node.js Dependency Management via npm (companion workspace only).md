---
kind: dependency_management
name: Node.js Dependency Management via npm (companion workspace only)
category: dependency_management
scope:
    - '**'
source_files:
    - companion/package.json
    - companion/package-lock.json
    - companion/src/renderer/package.json
---

## What system/approach is used

The repository uses **npm** as the package manager for its only Node.js workspace, `companion/`. There are no other language-specific dependency manifests in the repo root (no `go.mod`, `Cargo.toml`, `Gemfile`, `requirements.txt`, `pyproject.toml`, etc.), so dependency management is confined to this single npm project.

## Key files and packages

- `companion/package.json` — declares the workspace manifest: name `agent-009-companion`, version `0.1.0`, `private: true`, runtime dependency `three@0.186.1`, and dev dependency `electron@45.0.0`. Scripts expose `start`, `test`, and `demo`.
- `companion/package-lock.json` — lockfile v3 with exact resolved versions and SHA integrity hashes for every transitive dependency under `node_modules/` (e.g., `electron@45.0.0`, `three@0.186.1`, `semver@7.8.5`).
- `companion/src/renderer/package.json` — a minimal manifest declaring only `"type": "module"`; it has no dependencies of its own and is consumed by Electron's renderer process.
- `companion/node_modules/` — the installed dependency tree (generated from the lockfile).

## Architecture and conventions

- **Single npm workspace**: All third-party code is declared in one `package.json` at `companion/package.json`. The top-level directory has no manifest, so there is no monorepo-style dependency sharing across multiple packages.
- **Lockfile committed**: `companion/package-lock.json` is checked into the repository, pinning the full transitive graph (including `integrity` digests) so installs are deterministic without network access beyond the registry.
- **Exact pinned versions**: Both direct dependencies use exact semver strings (`three: "0.186.1"`, `electron: "45.0.0"`) rather than ranges, which keeps builds reproducible.
- **Runtime vs. build separation**: `three` is a production dependency; `electron` is a `devDependency` because it is only needed to run/build the desktop companion, not at runtime of the agent itself.
- **Renderer isolation**: The renderer sub-package (`companion/src/renderer/package.json`) contains no dependencies — it relies on the parent workspace's `node_modules` resolution.
- **No vendoring or private registry**: There is no `vendor/` directory, no `.npmrc` with a custom registry, no `GOPRIVATE`, and no proxy configuration visible in the repository. Dependencies resolve against the public npm registry (as evidenced by `resolved: https://registry.npmjs.org/...` entries in the lockfile).

## Conventions and constraints

- The `companion` package is marked `"private": true`, indicating it is not intended to be published to the npm registry.
- Only two direct dependencies exist: `three` (runtime, 3D rendering) and `electron` (dev-time, desktop shell). Everything else is a transitive dependency captured in the lockfile.
- No CI step, script, or tooling in the repository enforces lockfile updates or automated dependency auditing; keeping dependencies up to date is therefore a manual convention rather than an enforced rule.