// Characters. The companion's character is the battle droid in assets/characters (see its README).
// The simple one below, made of Three.js shapes, is only the fallback when no model file loads.
//
// Every character returns the same shape:
//   { root, kind, clips, mixer, applyPose(pose, facing, clipActive, state), dispose() }
import * as THREE from 'three';
import { createDroidRig } from './droid-rig.js';
import { createTrooperRig } from './trooper-rig.js';

const COLORS = {
  body: 0x6c63ff,
  limb: 0x5a52e0,
  face: 0xf4f3ff,
  eye: 0x1e1b3c,
  cheek: 0xff8fb1,
  antenna: 0xffb547,
  laptop: 0x2b2f3a,
  screen: 0x6ee7f9
};

function material(color, extra) {
  return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.55, metalness: 0.05 }, extra || {}));
}

function mesh(geometry, mat, x, y, z) {
  const m = new THREE.Mesh(geometry, mat);
  m.position.set(x || 0, y || 0, z || 0);
  return m;
}

// A limb that rotates around its top end: the pivot sits at the joint, the mesh hangs below it.
function limb(geometry, mat, x, y, hang) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  pivot.add(mesh(geometry, mat, 0, -hang, 0));
  return pivot;
}

function disposeTree(root) {
  root.traverse(o => {
    if (o.geometry) { o.geometry.dispose(); }
    if (o.material) { [].concat(o.material).forEach(m => m.dispose()); }
  });
}

export function createDefaultCharacter() {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  const bodyMat = material(COLORS.body);
  const limbMat = material(COLORS.limb);
  const faceMat = material(COLORS.face, { roughness: 0.4 });
  const eyeMat = material(COLORS.eye, { roughness: 0.3 });
  const shineMat = material(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 });

  const legGeo = new THREE.CapsuleGeometry(0.11, 0.2, 4, 12);
  const legL = limb(legGeo, limbMat, -0.19, 0.42, 0.2);
  const legR = limb(legGeo, limbMat, 0.19, 0.42, 0.2);

  const body = mesh(new THREE.CapsuleGeometry(0.42, 0.32, 8, 24), bodyMat, 0, 0.82, 0);
  const belly = mesh(new THREE.SphereGeometry(0.3, 24, 16), faceMat, 0, 0.8, 0.3);
  belly.scale.set(1, 1.1, 0.5);

  const head = new THREE.Group();
  head.position.y = 1.42;
  const skull = mesh(new THREE.SphereGeometry(0.46, 32, 24), bodyMat);
  skull.scale.set(1.08, 0.95, 1);
  const face = mesh(new THREE.SphereGeometry(0.36, 32, 24), faceMat, 0, -0.02, 0.24);
  face.scale.set(1.05, 0.8, 0.55);
  const eyeGeo = new THREE.SphereGeometry(0.07, 16, 12);
  const eyeL = mesh(eyeGeo, eyeMat, -0.13, 0.02, 0.42);
  const eyeR = mesh(eyeGeo, eyeMat, 0.13, 0.02, 0.42);
  const shineGeo = new THREE.SphereGeometry(0.022, 8, 6);
  eyeL.add(mesh(shineGeo, shineMat, 0.025, 0.03, 0.055));
  eyeR.add(mesh(shineGeo, shineMat, 0.025, 0.03, 0.055));
  const cheekMat = material(COLORS.cheek, { roughness: 0.7 });
  const cheekGeo = new THREE.SphereGeometry(0.06, 12, 8);
  const cheekL = mesh(cheekGeo, cheekMat, -0.25, -0.1, 0.36);
  const cheekR = mesh(cheekGeo, cheekMat, 0.25, -0.1, 0.36);
  cheekL.scale.set(1, 0.55, 0.4);
  cheekR.scale.set(1, 0.55, 0.4);
  const stalk = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 8), limbMat, 0, 0.5, 0);
  const antennaMat = material(COLORS.antenna, { emissive: COLORS.antenna, emissiveIntensity: 0.5 });
  const antennaBall = mesh(new THREE.SphereGeometry(0.07, 16, 12), antennaMat, 0, 0.63, 0);
  head.add(skull, face, eyeL, eyeR, cheekL, cheekR, stalk, antennaBall);

  const armGeo = new THREE.CapsuleGeometry(0.085, 0.28, 4, 12);
  const armL = limb(armGeo, bodyMat, -0.5, 1.02, 0.2);
  const armR = limb(armGeo, bodyMat, 0.5, 1.02, 0.2);

  // A small laptop in front of the character, shown while it types.
  const laptop = new THREE.Group();
  laptop.position.set(0, 0.6, 0.6);
  const laptopMat = material(COLORS.laptop, { roughness: 0.4, metalness: 0.3 });
  laptop.add(mesh(new THREE.BoxGeometry(0.62, 0.04, 0.36), laptopMat));
  const lid = new THREE.Group();
  lid.position.set(0, 0.02, -0.17);
  lid.rotation.x = -0.35;
  lid.add(mesh(new THREE.BoxGeometry(0.62, 0.38, 0.03), laptopMat, 0, 0.19, 0));
  const screenMat = material(COLORS.screen, { emissive: COLORS.screen, emissiveIntensity: 0.8 });
  lid.add(mesh(new THREE.PlaneGeometry(0.54, 0.3), screenMat, 0, 0.19, 0.017));
  laptop.add(lid);
  laptop.visible = false;

  rig.add(legL, legR, body, belly, head, armL, armR, laptop);

  return {
    root,
    kind: 'default',
    clips: [],
    mixer: null,
    applyPose(p, facing) {
      root.rotation.y = facing;
      rig.position.y = p.bodyY;
      rig.rotation.z = p.bodyTilt;
      body.scale.set(1, p.squash, 1);
      head.rotation.set(p.headNod, p.headTurn, p.headTilt);
      armL.rotation.z = p.armL;
      armR.rotation.z = p.armR;
      legL.rotation.x = p.legL;
      legR.rotation.x = p.legR;
      const eye = Math.max(0.08, p.eyeOpen);
      eyeL.scale.y = eye;
      eyeR.scale.y = eye;
      laptop.visible = p.laptop > 0.5;
      antennaMat.emissiveIntensity = p.alert > 0.5 ? 1.4 : (p.think > 0.5 ? 1 : 0.5);
    },
    dispose() { disposeTree(root); }
  };
}

// Loads a GLB or glTF model: 1.9 units tall, feet on the ground, centred. A model wider than the
// window shows is scaled down to fit instead.
export async function loadModelCharacter(url) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;

  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  model.scale.setScalar(Math.min(1.9 / (size.y || 1), 2.4 / (size.x || 1)));
  box.setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= box.min.y;

  const root = new THREE.Group();
  const rig = new THREE.Group();
  rig.add(model);
  root.add(rig);

  let skinned = false;
  model.traverse(o => { if (o.isSkinnedMesh) { skinned = true; } });
  const clips = gltf.animations || [];
  // A model with no clips but with a known set of named parts is moved part by part.
  const parts = clips.length ? null : (createDroidRig(model) || createTrooperRig(model));

  return {
    root,
    kind: 'model',
    clips,
    hasSkeleton: skinned,
    hasParts: !!parts,
    mixer: clips.length ? new THREE.AnimationMixer(model) : null,
    // When a clip plays for the state, only the facing is applied; otherwise the whole model
    // gets the simple procedural motion (bob, lean, squash), plus the part motion if it has parts.
    applyPose(p, facing, clipActive, state) {
      root.rotation.y = facing;
      rig.position.y = clipActive ? 0 : p.bodyY;
      rig.rotation.z = clipActive ? 0 : p.bodyTilt;
      rig.scale.y = clipActive ? 1 : p.squash;
      if (parts) { parts.apply(p, state); }
    },
    dispose() {
      if (this.mixer) { this.mixer.stopAllAction(); }
      disposeTree(root);
    }
  };
}
