# 3D Rendering Pipeline

<cite>
**Referenced Files in This Document**
- [app.js](file://companion/src/renderer/app.js)
- [scene.js](file://companion/src/renderer/scene.js)
- [animator.js](file://companion/src/renderer/animator.js)
- [character.js](file://companion/src/renderer/character.js)
- [pose.js](file://companion/src/renderer/pose.js)
- [droid-rig.js](file://companion/src/renderer/droid-rig.js)
- [trooper-rig.js](file://companion/src/renderer/trooper-rig.js)
- [main.js](file://companion/src/main/main.js)
- [bridge.js](file://companion/src/preload/bridge.js)
- [state-controller.js](file://companion/src/main/state-controller.js)
- [events.js](file://companion/src/shared/events.js)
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
This document explains the Three.js rendering pipeline used for character visualization and animation in the companion application. It covers initialization, scene setup, state-driven animation, model loading and rigging, procedural animation, expression management, performance optimization, and renderer-to-main process communication. Practical guidance is included for adding new models, creating custom animations, and extending visual effects.

## Project Structure
The renderer lives under `companion/src/renderer`, with the Electron main process under `companion/src/main` and a preload bridge that exposes a safe API to the page. Shared event contracts live under `companion/src/shared`.

```mermaid
graph TB
subgraph "Renderer"
A["app.js"]
B["scene.js"]
C["animator.js"]
D["character.js"]
E["pose.js"]
F["droid-rig.js"]
G["trooper-rig.js"]
end
subgraph "Preload"
H["bridge.js"]
end
subgraph "Main"
I["main.js"]
J["state-controller.js"]
K["events.js"]
end
A --> B
A --> C
A --> D
C --> E
D --> F
D --> G
A -. IPC .-> H
H -. IPC .-> I
I --> J
J --> K
```

**Diagram sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [droid-rig.js:1-106](file://companion/src/renderer/droid-rig.js#L1-L106)
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)

## Core Components
- Renderer entry point: initializes the scene, character, animator, sound player, and the render loop. It receives updates from the main process and drives interaction events back.
- Scene manager: creates a transparent WebGL context, camera framing, lighting, environment reflections, and renders the current character root.
- Animator: crossfades between procedural poses and optional GLB clips, applies facing direction, and updates the mixer.
- Character factory: builds the built-in fallback character or loads a GLB model, normalizes scale and position, and provides an applyPose interface.
- Procedural pose system: defines per-state poses, light color mapping, blending, and clip name matching/fallbacks.
- Rigs: droid and trooper rigs map pose fields to named parts when no animation clips are present.
- Main process controller: converts agent events into a stable view state and sends it to the renderer.
- Preload bridge: exposes a minimal, validated IPC API to the renderer.

**Section sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [droid-rig.js:1-106](file://companion/src/renderer/droid-rig.js#L1-L106)
- [trooper-rig.js:1-63](file://companion/src/renderer/trooper-rig.js#L1-L63)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)

## Architecture Overview
The renderer draws what the main process tells it to. The main process owns windowing, settings, tray, and agent event ingestion. The preload bridge exposes a small set of methods to the page.

```mermaid
sequenceDiagram
participant Main as "main.js"
participant Bridge as "bridge.js"
participant App as "app.js"
participant Scene as "scene.js"
participant Anim as "animator.js"
participant Char as "character.js"
Main->>Bridge : "IPC channel ready"
App->>Bridge : "ready()"
Main-->>App : "companion : update { view, walking, direction, visible, paused, amplitude, size, modelUrl, sound, soundVolume }"
App->>Char : "syncModel(modelUrl)"
Char-->>App : "character { root, kind, clips, mixer, applyPose, dispose }"
App->>Scene : "setCharacter(character)"
App->>Anim : "new Animator(character)"
loop Render loop
App->>Anim : "update(anim, t, direction, amp)"
Anim->>Char : "applyPose(pose, facing, clipActive, state)"
App->>Scene : "render()"
end
App->>Bridge : "setInteractive(on), drag(phase), openMenu(), reportModelError(msg)"
```

**Diagram sources**
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)
- [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- [app.js:168-189](file://companion/src/renderer/app.js#L168-L189)
- [scene.js:45-56](file://companion/src/renderer/scene.js#L45-L56)
- [animator.js:45-67](file://companion/src/renderer/animator.js#L45-L67)
- [character.js:135-181](file://companion/src/renderer/character.js#L135-L181)

## Detailed Component Analysis

### app.js Initialization Sequence
- Creates the scene, default character, animator, and sound player.
- Maintains runtime state: view, walking, direction, visibility, motion amplitude, and selected model URL.
- Determines target FPS per animation state; idle states run at lower rates to save power.
- Handles pointer interactions: hover detection against the character bounding box, click vs drag, and menu requests.
- Subscribes to main process updates, configures sounds, syncs model changes, updates overlays, and starts/stops the render loop.

```mermaid
flowchart TD
Start(["Start"]) --> Init["Create scene, default character, animator, sounds"]
Init --> Loop["requestAnimationFrame(draw)"]
Loop --> CheckVisible{"visible?"}
CheckVisible --> |No| StopLoop["Cancel frame, hide tooltip"]
CheckVisible --> |Yes| ComputeAnim["Compute anim from view + walking"]
ComputeAnim --> TargetFPS["targetFps(anim)"]
TargetFPS --> DrawCheck{"fps > 0?"}
DrawCheck --> |No| StaticDraw["Update once, render, return"]
DrawCheck --> |Yes| Update["animator.update(anim, t, dir, amp)"]
Update --> Render["scene.render()"]
Render --> NextFrame["requestAnimationFrame(draw)"]
```

**Diagram sources**
- [app.js:24-36](file://companion/src/renderer/app.js#L24-L36)
- [app.js:56-91](file://companion/src/renderer/app.js#L56-L91)
- [app.js:168-189](file://companion/src/renderer/app.js#L168-L189)

**Section sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

### scene.js Environment Setup
- Configures a transparent WebGL renderer with antialiasing and capped pixel ratio.
- Sets sRGB output color space.
- Adds hemisphere and directional lights plus a soft environment map for realistic reflections.
- Positions a perspective camera to frame the character’s head and feet.
- Provides resize handling, character attachment, bounding-box-based hit testing, and disposal.

```mermaid
classDiagram
class CompanionScene {
+renderer
+scene
+camera
+character
+constructor(canvas)
+resize(width, height)
+setCharacter(character)
+render()
+characterRect()
+dispose()
}
```

**Diagram sources**
- [scene.js:5-82](file://companion/src/renderer/scene.js#L5-L82)

**Section sources**
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)

### animator.js State Machine and Crossfades
- Tracks current state, previous pose, transition start time, and last time step.
- Maps state names to GLB clips when available; otherwise uses procedural poses.
- Crossfades between clips using a short fade duration.
- Computes facing rotation based on walking direction and blends procedural poses smoothly.
- Updates the animation mixer only when needed.

```mermaid
classDiagram
class Animator {
-character
-state
-from
-changedAt
-lastPose
-lastTime
-facing
-clipMap
-action
+constructor(character)
+clipFor(state)
+playClip(state)
+update(anim, t, direction, amp)
}
```

**Diagram sources**
- [animator.js:11-68](file://companion/src/renderer/animator.js#L11-L68)

**Section sources**
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)

### character.js Model Loading and Rigging
- Built-in fallback character: composed of simple geometries and materials, with an applyPose method that maps pose fields to rotations, scales, and visibility.
- GLB loader: loads a model, scales it to fit within a target height and width, centers it, detects skinned meshes, collects clips, and optionally creates a part-based rig if no clips exist.
- Returns a uniform interface: root, kind, clips, mixer, applyPose, dispose.

```mermaid
flowchart TD
Load["loadModelCharacter(url)"] --> Parse["GLTFLoader.loadAsync(url)"]
Parse --> Box["Compute bounding box and scale"]
Box --> Center["Center and align to ground"]
Center --> Detect{"Has skinned mesh?"}
Detect --> |Yes| Clips["Collect gltf.animations"]
Detect --> |No| Parts["Try droid-rig or trooper-rig"]
Clips --> Build["Build { root, kind, clips, mixer, applyPose, dispose }"]
Parts --> Build
```

**Diagram sources**
- [character.js:135-181](file://companion/src/renderer/character.js#L135-L181)

**Section sources**
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)

### Procedural Animation System
- Pose definitions define body bobbing, limb swings, head movements, blinking, laptop visibility, and emotion markers (think/alert/sleep).
- Light mapping assigns emissive colors and intensities per state.
- Blending interpolates between poses during transitions.
- Clip mapping matches model animation names to states by keywords, with fallback chains so models without exact clips still animate.

```mermaid
flowchart TD
State["Animation state"] --> PoseFn["poseFor(state, t, amp)"]
PoseFn --> Base["Merge BASE pose"]
Base --> Blend["blendPose(from, target, k)"]
Blend --> Apply["character.applyPose(pose, facing, clipActive, state)"]
State --> Light["lightFor(state)"]
Light --> Glow["Rig glow update"]
```

**Diagram sources**
- [pose.js:16-129](file://companion/src/renderer/pose.js#L16-L129)
- [pose.js:131-189](file://companion/src/renderer/pose.js#L131-L189)

**Section sources**
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)

### Expression Management
- Emotion markers like think, alert, and sleep influence emissive intensity and eye openness.
- Built-in character toggles antenna glow based on these markers.
- Rigs use lightFor to smoothly transition emissive colors per state.

**Section sources**
- [character.js:113-129](file://companion/src/renderer/character.js#L113-L129)
- [pose.js:116-129](file://companion/src/renderer/pose.js#L116-L129)
- [droid-rig.js:53-73](file://companion/src/renderer/droid-rig.js#L53-L73)

### Renderer-to-Main Process Communication
- Preload bridge exposes onUpdate, setInteractive, drag, openMenu, ready, and reportModelError.
- Main process validates sender and message types before acting.
- Renderer calls setInteractive while hovering over the character; main toggles mouse capture accordingly.
- Drag start/end and menu open are forwarded to main for window dragging and tray/menu actions.
- Model load errors are reported back to main for logging and fallback behavior.

```mermaid
sequenceDiagram
participant Page as "app.js"
participant Bridge as "bridge.js"
participant Main as "main.js"
Page->>Bridge : "setInteractive(true)"
Bridge->>Main : "companion : interactive"
Main-->>Page : "companion : update"
Page->>Bridge : "drag('start' | 'end')"
Bridge->>Main : "companion : drag"
Page->>Bridge : "openMenu()"
Bridge->>Main : "companion : menu"
Page->>Bridge : "reportModelError(msg)"
Bridge->>Main : "companion : model-error"
```

**Diagram sources**
- [bridge.js:6-29](file://companion/src/preload/bridge.js#L6-L29)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

**Section sources**
- [bridge.js:1-30](file://companion/src/preload/bridge.js#L1-L30)
- [main.js:427-455](file://companion/src/main/main.js#L427-L455)

## Dependency Analysis
- app.js depends on scene.js, character.js, animator.js, and sounds.js.
- animator.js depends on pose.js for procedural poses and clip mapping.
- character.js depends on droid-rig.js and trooper-rig.js for part-based animation when no clips exist.
- main.js depends on state-controller.js and shared events normalization.
- state-controller.js depends on shared events normalization and emits view updates.

```mermaid
graph LR
app["app.js"] --> scene["scene.js"]
app --> char["character.js"]
app --> anim["animator.js"]
anim --> pose["pose.js"]
char --> droid["droid-rig.js"]
char --> trooper["trooper-rig.js"]
main["main.js"] --> ctrl["state-controller.js"]
ctrl --> events["events.js"]
```

**Diagram sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

**Section sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [main.js:1-490](file://companion/src/main/main.js#L1-L490)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

## Performance Considerations
- Adaptive frame rate: idle and sleeping states reduce FPS; busy states run at higher rates.
- Low-power renderer preference and capped pixel ratio reduce GPU usage.
- Transparent background and minimal geometry for the built-in character.
- Mixer updates only when animation amplitude is non-zero.
- Environment map generation is disposed after use.
- Character bounding box caching avoids expensive calculations every frame.
- Visibility checks cancel the render loop when hidden.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Model loading failures: renderer reports errors back to main; main logs and falls back to the built-in character.
- Interaction not working: ensure setInteractive is called while hovering; main toggles mouse capture accordingly.
- Drag issues: verify drag start/end messages are sent; main updates window position and clears timers.
- No animation: confirm the model has clips or a recognized rig; otherwise procedural poses will be applied.
- Stuttering: check targetFps logic and motion settings; reduced motion lowers amplitude and can reduce CPU/GPU load.

**Section sources**
- [app.js:43-54](file://companion/src/renderer/app.js#L43-L54)
- [app.js:122-158](file://companion/src/renderer/app.js#L122-L158)
- [main.js:177-183](file://companion/src/main/main.js#L177-L183)
- [main.js:217-244](file://companion/src/main/main.js#L217-L244)
- [animator.js:45-67](file://companion/src/renderer/animator.js#L45-L67)

## Conclusion
The pipeline cleanly separates concerns: the main process manages state and windowing, the preload bridge exposes a safe API, and the renderer focuses on drawing and interaction. Procedural animation and optional GLB clips provide smooth, expressive character behavior. The design supports easy extension through new models, custom animations, and additional visual effects via rigs and pose mappings.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Adding a New Character Model
- Place a GLB/GLTF file in the characters directory.
- Ensure the model is approximately 1.9 units tall, feet grounded, and centered.
- Optionally include animation clips; names should match keywords used by the clip mapper.
- If no clips exist, add part names recognized by droid-rig or trooper-rig, or extend the rig detection.
- Select the model via the settings menu; the main process computes the URL and sends it to the renderer.

**Section sources**
- [main.js:63-75](file://companion/src/main/main.js#L63-L75)
- [main.js:315-320](file://companion/src/main/main.js#L315-L320)
- [character.js:135-181](file://companion/src/renderer/character.js#L135-L181)
- [pose.js:140-189](file://companion/src/renderer/pose.js#L140-L189)

### Creating Custom Animations
- Add animation clips to the model; name them using keywords recognized by the clip mapper.
- For procedural-only models, extend pose.js with new states and integrate them in the animator and overlay logic.
- Use blendPose to ensure smooth transitions between states.

**Section sources**
- [pose.js:29-108](file://companion/src/renderer/pose.js#L29-L108)
- [pose.js:140-189](file://companion/src/renderer/pose.js#L140-L189)
- [animator.js:24-43](file://companion/src/renderer/animator.js#L24-L43)

### Extending Visual Effects
- Modify lightFor to add new emissive colors/intensities for states.
- Extend rigs’ createGlow to target additional materials or nodes.
- Adjust material properties in character.js for the built-in character.

**Section sources**
- [pose.js:116-129](file://companion/src/renderer/pose.js#L116-L129)
- [droid-rig.js:53-73](file://companion/src/renderer/droid-rig.js#L53-L73)
- [character.js:21-29](file://companion/src/renderer/character.js#L21-L29)