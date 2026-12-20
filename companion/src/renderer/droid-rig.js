// Drives the battle droid (assets/characters/BattleDroidAero.glb). The model has no animation
// clips: its parts are rigid meshes hanging from named nodes. So the pose moves the nodes instead:
// the body nods and turns, the gun pods tilt up, the four legs step, and the glow follows the state.
// A model without these part names gets no rig and keeps the plain whole-body motion.
// joint() and createGlow() are shared with the other rigs (trooper-rig.js).
import * as THREE from 'three';
import { lightFor } from './pose.js';

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const PODS = ['WEAPON', 'WEAPON001'];
const THIGHS = ['THIGH001', 'THIGH002', 'THIGH003', 'THIGH004'];
const REST_ARM = 0.15;   // the pose's hanging-arm angle (mirrored for the right arm); a pod tilts by how far its arm leaves it
const POD_TILT = 0.5;    // pod tilt per radian of arm movement
const POD_MAX = 1.2;     // radians: guns pointing well up
const LEG_SWING = 0.6;   // stubby legs: a fraction of the pose's leg swing
const GLOW_BASE = 0.25;  // emissive strength at light level 0; with GLOW_PER it stays at or below 1,
const GLOW_PER = 0.45;   // because a stronger glow clips to white and the colours stop telling apart
const EASE = 0.15;       // glow change per frame

// The node a part hangs from: in this model the mesh's parent, its bone.
function pivotOf(root, meshName) {
  const mesh = root.getObjectByName(meshName);
  return mesh && mesh.parent && mesh.parent !== root ? mesh.parent : null;
}

function worldCenter(root, meshName) {
  return new THREE.Box3().setFromObject(root.getObjectByName(meshName)).getCenter(new THREE.Vector3());
}

// A joint turns its node around world axes, starting from the node's own rest rotation, so the
// bone orientations the model came with do not matter.
export function joint(node) {
  const parentWorld = node.parent.getWorldQuaternion(new THREE.Quaternion());
  const toParent = parentWorld.clone().invert();
  const rest = node.quaternion.clone();
  const delta = new THREE.Quaternion();
  const step = new THREE.Quaternion();
  return {
    // pitch around X (positive: the front goes down), yaw around Y, roll around Z
    set(pitch, yaw, roll) {
      delta.setFromAxisAngle(Y, yaw);
      delta.multiply(step.setFromAxisAngle(X, pitch));
      delta.multiply(step.setFromAxisAngle(Z, roll));
      // the world-space turn expressed in the parent's space: P⁻¹ · D · P, then the rest pose
      step.copy(toParent).multiply(delta).multiply(parentWorld);
      node.quaternion.copy(step).multiply(rest);
    }
  };
}

// Eases the emissive materials picked by isGlow to the colour of the state. They show only their
// own light: a black, matt base, so no reflection or base colour mixes into it.
export function createGlow(root, isGlow) {
  const glows = [];
  root.traverse(o => {
    if (!o.isMesh) { return; }
    [].concat(o.material).forEach(m => { if (isGlow(m) && m.emissive && glows.indexOf(m) === -1) { glows.push(m); } });
  });
  glows.forEach(m => { m.color.setHex(0x000000); m.roughness = 1; m.metalness = 0; });
  const target = new THREE.Color();
  return {
    apply(state) {
      const light = lightFor(state);
      target.setHex(light.color);
      glows.forEach(m => {
        m.emissive.lerp(target, EASE);
        m.emissiveIntensity += (GLOW_BASE + light.intensity * GLOW_PER - m.emissiveIntensity) * EASE;
      });
    }
  };
}

function lift(arm, rest) {
  return Math.min(POD_MAX, Math.abs(arm - rest) * POD_TILT);
}

export function createDroidRig(root) {
  const body = pivotOf(root, 'BODY');
  if (!body || PODS.some(n => !pivotOf(root, n)) || THIGHS.some(n => !pivotOf(root, n))) { return null; }
  root.updateWorldMatrix(true, true);

  const bodyJoint = joint(body);
  // Pods by where they are on screen: the viewer's left one follows the pose's left arm.
  const pods = PODS.map(n => ({ node: pivotOf(root, n), x: worldCenter(root, n).x })).sort((a, b) => a.x - b.x);
  const podL = joint(pods[0].node);
  const podR = joint(pods[1].node);
  // Legs step as diagonal pairs, like a trot: front-left with back-right, front-right with back-left.
  const legs = THIGHS.map(n => {
    const c = worldCenter(root, n);
    return { joint: joint(pivotOf(root, n)), left: c.x * c.z < 0 };
  });
  const glow = createGlow(root, m => m.name === 'glow');

  return {
    apply(p, state) {
      bodyJoint.set(p.headNod * 0.8, p.headTurn, p.headTilt * 0.8);
      podL.set(-lift(p.armL, REST_ARM), 0, 0);
      podR.set(-lift(p.armR, -REST_ARM), 0, 0);
      legs.forEach(l => l.joint.set((l.left ? p.legL : p.legR) * LEG_SWING, 0, 0));
      glow.apply(state);
    }
  };
}
