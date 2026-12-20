'use strict';
// The battle droid has no animation clips, so its named parts are moved by the pose instead:
// the body nods and turns, the gun pods tilt up, the four legs step, and the glow follows the state.
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');

const renderer = f => pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', f)).href;
const load = () => import(renderer('droid-rig.js'));
const loadPose = () => import(renderer('pose.js'));
const three = () => import('three');

// The same node names and layout as BattleDroidAero.glb: rigid meshes under bones, bones with
// their own rest rotations (Blender style), and the whole model turned to face the camera.
async function fakeDroid() {
  const THREE = await three();
  // Part pivots carry a Blender-style rest rotation; the chain above them does not, so positions
  // stay readable: x to the model's right, z to its front.
  const node = (name, parent, x, y, z, pivot) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x || 0, y || 0, z || 0);
    if (pivot) { o.rotation.x = -Math.PI / 2; }
    parent.add(o);
    return o;
  };
  const meshUnder = (name, parent, materials) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), materials);
    m.name = name;
    parent.add(m);
    return m;
  };
  const root = new THREE.Group();
  const armature = node('Armature', root);
  const bone001 = node('Bone001', armature, 0, 2, 0);
  const body = node('Bone', bone001, 0, 0, 0, true);
  const glow = new THREE.MeshStandardMaterial({ name: 'glow', emissive: 0x3b2cff, emissiveIntensity: 1.6 });
  meshUnder('BODY', body, [glow, new THREE.MeshStandardMaterial({ name: 'body' })]);
  meshUnder('WEAPON', node('Bone004', body, 1.8, 0, 0, true), new THREE.MeshStandardMaterial({ name: 'metal' }));
  meshUnder('WEAPON001', node('Bone003', body, -1.8, 0, 0, true), new THREE.MeshStandardMaterial({ name: 'metal' }));
  const hip = node('Bone002', bone001);
  meshUnder('THIGH001', node('Bone005', hip, -0.7, 0, 0.4, true), new THREE.MeshStandardMaterial({ name: 'body' }));
  meshUnder('THIGH002', node('Bone009', hip, 0.7, 0, 0.4, true), new THREE.MeshStandardMaterial({ name: 'body' }));
  meshUnder('THIGH003', node('Bone011', hip, 0.7, 0, -0.4, true), new THREE.MeshStandardMaterial({ name: 'body' }));
  meshUnder('THIGH004', node('Bone007', hip, -0.7, 0, -0.4, true), new THREE.MeshStandardMaterial({ name: 'body' }));
  root.rotation.y = Math.PI;
  root.updateWorldMatrix(true, true);
  return { THREE, root, glow };
}

// How a node's world orientation changed: the direction a world +Z (towards the viewer) arrow
// attached to it at rest points now.
function forwardNow(THREE, node, restWorld) {
  const now = node.getWorldQuaternion(new THREE.Quaternion());
  const delta = now.multiply(restWorld.clone().invert());
  return new THREE.Vector3(0, 0, 1).applyQuaternion(delta);
}

function worldRest(THREE, root, names) {
  const out = {};
  names.forEach(n => { out[n] = root.getObjectByName(n).parent.getWorldQuaternion(new THREE.Quaternion()); });
  return out;
}

module.exports = [
  ['a model without the droid parts gets no rig', async () => {
    const { createDroidRig } = await load();
    const THREE = await three();
    assert.strictEqual(createDroidRig(new THREE.Group()), null);
  }],
  ['at rest every part keeps its own orientation', async () => {
    const { createDroidRig } = await load();
    const { poseFor } = await loadPose();
    const { THREE, root } = await fakeDroid();
    const rest = worldRest(THREE, root, ['BODY', 'WEAPON', 'WEAPON001', 'THIGH001']);
    const rig = createDroidRig(root);
    assert.ok(rig, 'rig found');
    rig.apply(poseFor('IDLE', 0, 0), 'IDLE');
    root.updateWorldMatrix(true, true);
    Object.keys(rest).forEach(n => {
      const now = root.getObjectByName(n).parent.getWorldQuaternion(new THREE.Quaternion());
      assert.ok(now.angleTo(rest[n]) < 1e-6, n + ' unchanged at rest');
    });
  }],
  ['when it needs you, the gun pod on the viewer\'s right tilts up and the left one stays', async () => {
    const { createDroidRig } = await load();
    const { poseFor } = await loadPose();
    const { THREE, root } = await fakeDroid();
    const rest = worldRest(THREE, root, ['WEAPON', 'WEAPON001']);
    const rig = createDroidRig(root);
    rig.apply(poseFor('NEEDS_INPUT', 0.2, 1), 'NEEDS_INPUT');
    root.updateWorldMatrix(true, true);
    // After the 180° turn, WEAPON (model +X) is on the viewer's left and WEAPON001 on the right.
    const right = forwardNow(THREE, root.getObjectByName('WEAPON001').parent, rest.WEAPON001);
    const left = forwardNow(THREE, root.getObjectByName('WEAPON').parent, rest.WEAPON);
    assert.ok(right.y > 0.3, 'right pod points up, y=' + right.y.toFixed(2));
    assert.ok(Math.abs(left.y) < 1e-6, 'left pod at rest');
  }],
  ['walking moves the legs as diagonal pairs', async () => {
    const { createDroidRig } = await load();
    const { poseFor } = await loadPose();
    const { THREE, root } = await fakeDroid();
    const names = ['THIGH001', 'THIGH002', 'THIGH003', 'THIGH004'];
    const rest = worldRest(THREE, root, names);
    const rig = createDroidRig(root);
    rig.apply(poseFor('WALK', Math.PI / 16, 1), 'WALK'); // sin(t * 8) = 1: full stride
    root.updateWorldMatrix(true, true);
    const swing = {};
    names.forEach(n => { swing[n] = forwardNow(THREE, root.getObjectByName(n).parent, rest[n]).y; });
    names.forEach(n => assert.ok(Math.abs(swing[n]) > 0.1, n + ' swings'));
    // After the turn THIGH001 is back right and THIGH003 front left: a diagonal pair, as in a trot.
    assert.ok(Math.sign(swing.THIGH001) === Math.sign(swing.THIGH003), 'diagonal pair together');
    assert.ok(Math.sign(swing.THIGH001) !== Math.sign(swing.THIGH002), 'opposite to the other pair');
    assert.ok(Math.sign(swing.THIGH002) === Math.sign(swing.THIGH004), 'other diagonal pair together');
  }],
  ['an error shakes the body; thinking tilts it', async () => {
    const { createDroidRig } = await load();
    const { poseFor } = await loadPose();
    const { THREE, root } = await fakeDroid();
    const rest = worldRest(THREE, root, ['BODY']);
    const rig = createDroidRig(root);
    rig.apply(poseFor('ERROR', 0.15, 1), 'ERROR'); // headTurn = 0.35 * sin(1.5)
    root.updateWorldMatrix(true, true);
    const shaken = forwardNow(THREE, root.getObjectByName('BODY').parent, rest.BODY);
    assert.ok(Math.abs(shaken.x) > 0.1, 'turned sideways, x=' + shaken.x.toFixed(2));
    rig.apply(poseFor('THINKING', 0, 1), 'THINKING');
    root.updateWorldMatrix(true, true);
    const body = root.getObjectByName('BODY').parent.getWorldQuaternion(new THREE.Quaternion());
    assert.ok(body.angleTo(rest.BODY) > 0.1, 'tilted while thinking');
  }],
  ['the glow eases to the colour of the state', async () => {
    const { createDroidRig } = await load();
    const { poseFor, lightFor } = await loadPose();
    const { root, glow } = await fakeDroid();
    const rig = createDroidRig(root);
    for (let i = 0; i < 60; i++) { rig.apply(poseFor('SUCCESS', i / 60, 1), 'SUCCESS'); }
    assert.ok(glow.emissive.g > glow.emissive.r && glow.emissive.g > glow.emissive.b, 'green after success');
    assert.ok(Math.abs(glow.emissive.getHex() - lightFor('SUCCESS').color) < 0x030303, 'settled on the success colour');
    for (let i = 0; i < 60; i++) { rig.apply(poseFor('SLEEPING', i / 60, 1), 'SLEEPING'); }
    assert.ok(glow.emissiveIntensity < 0.6, 'dim asleep, got ' + glow.emissiveIntensity.toFixed(2));
  }]
];
