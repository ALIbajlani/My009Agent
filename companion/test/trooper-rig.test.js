'use strict';
// The toon trooper is rigid parts with no bones, in a T-pose. Its helmet turns on the neck and its
// visor glows with the state; everything else moves with the whole body.
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');

const renderer = f => pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', f)).href;
const load = () => import(renderer('trooper-rig.js'));
const loadPose = () => import(renderer('pose.js'));
const three = () => import('three');

async function fakeTrooper() {
  const THREE = await three();
  const root = new THREE.Group();
  const part = (name, y, h, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, h, 0.4), mat || new THREE.MeshStandardMaterial({ name: 'color' }));
    m.name = name;
    m.position.y = y;
    root.add(m);
    return m;
  };
  const glow = new THREE.MeshStandardMaterial({ name: 'GLOW', emissive: 0x0002cc, emissiveIntensity: 1 });
  part('NECK', 1.2, 0.3);
  const helmet = part('HELMET', 1.7, 0.8, [glow, new THREE.MeshStandardMaterial({ name: 'color' })]);
  part('CHEST', 0.8, 0.8);
  // The exported arm bones: a bone at each shoulder, with a hand hanging out sideways at rest (T-pose).
  const bone = (name, x) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, 1.5, 0);
    const hand = new THREE.Object3D();
    hand.name = name + '_hand';
    hand.position.set(x > 0 ? 1 : -1, 0, 0);
    b.add(hand);
    root.add(b);
  };
  // Leg bones at the hips, with a foot hanging straight down.
  const leg = (name, x) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, 0.9, 0);
    const foot = new THREE.Object3D();
    foot.name = name + '_hand';
    foot.position.set(0, -0.8, 0);
    b.add(foot);
    root.add(b);
  };
  leg('LEG_L', -0.15);
  leg('LEG_R', 0.15);
  bone('ARM_L', -0.3);
  bone('ARM_R', 0.3);
  root.updateWorldMatrix(true, true);
  return { THREE, root, helmet, glow };
}

const handPos = (THREE, root, name) => root.getObjectByName(name + '_hand').getWorldPosition(new THREE.Vector3());

module.exports = [
  ['a model without a helmet and neck gets no trooper rig', async () => {
    const { createTrooperRig } = await load();
    const THREE = await three();
    assert.strictEqual(createTrooperRig(new THREE.Group()), null);
  }],
  ['the helmet turns on the neck: its base stays put while the top moves', async () => {
    const { createTrooperRig } = await load();
    const { poseFor } = await loadPose();
    const { THREE, root, helmet } = await fakeTrooper();
    const rig = createTrooperRig(root);
    const base = () => new THREE.Box3().setFromObject(helmet).min.y;
    const topX = () => new THREE.Box3().setFromObject(helmet).getCenter(new THREE.Vector3()).x;
    const baseBefore = base();
    const xBefore = topX();
    rig.apply(poseFor('THINKING', 0, 1), 'THINKING'); // the head tilts sideways while thinking
    root.updateWorldMatrix(true, true);
    assert.ok(Math.abs(topX() - xBefore) > 0.02, 'the helmet leans');
    assert.ok(Math.abs(base() - baseBefore) < 0.2, 'it pivots on the neck, it does not fly off');
  }],
  ['the visor glow eases to the colour of the state', async () => {
    const { createTrooperRig } = await load();
    const { poseFor, lightFor } = await loadPose();
    const { root, glow } = await fakeTrooper();
    const rig = createTrooperRig(root);
    for (let i = 0; i < 60; i++) { rig.apply(poseFor('ERROR', i / 60, 1), 'ERROR'); }
    assert.ok(glow.emissive.r > glow.emissive.g && glow.emissive.r > glow.emissive.b, 'red on error');
    assert.ok(Math.abs(glow.emissive.getHex() - lightFor('ERROR').color) < 0x030303, 'settled on the error colour');
  }]
,
  ['both arms hang down at rest, and swing up when it needs you', async () => {
    const { createTrooperRig } = await load();
    const { poseFor } = await loadPose();
    const { THREE, root } = await fakeTrooper();
    root.updateWorldMatrix(true, true);
    const shoulderY = 1.5;
    const rig = createTrooperRig(root);
    rig.apply(poseFor('IDLE', 0, 0), 'IDLE');
    root.updateWorldMatrix(true, true);
    ['ARM_L', 'ARM_R'].forEach(n => assert.ok(handPos(THREE, root, n).y < shoulderY - 0.7, n + ' hangs down, y=' + handPos(THREE, root, n).y.toFixed(2)));
    const left = handPos(THREE, root, 'ARM_L');
    assert.ok(left.x < -0.3 && left.x > -0.6, 'the hand stays beside the body, x=' + left.x.toFixed(2));
    rig.apply(poseFor('NEEDS_INPUT', 0.2, 1), 'NEEDS_INPUT');
    root.updateWorldMatrix(true, true);
    assert.ok(handPos(THREE, root, 'ARM_R').y > shoulderY, 'the waving arm is above the shoulder, y=' + handPos(THREE, root, 'ARM_R').y.toFixed(2));
  }],
  ['walking swings each arm opposite to the leg on its side, and the legs step in turn', async () => {
    const { createTrooperRig } = await load();
    const { poseFor } = await loadPose();
    const { THREE, root } = await fakeTrooper();
    const rig = createTrooperRig(root);
    rig.apply(poseFor('WALK', Math.PI / 16, 1), 'WALK'); // sin(t * 8) = 1: full stride
    root.updateWorldMatrix(true, true);
    const z = n => handPos(THREE, root, n).z;
    assert.ok(Math.abs(z('LEG_L')) > 0.1 && Math.abs(z('LEG_R')) > 0.1, 'both legs swing');
    assert.ok(Math.sign(z('LEG_L')) !== Math.sign(z('LEG_R')), 'the legs step in turn, not together');
    assert.ok(Math.abs(z('ARM_L')) > 0.1 && Math.abs(z('ARM_R')) > 0.1, 'both arms swing forward and back');
    assert.ok(Math.sign(z('ARM_L')) !== Math.sign(z('ARM_R')), 'the arms swing in turn, not together');
    assert.ok(Math.sign(z('ARM_L')) !== Math.sign(z('LEG_L')), 'each arm swings against the leg on its side');
    // while walking the arms stay down: they do not rise sideways
    assert.ok(handPos(THREE, root, 'ARM_L').y < 1.5 - 0.6 && handPos(THREE, root, 'ARM_R').y < 1.5 - 0.6, 'arms stay down');
  }],
  ['a model with no arm bones still gets the helmet rig', async () => {
    const { createTrooperRig } = await load();
    const { root } = await fakeTrooper();
    root.remove(root.getObjectByName('ARM_L'), root.getObjectByName('ARM_R'));
    assert.ok(createTrooperRig(root), 'rig found');
  }]
];
