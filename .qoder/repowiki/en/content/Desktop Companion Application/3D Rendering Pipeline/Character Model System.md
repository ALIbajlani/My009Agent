# Character Model System

<cite>
**Referenced Files in This Document**
- [character.js](file://companion/src/renderer/character.js)
- [droid-rig.js](file://companion/src/renderer/droid-rig.js)
- [trooper-rig.js](file://companion/src/renderer/trooper-rig.js)
- [animator.js](file://companion/src/renderer/animator.js)
- [pose.js](file://companion/src/renderer/pose.js)
- [scene.js](file://companion/src/renderer/scene.js)
- [app.js](file://companion/src/renderer/app.js)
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
This document explains the character model management system used to load, rig, and animate 3D characters. It focuses on:
- Built-in procedural character creation via createDefaultCharacter
- External GLB/glTF model loading via loadModelCharacter
- The rigging system that attaches skeletal or named-part structures to models
- droid-rig.js and trooper-rig.js implementations for different character types
- Mesh manipulation, material assignment, and texture handling
- Practical examples for adding new models, creating custom rigs, and extending the factory pattern
- Error handling for failed model loads and fallback mechanisms

## Project Structure
The renderer-side implementation lives under companion/src/renderer. Key files:
- character.js: Factory functions for built-in and external model characters
- droid-rig.js / trooper-rig.js: Rigs for specific model skeletons/named parts
- animator.js: State-driven animation with crossfades and procedural pose blending
- pose.js: Procedural poses, light mapping, and clip name-to-state matching
- scene.js: Three.js scene, camera, lighting, and character lifecycle
- app.js: UI orchestration, model switching, and error reporting

```mermaid
graph TB
subgraph "Renderer"
APP["app.js"]
SCENE["scene.js"]
CHAR["character.js"]
ANIM["animator.js"]
POSE["pose.js"]
DRIG["droid-rig.js"]
TRIG["trooper-rig.js"]
end
APP --> CHAR
APP --> SCENE
APP --> ANIM
ANIM --> POSE
CHAR --> DRIG
CHAR --> TRIG
SCENE --> CHAR
```

**Diagram sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [droid-rig.js:1-106](file://companion/src/renderer/droid-rig.js#L1-L106)
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)

**Section sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [droid-rig.js:1-106](file://companion/src/renderer/droid-rig.js#L1-L106)
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)

## Core Components
- createDefaultCharacter(): Builds a procedural character from Three.js primitives, materials, and simple mesh hierarchy. Returns a consistent interface: root, kind, clips, mixer, applyPose(pose, facing, clipActive, state), dispose().
- loadModelCharacter(url): Loads a GLB/glTF model, scales and centers it, detects skinned meshes, collects animations, and optionally creates a part-based rig if no animation clips exist.
- Droid Rig (droid-rig.js): Drives a battle droid model by locating named nodes (e.g., BODY, WEAPON*, THIGH*) and applying joint rotations; includes glow control.
- Trooper Rig (trooper-rig.js): Drives a toon trooper model using named parts (HELMET, NECK, ARM_L/R, LEG_L/R) and shared joint/glow utilities.
- Animator: Crossfades between model clips and procedural poses, updates mixers, and calls character.applyPose each frame.
- Pose Utilities: Procedural pose generation per state, light color/intensity mapping, and clip name-to-state resolution with fallbacks.
- Scene: Manages Three.js renderer, camera, lights, environment map, and character lifecycle.

**Section sources**
- [character.js:46-131](file://companion/src/renderer/character.js#L46-L131)
- [character.js:135-181](file://companion/src/renderer/character.js#L135-L181)
- [droid-rig.js:22-105](file://companion/src/renderer/droid-rig.js#L22-L105)
- [trooper-rig.js:21-62](file://companion/src/renderer/trooper-rig.js#L21-L62)
- [animator.js:11-68](file://companion/src/renderer/animator.js#L11-L68)
- [pose.js:16-189](file://companion/src/renderer/pose.js#L16-L189)
- [scene.js:5-82](file://companion/src/renderer/scene.js#L5-L82)

## Architecture Overview
The runtime flow connects UI state changes to character rendering:
- app.js receives updates from the main process, switches models, and starts the render loop
- scene.js owns the Three.js scene and adds/removes character roots
- character.js provides either a procedural default or an external model with optional rig
- animator.js computes poses, blends transitions, and drives model clips or procedural motion
- pose.js defines procedural poses and maps model clips to states
- droid-rig.js and trooper-rig.js attach named-part rigs to models without skinned skeletons

```mermaid
sequenceDiagram
participant Main as "Main Process"
participant App as "app.js"
participant Scene as "scene.js"
participant Char as "character.js"
participant Anim as "animator.js"
participant Pose as "pose.js"
participant Rig as "droid/trooper rig"
Main->>App : onUpdate(data)
App->>Char : syncModel(modelUrl)
alt modelUrl empty
App->>Char : createDefaultCharacter()
else modelUrl provided
App->>Char : loadModelCharacter(url)
Char-->>App : {root, kind, clips, mixer, applyPose}
end
App->>Scene : setCharacter(character)
App->>Anim : new Animator(character)
loop render
App->>Anim : update(anim, t, direction, amp)
Anim->>Pose : poseFor(state, t, amp)
Anim->>Char : applyPose(pose, facing, clipActive, state)
Char->>Rig : parts.apply(p, state) when applicable
Anim->>Char : mixer.update(dt) when clips active
Scene->>Scene : render()
end
```

**Diagram sources**
- [app.js:170-188](file://companion/src/renderer/app.js#L170-L188)
- [scene.js:45-56](file://companion/src/renderer/scene.js#L45-L56)
- [character.js:46-181](file://companion/src/renderer/character.js#L46-L181)
- [animator.js:45-68](file://companion/src/renderer/animator.js#L45-L68)
- [pose.js:110-189](file://companion/src/renderer/pose.js#L110-L189)
- [droid-rig.js:79-105](file://companion/src/renderer/droid-rig.js#L79-L105)
- [trooper-rig.js:21-62](file://companion/src/renderer/trooper-rig.js#L21-L62)

## Detailed Component Analysis

### Built-in Character Factory: createDefaultCharacter
- Purpose: Create a procedural character composed of Three.js primitives (capsules, spheres, boxes).
- Materials: Uses MeshStandardMaterial with defined colors and roughness/metalness; emissive materials for eyes and antenna.
- Hierarchy: Groups for head and laptop; limbs are pivoted at joints so rotation occurs at the top.
- Pose application: Rotates groups and scales body parts based on pose fields; toggles laptop visibility and adjusts antenna emissive intensity based on alert/think states.
- Disposal: Traverses the tree to dispose geometries and materials.

```mermaid
flowchart TD
Start(["createDefaultCharacter"]) --> BuildRoot["Create root and rig groups"]
BuildRoot --> Materials["Create materials<br/>body, limb, face, eye, shine"]
Materials --> Geometry["Build geometry primitives<br/>legs, body, belly, head, eyes, cheeks, antenna"]
Geometry --> Arms["Build arms as pivots"]
Arms --> Laptop["Build laptop group with screen"]
Laptop --> AddToRig["Add all parts to rig"]
AddToRig --> ReturnObj["Return {root, kind='default', clips=[], mixer=null,<br/>applyPose(), dispose()}"]
```

**Diagram sources**
- [character.js:46-131](file://companion/src/renderer/character.js#L46-L131)

**Section sources**
- [character.js:21-44](file://companion/src/renderer/character.js#L21-L44)
- [character.js:46-131](file://companion/src/renderer/character.js#L46-L131)

### External Model Loader: loadModelCharacter
- Loading: Dynamically imports GLTFLoader and loads the model asynchronously.
- Scaling and centering: Computes bounding box, scales to fit within height and width constraints, then centers on the ground plane.
- Skinning detection: Traverses the model to detect isSkinnedMesh to determine hasSkeleton.
- Animation clips: Collects gltf.animations; if none, attempts to create a part-based rig.
- Part-based rig selection: Tries droid-rig first, then trooper-rig; returns null if neither matches.
- Mixer setup: Creates AnimationMixer only when clips exist.
- applyPose behavior: When a clip plays, applies only facing; otherwise applies procedural bob/lean/squash plus part motion if a rig exists.

```mermaid
flowchart TD
Entry(["loadModelCharacter(url)"]) --> LoadGLTF["Load GLB/glTF via GLTFLoader"]
LoadGLTF --> Bounds["Compute bounding box and size"]
Bounds --> Scale["Scale to fit window and target height"]
Scale --> Center["Center model on ground plane"]
Center --> DetectSkin{"Has skinned meshes?"}
DetectSkin --> |Yes| HasSkeleton["hasSkeleton = true"]
DetectSkin --> |No| NoSkeleton["hasSkeleton = false"]
HasSkeleton --> Clips["Collect animations"]
NoSkeleton --> Clips
Clips --> HasClips{"Any clips?"}
HasClips --> |Yes| Mixer["Create AnimationMixer"]
HasClips --> |No| TryRig["Try createDroidRig(model)<br/>else try createTrooperRig(model)"]
TryRig --> PartsFound{"Parts found?"}
PartsFound --> |Yes| HasParts["hasParts = true"]
PartsFound --> |No| NoParts["hasParts = false"]
Mixer --> ReturnObj["Return {root, kind='model', clips,<br/>hasSkeleton, hasParts, mixer, applyPose(), dispose()}"]
HasParts --> ReturnObj
NoParts --> ReturnObj
```

**Diagram sources**
- [character.js:135-181](file://companion/src/renderer/character.js#L135-L181)

**Section sources**
- [character.js:135-181](file://companion/src/renderer/character.js#L135-L181)

### Droid Rig: droid-rig.js
- Joint utility: Provides world-space joint rotation around X/Y/Z axes starting from rest orientation.
- Glow utility: Scans meshes for emissive materials marked as glow, sets base black matte appearance, and lerps emissive color/intensity based on state.
- Node discovery: Finds pivot nodes by named meshes (BODY, WEAPON*, THIGH*).
- Pod tilt: Calculates pod tilt based on arm movement relative to resting angle, clamped to a maximum.
- Leg swing: Diagonal trotting pairs driven by leg angles scaled by a factor.
- apply: Sets body/head rotations, pod tilts, leg swings, and glow state.

```mermaid
classDiagram
class DroidRig {
+apply(p, state) void
}
class Joint {
+set(pitch, yaw, roll) void
}
class Glow {
+apply(state) void
}
DroidRig --> Joint : "uses"
DroidRig --> Glow : "uses"
```

**Diagram sources**
- [droid-rig.js:34-73](file://companion/src/renderer/droid-rig.js#L34-L73)
- [droid-rig.js:79-105](file://companion/src/renderer/droid-rig.js#L79-L105)

**Section sources**
- [droid-rig.js:22-105](file://companion/src/renderer/droid-rig.js#L22-L105)

### Trooper Rig: trooper-rig.js
- Helmet pivot: Creates a pivot at helmet’s center and attaches the helmet node to it.
- Neck joint: Applies head nod/turn/tilt to the neck pivot.
- Arm joints: Optional shoulders (ARM_L/R); walking vs non-walking states change arm swing logic.
- Hip joints: Optional legs (LEG_L/R) with stride scaling.
- Glow: Uses shared createGlow utility targeting meshes named GLOW.

```mermaid
classDiagram
class TrooperRig {
+apply(p, state) void
}
class Joint {
+set(pitch, yaw, roll) void
}
class Glow {
+apply(state) void
}
TrooperRig --> Joint : "uses"
TrooperRig --> Glow : "uses"
```

**Diagram sources**
- [trooper-rig.js:21-62](file://companion/src/renderer/trooper-rig.js#L21-L62)
- [droid-rig.js:34-73](file://companion/src/renderer/droid-rig.js#L34-L73)

**Section sources**
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)
- [droid-rig.js:34-73](file://companion/src/renderer/droid-rig.js#L34-L73)

### Animator and Pose System
- Animator:
  - Tracks current state, previous pose, and transition timing.
  - Maps model clip names to states and crossfades actions.
  - Updates mixer and calls character.applyPose with blended pose and facing.
- Pose:
  - Defines procedural poses per state (IDLE, WALK, THINKING, WORKING, TYPING, WAITING, SUCCESS, ERROR, NEEDS_INPUT, SLEEPING).
  - Maps state to light color/intensity for glow effects.
  - Resolves clip names by keywords with fallback chain to ensure continuous animation.

```mermaid
sequenceDiagram
participant Anim as "Animator"
participant Pose as "pose.js"
participant Char as "character.js"
Anim->>Pose : poseFor(state, t, amp)
Pose-->>Anim : pose object
Anim->>Anim : blendPose(from, target, k)
Anim->>Char : applyPose(pose, facing, clipActive, state)
Note over Char : If clips exist, mixer.update(dt) before applyPose
```

**Diagram sources**
- [animator.js:45-68](file://companion/src/renderer/animator.js#L45-L68)
- [pose.js:110-189](file://companion/src/renderer/pose.js#L110-L189)
- [character.js:160-181](file://companion/src/renderer/character.js#L160-L181)

**Section sources**
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)

### Scene Management
- CompanionScene:
  - Initializes WebGL renderer with alpha and low-power preference.
  - Sets up camera framing and soft lighting including hemisphere, key, rim, and environment reflections.
  - Adds/removes character root and disposes resources.
  - Computes character bounding rectangle for hit testing.

**Section sources**
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)

## Dependency Analysis
- app.js depends on character.js for model creation/loading, scene.js for rendering context, and animator.js for animation control.
- character.js depends on droid-rig.js and trooper-rig.js for part-based rigs when models lack animation clips.
- animator.js depends on pose.js for procedural poses and clip mapping.
- droid-rig.js and trooper-rig.js share joint and glow utilities; trooper-rig imports from droid-rig.

```mermaid
graph LR
APP["app.js"] --> CHAR["character.js"]
APP --> SCENE["scene.js"]
APP --> ANIM["animator.js"]
ANIM --> POSE["pose.js"]
CHAR --> DRIG["droid-rig.js"]
CHAR --> TRIG["trooper-rig.js"]
TRIG --> DRIG
```

**Diagram sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [droid-rig.js:1-106](file://companion/src/renderer/droid-rig.js#L1-L106)
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)

**Section sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [droid-rig.js:1-106](file://companion/src/renderer/droid-rig.js#L1-L106)
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)

## Performance Considerations
- Frame rate adaptation: app.js targets lower FPS for idle/sleep states and higher for busy states; amplitude zero disables drawing.
- Low-power renderer: scene.js uses powerPreference 'low-power' and caps pixel ratio.
- Environment map disposal: PMREMGenerator texture disposed after use to free GPU memory.
- Mixer updates: animator.js updates mixer only when clips are active and amplitude > 0.
- Pose blending: Linear interpolation avoids expensive recalculations during transitions.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Failed model loads:
  - app.js catches errors from loadModelCharacter, reports via bridge.reportModelError, resets loadedModel to '', and falls back to createDefaultCharacter.
- Missing named parts:
  - droid-rig.js returns null if required nodes (BODY, WEAPON*, THIGH*) are missing; character.js then tries trooper-rig.
  - trooper-rig.js returns null if HELMET/NECK are missing; partial rigs still work if arms/legs are present.
- No animation clips:
  - character.js sets hasParts based on rig success; applyPose will not use mixer and instead applies procedural motion.
- Clip mapping issues:
  - pose.js resolves clips by keyword; fallback chain ensures IDLE is always available; verify clip names match keywords.

**Section sources**
- [app.js:43-54](file://companion/src/renderer/app.js#L43-L54)
- [droid-rig.js:79-105](file://companion/src/renderer/droid-rig.js#L79-L105)
- [trooper-rig.js:21-62](file://companion/src/renderer/trooper-rig.js#L21-L62)
- [character.js:154-181](file://companion/src/renderer/character.js#L154-L181)
- [pose.js:140-189](file://companion/src/renderer/pose.js#L140-L189)

## Conclusion
The character model system provides a robust pipeline for both procedural and external 3D characters. createDefaultCharacter offers a reliable fallback, while loadModelCharacter supports flexible model integration with automatic scaling, centering, and optional rigging. The droid and trooper rigs demonstrate how named-part skeletons can be driven procedurally when skinned animations are absent. The Animator and Pose modules unify state-driven animation across both procedural and model-backed characters, with clear error handling and performance optimizations.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Practical Examples

- Adding a new character model:
  - Provide a GLB/glTF file path in modelUrl from the main process.
  - Ensure the model is approximately 1.9 units tall, feet on the ground, centered.
  - Optionally include animation clips; names should contain keywords recognized by pose.js CLIP_KEYWORDS.
  - If the model lacks skinned animations, add named nodes compatible with droid-rig or trooper-rig, or implement a new rig.

- Creating a custom rig:
  - Implement a function that locates named nodes/pivots in the model root.
  - Use the shared joint utility to rotate nodes around world axes from their rest orientation.
  - Integrate glow control via createGlow, targeting emissive materials by name.
  - Expose an apply(pose, state) method returning a consistent interface consumed by character.js.

- Extending the character factory pattern:
  - Keep the returned object shape: { root, kind, clips, mixer, applyPose(pose, facing, clipActive, state), dispose() }.
  - For procedural characters, populate clips as [] and mixer as null; for model-backed characters, collect animations and create a mixer when available.
  - Handle disposal by traversing the root to release geometries and materials.

[No sources needed since this section provides general guidance]