# Animation Controller

<cite>
**Referenced Files in This Document**
- [animator.js](file://companion/src/renderer/animator.js)
- [pose.js](file://companion/src/renderer/pose.js)
- [character.js](file://companion/src/renderer/character.js)
- [app.js](file://companion/src/renderer/app.js)
- [state-controller.js](file://companion/src/main/state-controller.js)
- [events.js](file://companion/src/shared/events.js)
- [agent-events.js](file://companion/src/main/agent-events.js)
- [README.md](file://companion/README.md)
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
This document explains the state-based animation controller for the companion character. It focuses on how the Animator class transitions between states, interpolates poses, applies easing and crossfades, and adapts frame rate to activity levels. It also documents the pose system that drives body positions, facial expressions, and gesture animations, and shows how the renderer integrates with the main process’s state controller to respond to real-time agent events.

## Project Structure
The animation system spans two processes:
- Main process: reads agent events and computes a single visible state.
- Renderer process: animates the 3D character using procedural poses and optional model clips.

```mermaid
graph TB
subgraph "Main Process"
AE["AgentEventSource<br/>reads events.jsonl and requests.json"]
SC["CompanionStateController<br/>decides visible state"]
end
subgraph "Renderer Process"
APP["App loop<br/>targetFps, draw()"]
AN["Animator<br/>crossfade, update()"]
POSE["Pose System<br/>poseFor(), blendPose(), lightFor()"]
CHAR["Character<br/>default or GLB model"]
SCENE["Scene<br/>Three.js render"]
end
AE --> SC
SC --> |onChange(view)| APP
APP --> AN
AN --> POSE
AN --> CHAR
CHAR --> SCENE
```

**Diagram sources**
- [agent-events.js:101-158](file://companion/src/main/agent-events.js#L101-L158)
- [state-controller.js:27-228](file://companion/src/main/state-controller.js#L27-L228)
- [app.js:37-87](file://companion/src/renderer/app.js#L37-L87)
- [animator.js:11-68](file://companion/src/renderer/animator.js#L11-L68)
- [pose.js:110-189](file://companion/src/renderer/pose.js#L110-L189)
- [character.js:46-182](file://companion/src/renderer/character.js#L46-L182)

**Section sources**
- [README.md:81-95](file://companion/README.md#L81-L95)

## Core Components
- CompanionStateController: The only place where agent events become one visible companion state. It enforces rules like transient success/error, deduplication, multi-task priority, and sleep after idle time.
- AgentEventSource: Polls local files for agent events and request status changes, normalizes them, and emits connection status.
- Animator: Plays the current state on the character with crossfades, updates procedural poses, and manages facing direction and mixer timing.
- Pose System: Procedural animation functions that return numeric poses per state, plus clip mapping and fallbacks for skinned models.
- Character Abstraction: A uniform interface for default geometry or loaded GLB models, including applyPose and optional mixer.
- App Loop: Drives rendering at a target FPS based on the current animation state and amplitude.

**Section sources**
- [state-controller.js:27-228](file://companion/src/main/state-controller.js#L27-L228)
- [agent-events.js:101-158](file://companion/src/main/agent-events.js#L101-L158)
- [animator.js:11-68](file://companion/src/renderer/animator.js#L11-L68)
- [pose.js:110-189](file://companion/src/renderer/pose.js#L110-L189)
- [character.js:46-182](file://companion/src/renderer/character.js#L46-L182)
- [app.js:37-87](file://companion/src/renderer/app.js#L37-L87)

## Architecture Overview
The animation pipeline is driven by events from the agent, transformed into a single visible state, then applied to the character through the Animator and Pose System.

```mermaid
sequenceDiagram
participant FS as "Filesystem"
participant AE as "AgentEventSource"
participant SC as "CompanionStateController"
participant APP as "App Loop"
participant AN as "Animator"
participant POSE as "Pose System"
participant CHAR as "Character"
participant SCN as "Scene"
FS-->>AE : events.jsonl / requests.json
AE->>SC : normalized events
SC->>SC : handle(), view(), tick()
SC-->>APP : onChange(view)
APP->>AN : update(anim, t, direction, amp)
AN->>POSE : poseFor(state, t, amp)
AN->>POSE : blendPose(from, target, k)
AN->>CHAR : applyPose(pose, facing, clipActive, state)
AN->>SCN : mixer.update(dt), scene.render()
```

**Diagram sources**
- [agent-events.js:101-158](file://companion/src/main/agent-events.js#L101-L158)
- [state-controller.js:61-228](file://companion/src/main/state-controller.js#L61-L228)
- [app.js:37-87](file://companion/src/renderer/app.js#L37-L87)
- [animator.js:24-68](file://companion/src/renderer/animator.js#L24-L68)
- [pose.js:110-189](file://companion/src/renderer/pose.js#L110-L189)
- [character.js:169-179](file://companion/src/renderer/character.js#L169-L179)

## Detailed Component Analysis

### Animator Class
The Animator plays the state provided by the state controller and never decides it. It:
- Crossfades between previous and new procedural poses using an ease function and a fixed fade duration.
- Optionally plays a model clip when available, fading out the old action and fading in the new one.
- Updates the mixer delta time each frame while motion is active.
- Smoothly adjusts facing direction during walking.
- Applies the final pose to the character, including whether a clip is active.

Key behaviors:
- Transition timing: uses FADE_SECONDS and an ease curve to compute interpolation factor k.
- Clip handling: resolves clip names via mapClips and resolveClip; fades actions in/out.
- Frame adaptation: calls mixer.update(dt) only when amplitude > 0 and a mixer exists.

```mermaid
flowchart TD
Start(["update(anim, t, direction, amp)"]) --> StateChanged{"anim !== state?"}
StateChanged --> |Yes| SetFrom["from = lastPose<br/>state = anim<br/>changedAt = t<br/>playClip(anim)"]
StateChanged --> |No| ComputeTarget["target = poseFor(anim, t, amp)"]
SetFrom --> ComputeTarget
ComputeTarget --> EaseK["k = ease(min(1, (t - changedAt)/FADE_SECONDS)) if amp > 0 and from"]
EaseK --> Blend["pose = blendPose(from || target, target, k)"]
Blend --> Facing["wantFacing = (anim === 'WALK') ? direction * 0.6 : 0<br/>smooth facing toward wantFacing"]
Facing --> MixerUpdate{"mixer && amp > 0?"}
MixerUpdate --> |Yes| UpdateMixer["dt = min(0.1, max(0, t - lastTime))<br/>mixer.update(dt)"]
MixerUpdate --> |No| ApplyPose
UpdateMixer --> ApplyPose["character.applyPose(pose, facing, !!action, anim)"]
ApplyPose --> End(["lastPose = pose<br/>lastTime = t"])
```

**Diagram sources**
- [animator.js:11-68](file://companion/src/renderer/animator.js#L11-L68)

**Section sources**
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)

### Pose System
The pose system provides:
- poseFor(state, t, amp): returns a numeric pose object for a given state and time, scaled by amplitude.
- blendPose(a, b, k): linear interpolation between two poses.
- lightFor(state): glow color and intensity per state.
- mapClips(names): matches model clip names to states by keywords.
- resolveClip(map, state): fallback chain to ensure a valid clip even if some are missing.

Pose fields include body vertical offset, squash, tilt, head rotation, arm angles, leg swing, eye openness, laptop visibility, and mood markers like think, alert, sleep.

```mermaid
classDiagram
class PoseSystem {
+poseFor(state, t, amp) Object
+blendPose(a, b, k) Object
+lightFor(state) Object
+mapClips(names) Map
+resolveClip(map, state) String
}
class States {
+IDLE(t,a)
+WALK(t,a)
+THINKING(t,a)
+WORKING(t,a)
+TYPING(t,a)
+WAITING(t,a)
+SUCCESS(t,a)
+ERROR(t,a)
+NEEDS_INPUT(t,a)
+SLEEPING(t,a)
}
PoseSystem --> States : "uses"
```

**Diagram sources**
- [pose.js:16-189](file://companion/src/renderer/pose.js#L16-L189)

**Section sources**
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)

### Character Abstraction
The character abstraction exposes a uniform interface:
- root: Three.js group containing the rig/model.
- kind: 'default' or 'model'.
- clips: array of model animations (if any).
- mixer: AnimationMixer when clips exist.
- applyPose(pose, facing, clipActive, state): applies procedural pose and part motion.
- dispose(): releases resources.

Default character builds simple geometry and maps pose fields to rotations, scales, and visibility. Model character loads GLB, centers and scales it, optionally rigs named parts, and applies pose only when not playing a clip.

```mermaid
classDiagram
class Character {
+root Group
+kind string
+clips Array
+mixer AnimationMixer
+applyPose(pose, facing, clipActive, state) void
+dispose() void
}
class DefaultCharacter {
+applyPose(p, facing) void
}
class ModelCharacter {
+hasSkeleton boolean
+hasParts boolean
+applyPose(p, facing, clipActive, state) void
}
Character <|.. DefaultCharacter
Character <|.. ModelCharacter
```

**Diagram sources**
- [character.js:46-182](file://companion/src/renderer/character.js#L46-L182)

**Section sources**
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)

### App Loop and Frame Rate Adaptation
The app loop:
- Chooses the current animation: WALK when walking is enabled and state is IDLE, otherwise the state controller’s anim.
- Computes targetFps based on amplitude and state: 0 when amplitude is off, 12 for SLEEPING, 30 for IDLE/WAITING, 60 otherwise.
- Draws once when fps is 0, otherwise throttles frames and calls animator.update with time, direction, and amplitude.

```mermaid
flowchart TD
Start(["draw(now)"]) --> Visible{"visible && animator?"}
Visible --> |No| Exit(["return"])
Visible --> |Yes| CurrentAnim["anim = currentAnim()"]
CurrentAnim --> TargetFps["fps = targetFps(anim)"]
TargetFps --> Zero{"fps === 0?"}
Zero --> |Yes| DrawOnce["animator.update(anim, 0, direction, 0)<br/>scene.render()"]
Zero --> |No| Throttle{"now - lastDraw >= 1000/fps - 2?"}
Throttle --> |Yes| Update["animator.update(anim, now/1000, direction, amplitude)<br/>scene.render()<br/>lastDraw = now"]
Throttle --> |No| NextFrame["requestAnimationFrame(draw)"]
DrawOnce --> NextFrame
NextFrame --> Exit
```

**Diagram sources**
- [app.js:37-87](file://companion/src/renderer/app.js#L37-L87)

**Section sources**
- [app.js:37-87](file://companion/src/renderer/app.js#L37-L87)

### State Controller Integration
The state controller:
- Normalizes incoming events and deduplicates them.
- Tracks tasks, their states, activities, messages, and timestamps.
- Enforces rules for success/error transients, multi-task priority, and sleeping after idle.
- Emits a view object with anim, label, connected, message, task, and otherTasks.

```mermaid
sequenceDiagram
participant AE as "AgentEventSource"
participant SC as "CompanionStateController"
participant APP as "App Loop"
AE->>SC : handle(normalized event)
SC->>SC : remember(key), start/update/complete/fail/finish
SC->>SC : view() -> anim, label, connected, message, task
SC-->>APP : onChange(view)
APP->>APP : currentAnim(), targetFps()
```

**Diagram sources**
- [agent-events.js:101-158](file://companion/src/main/agent-events.js#L101-L158)
- [state-controller.js:61-228](file://companion/src/main/state-controller.js#L61-L228)
- [app.js:37-87](file://companion/src/renderer/app.js#L37-L87)

**Section sources**
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)

## Dependency Analysis
High-level dependencies:
- app.js depends on Animator and Scene.
- Animator depends on Pose System and Character.
- State Controller depends on shared events normalization.
- Agent Event Source depends on filesystem and shared events normalization.

```mermaid
graph LR
APP["app.js"] --> AN["animator.js"]
APP --> SCENE["scene.js"]
AN --> POSE["pose.js"]
AN --> CHAR["character.js"]
SC["state-controller.js"] --> EV["events.js"]
AE["agent-events.js"] --> EV
AE --> FS["filesystem"]
```

**Diagram sources**
- [app.js:37-87](file://companion/src/renderer/app.js#L37-L87)
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)

**Section sources**
- [animator.js:1-69](file://companion/src/renderer/animator.js#L1-L69)
- [pose.js:1-189](file://companion/src/renderer/pose.js#L1-L189)
- [character.js:1-182](file://companion/src/renderer/character.js#L1-L182)
- [app.js:37-87](file://companion/src/renderer/app.js#L37-L87)
- [state-controller.js:1-228](file://companion/src/main/state-controller.js#L1-L228)
- [events.js:1-56](file://companion/src/shared/events.js#L1-L56)
- [agent-events.js:1-158](file://companion/src/main/agent-events.js#L1-L158)

## Performance Considerations
- Frame rate adaptation: targetFps reduces draws for low-motion states and disables drawing entirely when amplitude is off.
- Mixer updates: dt is clamped to avoid large jumps and only updated when motion is active.
- Crossfade cost: short fade duration minimizes transition overhead.
- Pose computation: procedural poses are lightweight math operations without Three.js dependencies.
- Clip fallback: ensures no dead frames when model clips are missing by falling back to related states and IDLE.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and checks:
- No animation: verify amplitude is non-zero and the state controller emits a valid anim.
- Stuttering transitions: ensure FADE_SECONDS is appropriate and that from is set before blending.
- Missing model clips: check mapClips and resolveClip fallbacks; confirm clip names match keywords.
- Facing direction not updating: confirm anim is WALK and direction is passed correctly.
- Sleep state not triggering: ensure lastActivityAt is updated and sleepAfterMs threshold is reached.

**Section sources**
- [animator.js:24-68](file://companion/src/renderer/animator.js#L24-L68)
- [pose.js:140-189](file://companion/src/renderer/pose.js#L140-L189)
- [state-controller.js:175-228](file://companion/src/main/state-controller.js#L175-L228)
- [app.js:62-87](file://companion/src/renderer/app.js#L62-L87)

## Conclusion
The animation controller combines a robust state machine in the main process with a flexible, procedural pose system in the renderer. Animator handles smooth transitions, optional model clips, and frame-rate adaptation, while the pose system defines expressive gestures and lighting cues. Together they provide responsive, efficient character animation that reflects real-time agent activity.

[No sources needed since this section summarizes without analyzing specific files]