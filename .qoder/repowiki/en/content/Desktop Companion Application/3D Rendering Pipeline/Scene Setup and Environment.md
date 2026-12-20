# Scene Setup and Environment

<cite>
**Referenced Files in This Document**
- [scene.js](file://companion/src/renderer/scene.js)
- [app.js](file://companion/src/renderer/app.js)
- [character.js](file://companion/src/renderer/character.js)
- [bridge.js](file://companion/src/preload/bridge.js)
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
This document explains how the Three.js scene is set up and configured for the companion renderer. It covers the CompanionScene class initialization, camera positioning and perspective, lighting system, background color and environment reflections, canvas rendering configuration, and lifecycle management including resize handling, viewport adaptation, and performance optimization techniques. Practical guidance is included for customizing the visual environment, adding environmental effects, and optimizing rendering performance across different hardware capabilities.

## Project Structure
The scene setup lives in the renderer module alongside character creation, animation, and UI orchestration:
- CompanionScene encapsulates the WebGL renderer, Three.js scene, camera, lights, and environment reflections.
- The app orchestrates scene usage, model loading, animation loop, pointer interaction, and bridge communication with the main process.
- Character utilities provide default procedural models and GLTF/GLB model loading.
- Preload bridge exposes a minimal IPC API between the renderer and main process.

```mermaid
graph TB
subgraph "Renderer"
A["app.js<br/>Orchestrates scene, animator, sounds"]
B["scene.js<br/>CompanionScene: renderer, scene, camera, lights"]
C["character.js<br/>Default and GLTF/GLB characters"]
D["animator.js<br/>Animation updates"]
E["sounds.js<br/>Audio playback"]
end
subgraph "Electron"
F["bridge.js<br/>IPC bridge to main process"]
end
A --> B
A --> C
A --> D
A --> E
A --> F
```

**Diagram sources**
- [app.js:1-40](file://companion/src/renderer/app.js#L1-L40)
- [scene.js:1-35](file://companion/src/renderer/scene.js#L1-L35)
- [character.js:1-20](file://companion/src/renderer/character.js#L1-L20)
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)

**Section sources**
- [app.js:1-40](file://companion/src/renderer/app.js#L1-L40)
- [scene.js:1-35](file://companion/src/renderer/scene.js#L1-L35)
- [character.js:1-20](file://companion/src/renderer/character.js#L1-L20)
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)

## Core Components
- CompanionScene: Initializes the WebGL renderer, transparent background, pixel ratio, sRGB output, scene, camera, lighting, and environment reflections. Provides resize, render, character swapping, bounding box hit detection, and disposal.
- App: Creates the scene, manages state, animators, sound, model loading, frame scheduling, pointer events, overlay updates, and bridge integration.
- Character: Provides default procedural character and GLTF/GLB loader with scaling, centering, and optional rigging.
- Bridge: Exposes a small IPC surface for updates, interactivity, drag, menu, ready, and error reporting.

Key responsibilities:
- Rendering pipeline: renderer configuration, scene graph, camera projection, light setup, environment map, and per-frame render calls.
- Lifecycle: on construction, on resize, on character change, on visibility changes, and on unload.
- Performance: low-power preference, capped pixel ratio, adaptive frame rate by animation state, and explicit resource disposal.

**Section sources**
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)

## Architecture Overview
The renderer composes a Three.js scene and integrates it with Electron’s IPC bridge. The app drives the animation loop and reacts to main-process updates, while CompanionScene owns all Three.js resources.

```mermaid
sequenceDiagram
participant Main as "Main Process"
participant Bridge as "bridge.js"
participant App as "app.js"
participant Scene as "CompanionScene (scene.js)"
participant Char as "character.js"
participant Anim as "animator.js"
Main->>Bridge : "companion : update"
Bridge-->>App : onUpdate(data)
App->>Char : syncModel(url) or createDefaultCharacter()
Char-->>App : { root, kind, clips, mixer, applyPose }
App->>Scene : setCharacter(character)
App->>Anim : new Animator(character)
App->>App : targetFps(anim), draw(now)
App->>Anim : update(anim, time, direction, amplitude)
App->>Scene : render()
Scene->>Scene : renderer.render(scene, camera)
```

**Diagram sources**
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)
- [app.js:37-87](file://companion/src/renderer/app.js#L37-L87)
- [scene.js:45-56](file://companion/src/renderer/scene.js#L45-L56)
- [character.js:46-181](file://companion/src/renderer/character.js#L46-L181)

## Detailed Component Analysis

### CompanionScene Initialization and Configuration
- Renderer:
  - Uses a transparent canvas with antialiasing and a low-power GPU preference.
  - Sets a fully transparent clear color and caps the pixel ratio to balance sharpness and performance.
  - Enables sRGB output for correct color rendering.
- Scene and Camera:
  - Adds a PerspectiveCamera with a moderate field of view and near/far planes suited for a close-up character view.
  - Positions the camera above and slightly behind the character, looking at the head height.
- Lighting:
  - HemisphereLight provides soft ambient fill.
  - Key and rim DirectionalLights add directional highlights and edge separation.
- Environment Reflections:
  - Generates an environment map from RoomEnvironment using PMREMGenerator and applies it to the scene with controlled intensity.
  - Disposes the generator after use to free temporary resources.
- Resize Handling:
  - Updates renderer size without forcing buffer recreation, adjusts camera aspect, and recomputes the projection matrix.
- Character Management:
  - Swaps the active character by removing and disposing the previous root, then adds the new one.
- Hit Detection:
  - Projects the character bounding box corners into screen space to compute a CSS-pixel rectangle used for pointer hit testing.
- Disposal:
  - Disposes character resources, environment texture, and renderer to prevent memory leaks.

```mermaid
classDiagram
class CompanionScene {
+renderer
+scene
+camera
+character
+box
+corner
+width
+height
+constructor(canvas)
+resize(width, height) void
+setCharacter(character) void
+render() void
+characterRect() object
+dispose() void
}
```

**Diagram sources**
- [scene.js:5-82](file://companion/src/renderer/scene.js#L5-L82)

**Section sources**
- [scene.js:1-83](file://companion/src/renderer/scene.js#L1-L83)

### App Orchestration and Animation Loop
- Scene Creation:
  - Instantiates CompanionScene with the canvas element.
- Model Loading:
  - Loads a GLTF/GLB model when provided; falls back to the default procedural character on failure.
- Animation Scheduling:
  - Targets different frame rates based on animation state: sleeping, idle/waiting, or active motion.
  - Skips drawing when amplitude is zero to save power.
  - Throttles frames to the target FPS and reuses requestAnimationFrame.
- Pointer Interaction:
  - Computes hit rectangles against the character and bubble overlays.
  - Toggles interactivity via the bridge so clicks pass through when not hovering.
- Visibility and Lifecycle:
  - Stops the loop when invisible and resumes when visible.
  - Disposes the scene on page unload.

```mermaid
flowchart TD
Start(["draw(now)"]) --> CheckVisible{"visible and animator?"}
CheckVisible --> |No| End(["Exit"])
CheckVisible --> |Yes| ComputeAnim["currentAnim()"]
ComputeAnim --> TargetFPS["targetFps(anim)"]
TargetFPS --> ZeroFPS{"fps == 0?"}
ZeroFPS --> |Yes| UpdateOnce["animator.update(..., 0)"]
UpdateOnce --> RenderOnce["scene.render()"]
RenderOnce --> End
ZeroFPS --> |No| Throttle{"now - lastDraw >= 1000/fps - 2?"}
Throttle --> |No| ScheduleNext["requestAnimationFrame(draw)"]
ScheduleNext --> End
Throttle --> |Yes| UpdateLoop["animator.update(...)"]
UpdateLoop --> RenderLoop["scene.render()"]
RenderLoop --> AgeRect["rectAge++ if > 6 reset rect"]
AgeRect --> ScheduleNext
```

**Diagram sources**
- [app.js:56-91](file://companion/src/renderer/app.js#L56-L91)

**Section sources**
- [app.js:1-190](file://companion/src/renderer/app.js#L1-L190)

### Character Models and Resource Management
- Default Procedural Character:
  - Builds a group-based character from primitives with materials and simple pose application.
  - Includes optional laptop prop and emissive antenna that responds to pose state.
- GLTF/GLB Loader:
  - Loads models, scales them to fit within a target height and width, centers them, and prepares animations or part-based rigs.
  - Returns a consistent interface with root, clips, mixer, and applyPose.
- Disposal:
  - Traverses the tree to dispose geometries and materials.
  - Stops animation mixers when disposing model characters.

```mermaid
flowchart TD
LoadStart["loadModelCharacter(url)"] --> ImportLoader["import GLTFLoader"]
ImportLoader --> LoadGLTF["gltf = loadAsync(url)"]
LoadGLTF --> BoxSize["Box3.setFromObject(model)"]
BoxSize --> ScaleFit["scale to fit height/width"]
ScaleFit --> Center["center x/z, lift y to ground"]
Center --> BuildRoot["create root + rig groups"]
BuildRoot --> DetectSkeleton["detect skinned meshes"]
DetectSkeleton --> PrepareClips["collect animations"]
PrepareClips --> PartsOrMixer{"clips.length ?"}
PartsOrMixer --> |Yes| Mixer["AnimationMixer(model)"]
PartsOrMixer --> |No| Parts["createDroidRig or createTrooperRig"]
Mixer --> ReturnObj["return { root, kind, clips, mixer, applyPose, dispose }"]
Parts --> ReturnObj
```

**Diagram sources**
- [character.js:135-181](file://companion/src/renderer/character.js#L135-L181)

**Section sources**
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)

### Canvas Rendering Configuration
- Transparent Background:
  - Clear color uses alpha 0 for full transparency, allowing underlying UI to show through.
- Pixel Ratio Cap:
  - Caps devicePixelRatio to 2 to avoid excessive resolution on high-DPI displays.
- Color Space:
  - Uses sRGB output for accurate colors.
- Antialiasing:
  - Enabled for smoother edges.
- Power Preference:
  - Low-power GPU hint to favor battery efficiency.

Practical customization tips:
- Adjust field of view, camera position, and lookAt to reframe the character.
- Modify light intensities and positions to change mood or highlight features.
- Change environmentIntensity to control reflection strength.
- Increase or decrease pixel ratio cap depending on target hardware.

**Section sources**
- [scene.js:7-10](file://companion/src/renderer/scene.js#L7-L10)
- [scene.js:14-29](file://companion/src/renderer/scene.js#L14-L29)

## Dependency Analysis
- app.js depends on:
  - CompanionScene for rendering and viewport management.
  - Character utilities for creating or loading models.
  - Animator for updating poses and animations.
  - SoundPlayer for audio feedback.
  - Bridge for IPC with the main process.
- scene.js depends on:
  - Three.js core and RoomEnvironment for reflections.
- character.js depends on:
  - Three.js loaders and optional droid/trooper rigs.
- bridge.js depends on:
  - Electron contextBridge and ipcRenderer.

```mermaid
graph LR
App["app.js"] --> Scene["scene.js"]
App --> Character["character.js"]
App --> Animator["animator.js"]
App --> Sounds["sounds.js"]
App --> Bridge["bridge.js"]
Scene --> ThreeJS["three + RoomEnvironment"]
Character --> ThreeJS
Bridge --> Electron["Electron IPC"]
```

**Diagram sources**
- [app.js:1-40](file://companion/src/renderer/app.js#L1-L40)
- [scene.js:1-4](file://companion/src/renderer/scene.js#L1-L4)
- [character.js:1-9](file://companion/src/renderer/character.js#L1-L9)
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)

**Section sources**
- [app.js:1-40](file://companion/src/renderer/app.js#L1-L40)
- [scene.js:1-4](file://companion/src/renderer/scene.js#L1-L4)
- [character.js:1-9](file://companion/src/renderer/character.js#L1-L9)
- [bridge.js:1-29](file://companion/src/preload/bridge.js#L1-L29)

## Performance Considerations
- Adaptive Frame Rate:
  - Sleeping states run at lower FPS; idle/waiting at medium FPS; active animations at higher FPS. When amplitude is zero, no loop runs until needed.
- Pixel Ratio Cap:
  - Limits resolution on high-DPI screens to reduce GPU load.
- Low-Power Preference:
  - Hints the browser/Electron to prefer energy-efficient rendering paths.
- Efficient Resize:
  - Avoids recreating buffers during resize by passing false to setSize.
- Resource Disposal:
  - Disposes geometry, materials, environment textures, and renderer on unload or character swap.
- Hit Testing Optimization:
  - Caches the character bounding box rectangle and ages it out periodically to avoid expensive projections every frame.

Optimization recommendations:
- Reduce environmentIntensity or disable environment maps on low-end devices.
- Lower pixel ratio cap to 1 on constrained hardware.
- Use reduced motion settings to scale down animation amplitude and FPS.
- Prefer simpler materials and fewer emissive surfaces for mobile or integrated GPUs.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Model Loading Failures:
  - If a model fails to load, the app reports the error via the bridge and falls back to the default character. Ensure URLs are valid and assets are accessible.
- Invisible or Flat Black Models:
  - Verify environment reflections are enabled and environmentIntensity is non-zero. Without reflections, dark glossy materials can appear flat.
- Blurry Textures on High-DPI Displays:
  - Increase the pixel ratio cap if quality suffers; ensure outputColorSpace is set to sRGB.
- Stuttering or High CPU/GPU Usage:
  - Confirm adaptive FPS is active and amplitude is not forced high. Consider reducing environmentIntensity or disabling antialiasing on weak hardware.
- Clicks Not Reaching the Character:
  - Ensure interactivity is toggled correctly via the bridge when hovering over the character or bubble.

**Section sources**
- [app.js:43-54](file://companion/src/renderer/app.js#L43-L54)
- [app.js:122-158](file://companion/src/renderer/app.js#L122-L158)
- [scene.js:25-29](file://companion/src/renderer/scene.js#L25-L29)
- [scene.js:7-10](file://companion/src/renderer/scene.js#L7-L10)

## Conclusion
The CompanionScene class centralizes Three.js setup, providing a clean, performant foundation for rendering the companion character. Combined with app-level orchestration, adaptive frame pacing, and careful resource management, the renderer adapts to varying hardware capabilities while maintaining visual quality. Customization points include camera framing, lighting, environment reflections, and pixel ratio capping. For best results, tune these parameters according to target devices and user preferences.

[No sources needed since this section summarizes without analyzing specific files]