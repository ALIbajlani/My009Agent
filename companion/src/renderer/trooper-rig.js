// Drives the toon trooper (assets/characters/ToonTrooper.glb). The source model is rigid parts in a
// T-pose; the export tool (--trooper-bones) adds two arm bones, ARM_L and ARM_R, at the shoulders and
// binds the arms and sleeves to them. Here the arms hang down at rest and follow the pose, the helmet
// turns on the neck, and the visor glows with the state. A model without a HELMET and a NECK gets no
// rig; one without the arm bones keeps just the helmet and the glow.
import * as THREE from 'three';
import { joint, createGlow } from './droid-rig.js';

const ARM_DOWN = 1.4;   // radians below the horizontal when the arm hangs (a little out from the body)
const ARM_SWING = 0.9;  // arm movement per radian of the pose's arm angle
const ARM_MAX = 1.55;   // never past straight down
const REST_ARM = 0.15;  // the pose's hanging-arm angle (mirrored for the right arm)
const STRIDE = 1.1;     // leg swing per radian of the pose's leg angle
const ARM_STRIDE = 0.9; // arms swing against the legs, a little less

// Angle below the horizontal for an arm, from the pose: negative values raise it above the shoulder.
function below(delta) {
  return Math.max(-1.7, Math.min(ARM_MAX, ARM_DOWN + delta * ARM_SWING));
}

export function createTrooperRig(root) {
  const helmet = root.getObjectByName('HELMET');
  if (!helmet || !root.getObjectByName('NECK') || !helmet.parent) { return null; }
  root.updateWorldMatrix(true, true);

  // A pivot at the base of the helmet, in the middle: the neck.
  const box = new THREE.Box3().setFromObject(helmet);
  const pivot = new THREE.Group();
  pivot.name = 'HELMET_PIVOT';
  helmet.parent.add(pivot);
  pivot.position.copy(helmet.parent.worldToLocal(new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2)));
  pivot.updateWorldMatrix(true, false);
  pivot.attach(helmet);
  root.updateWorldMatrix(true, true);

  const neck = joint(pivot);
  const armL = root.getObjectByName('ARM_L');
  const armR = root.getObjectByName('ARM_R');
  const shoulders = armL && armR ? { l: joint(armL), r: joint(armR) } : null;
  const legL = root.getObjectByName('LEG_L');
  const legR = root.getObjectByName('LEG_R');
  const hips = legL && legR ? { l: joint(legL), r: joint(legR) } : null;
  const glow = createGlow(root, m => m.name === 'GLOW');
  return {
    apply(p, state) {
      neck.set(p.headNod * 0.8, p.headTurn, p.headTilt * 0.8);
      // Walking: each arm swings forward and back against the leg on its side. Other states raise
      // and lower the arms sideways, from the pose.
      const walking = state === 'WALK';
      if (shoulders) {
        // roll around the world Z axis: positive lowers the arm on the left of the screen
        shoulders.l.set(walking ? -p.legL * ARM_STRIDE : 0, 0, below(walking ? 0 : p.armL - REST_ARM));
        shoulders.r.set(walking ? -p.legR * ARM_STRIDE : 0, 0, -below(walking ? 0 : -REST_ARM - p.armR));
      }
      if (hips) {
        hips.l.set(p.legL * STRIDE, 0, 0);
        hips.r.set(p.legR * STRIDE, 0, 0);
      }
      glow.apply(state);
    }
  };
}
