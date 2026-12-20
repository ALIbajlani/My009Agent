'use strict';
// Procedural animation: every state gives a valid pose, and blending moves smoothly between poses.
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'pose.js')).href);
const STATES = ['IDLE', 'WALK', 'THINKING', 'WORKING', 'TYPING', 'WAITING', 'SUCCESS', 'ERROR', 'NEEDS_INPUT', 'SLEEPING'];

module.exports = [
  ['every state gives a pose made of finite numbers, at any time', async () => {
    const { poseFor } = await load();
    for (const s of STATES) {
      for (const t of [0, 0.37, 2.5, 100]) {
        const p = poseFor(s, t, 1);
        Object.keys(p).forEach(k => assert.ok(Number.isFinite(p[k]), s + '.' + k + ' at ' + t));
      }
    }
  }],
  ['unknown states fall back to idle', async () => {
    const { poseFor } = await load();
    assert.deepStrictEqual(poseFor('NOPE', 1, 1), poseFor('IDLE', 1, 1));
  }],
  ['success raises the arms, sleeping closes the eyes', async () => {
    const { poseFor } = await load();
    assert.ok(poseFor('SUCCESS', 0.3, 1).armL < poseFor('IDLE', 0.3, 1).armL, 'arm raised');
    assert.ok(poseFor('SLEEPING', 1, 1).eyeOpen < 0.2, 'eyes closed');
  }],
  ['reduced motion makes movement smaller', async () => {
    const { poseFor } = await load();
    const full = Math.abs(poseFor('WALK', 0.25, 1).legL);
    const reduced = Math.abs(poseFor('WALK', 0.25, 0.3).legL);
    assert.ok(reduced < full);
  }],
  ['blending goes from the first pose to the second', async () => {
    const { poseFor, blendPose } = await load();
    const a = poseFor('IDLE', 1, 1);
    const b = poseFor('SUCCESS', 1, 1);
    assert.deepStrictEqual(blendPose(a, b, 0), a);
    assert.deepStrictEqual(blendPose(a, b, 1), b);
  }],
  ['the glow is blue at work, orange when it needs you, green on success, red on error, dim asleep', async () => {
    const { lightFor } = await load();
    const rgb = c => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
    const idle = lightFor('IDLE');
    const [ir, ig, ib] = rgb(idle.color);
    assert.ok(ib > ir && ib > ig, 'idle is blue');
    assert.strictEqual(lightFor('WORKING').color, idle.color, 'working keeps the blue');
    const [nr, ng, nb] = rgb(lightFor('NEEDS_INPUT').color);
    assert.ok(nr > ng && ng > nb, 'needs-input is orange');
    const [sr, sg, sb] = rgb(lightFor('SUCCESS').color);
    assert.ok(sg > sr && sg > sb, 'success is green');
    const [er, eg, eb] = rgb(lightFor('ERROR').color);
    assert.ok(er > eg && er > eb, 'error is red');
    assert.ok(lightFor('NEEDS_INPUT').intensity > idle.intensity, 'brighter when it needs you');
    assert.ok(lightFor('SLEEPING').intensity < idle.intensity, 'dim when asleep');
    assert.deepStrictEqual(lightFor('NOPE'), idle, 'unknown states use the idle glow');
  }],
  ['the CuteBot clips map to the states: Busy for work, Jump for success, Surprised when it needs you', async () => {
    const { mapClips, resolveClip } = await load();
    const map = mapClips(['Idle', 'Stand', 'Walk', 'Think', 'Turn', 'Jump', 'Busy', 'Surprised']);
    assert.strictEqual(resolveClip(map, 'IDLE'), 'Idle');
    assert.strictEqual(resolveClip(map, 'WALK'), 'Walk');
    assert.strictEqual(resolveClip(map, 'THINKING'), 'Think');
    assert.strictEqual(resolveClip(map, 'WORKING'), 'Busy');
    assert.strictEqual(resolveClip(map, 'TYPING'), 'Busy', 'typing shares the busy clip');
    assert.strictEqual(resolveClip(map, 'SUCCESS'), 'Jump');
    assert.strictEqual(resolveClip(map, 'NEEDS_INPUT'), 'Surprised');
    assert.strictEqual(resolveClip(map, 'ERROR'), 'Idle', 'no error clip: falls back to idle');
  }],
  ['animation clips in a model are matched to states by name', async () => {
    const { mapClips } = await load();
    const map = mapClips(['Armature|Idle_Loop', 'Walking', 'Victory', 'Typing_02', 'Sad']);
    assert.strictEqual(map.IDLE, 'Armature|Idle_Loop');
    assert.strictEqual(map.WALK, 'Walking');
    assert.strictEqual(map.SUCCESS, 'Victory');
    assert.strictEqual(map.TYPING, 'Typing_02');
    assert.strictEqual(map.ERROR, 'Sad');
    assert.strictEqual(map.THINKING, undefined, 'no clip: procedural fallback');
  }],
  ['keywords have a priority, so walking beats running even when Running comes first in the file', async () => {
    const { mapClips } = await load();
    const robot = ['Dance', 'Death', 'Idle', 'Jump', 'No', 'Punch', 'Running', 'Sitting', 'Standing', 'ThumbsUp', 'Walking', 'WalkJump', 'Wave', 'Yes'];
    const map = mapClips(robot);
    assert.strictEqual(map.IDLE, 'Idle');
    assert.strictEqual(map.WALK, 'Walking');
    assert.strictEqual(map.SUCCESS, 'Dance');
    assert.strictEqual(map.ERROR, 'No');
    assert.strictEqual(map.NEEDS_INPUT, 'Wave');
    assert.strictEqual(map.SLEEPING, 'Sitting');
  }],
  ['a state with no clip falls back to a related clip, and finally to idle, so a model never freezes', async () => {
    const { mapClips, resolveClip } = await load();
    const map = mapClips(['Idle', 'Walking', 'Typing']);
    assert.strictEqual(resolveClip(map, 'WALK'), 'Walking');
    assert.strictEqual(resolveClip(map, 'WORKING'), 'Typing', 'working borrows typing');
    assert.strictEqual(resolveClip(map, 'THINKING'), 'Idle');
    assert.strictEqual(resolveClip(map, 'SUCCESS'), 'Idle');
    assert.strictEqual(resolveClip({}, 'IDLE'), undefined, 'no clips at all: procedural motion');
  }]
];
