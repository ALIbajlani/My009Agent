# Characters

## MySubAgent_CuteBot_Animated.glb — the main character

The default character: a white, friendly robot with a dark face screen that shows the state with its own expressions.

- **Clips:** `Idle`, `Stand`, `Walk`, `Think`, `Turn`, `Jump`, `Busy`, `Surprised`. The companion plays them through the state mapping in `src/renderer/pose.js`: Idle for rest, Walk, Think, Busy for working and typing, Jump for success, Surprised when it needs you.
- **Faces:** each clip switches the expression (`FACE_Happy`, `FACE_Think`, and so on) itself.
- **States without a clip:** error, waiting and sleeping show Idle and its happy face. The bubbles (!, ✓, z z) still show the state.

## BattleDroidAero.glb — the agent 009 character

The file has no animation clips, so `src/renderer/droid-rig.js` moves its parts from the pose:

| Part (node under which the mesh hangs) | Driven by |
|---|---|
| `BODY` | head nod, turn and tilt: tilts while thinking, shakes on an error, nods when asleep |
| `WEAPON`, `WEAPON001` (gun pods) | the arms: the right pod lifts when it needs you, both lift on success |
| `THIGH001`–`THIGH004` (legs) | walking, as diagonal pairs like a trot |
| material `glow` (eye ring and lights) | the state: blue at work, orange when it needs you, green on success, red on error, dim asleep |

The whole model also bobs, leans and squashes with the pose. Keep these mesh names if you edit the model, or only the whole-body motion remains.

## ToonTrooper.glb — second character

No animation clips, so `src/renderer/trooper-rig.js` moves it: the arms hang at rest and move with the pose, the legs step while walking, the **helmet** turns on the neck, and the **visor** (`GLOW`) shows the state colour. It relies on the mesh names `HELMET` and `NECK` and the bones `ARM_L`, `ARM_R`, `LEG_L` and `LEG_R`.

## Other models

Any `.glb` or `.gltf` file in this folder appears in the character menu (right-click the character → **الإعدادات** → **الشخصية**). A model with animation clips plays them, matched to states by name (`CLIP_KEYWORDS` in `src/renderer/pose.js`); a model without clips gets the whole-body motion. Only files in this folder can be chosen; the companion never downloads models. If the chosen file cannot be loaded, a simple shape character is shown and the reason is printed to the console.
