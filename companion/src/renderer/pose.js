// Procedural animation for the built-in character, with no Three.js dependency so it can be tested.
//
// poseFor(state, t, amp) returns the pose for an animation state at time t (seconds).
// amp scales the moving parts: 1 for full motion, smaller for reduced motion, 0 for none.
//
// Pose fields (all numbers):
//   bodyY    vertical offset of the whole body       squash   vertical scale of the body
//   bodyTilt sideways lean (radians)                  headTilt head roll    headNod head pitch
//   headTurn head yaw (shaking the head)
//   armL     left arm angle: 0.15 hangs down, negative values raise it
//   armR     right arm angle: mirrored, positive values raise it
//   legL     legR  leg swing (radians)
//   eyeOpen  1 open, 0 closed
//   laptop   1 shows the small laptop                 think, alert, sleep  1 shows that mark

const BASE = Object.freeze({
  bodyY: 0, squash: 1, bodyTilt: 0,
  headTilt: 0, headNod: 0, headTurn: 0,
  armL: 0.15, armR: -0.15, legL: 0, legR: 0,
  eyeOpen: 1, laptop: 0, think: 0, alert: 0, sleep: 0
});

// Eyes close for a moment every few seconds.
function blink(t) {
  const phase = t % 3.7;
  return phase < 0.12 ? 0.1 : 1;
}

const POSES = {
  IDLE: (t, a) => ({
    bodyY: 0.02 * Math.sin(t * 2) * a,
    squash: 1 + 0.015 * Math.sin(t * 2) * a,
    headTilt: 0.06 * Math.sin(t * 0.7) * a,
    eyeOpen: blink(t)
  }),
  WALK: (t, a) => ({
    bodyY: 0.05 * Math.abs(Math.sin(t * 8)) * a,
    bodyTilt: 0.04 * Math.sin(t * 8) * a,
    legL: 0.6 * Math.sin(t * 8) * a,
    legR: -0.6 * Math.sin(t * 8) * a,
    armL: 0.15 - 0.45 * Math.sin(t * 8) * a,
    armR: -0.15 - 0.45 * Math.sin(t * 8) * a,
    eyeOpen: blink(t)
  }),
  THINKING: (t, a) => ({
    headTilt: 0.22 + 0.05 * Math.sin(t * 1.5) * a,
    headNod: -0.1,
    armR: 1.7 + 0.08 * Math.sin(t * 2) * a,
    bodyY: 0.015 * Math.sin(t * 1.5) * a,
    eyeOpen: 0.75,
    think: 1
  }),
  WORKING: (t, a) => ({
    headNod: 0.18,
    bodyY: 0.02 * Math.abs(Math.sin(t * 6)) * a,
    armL: 0.7 + 0.3 * Math.sin(t * 9) * a,
    armR: -0.7 - 0.3 * Math.sin(t * 9 + 1.3) * a,
    bodyTilt: 0.05 * Math.sin(t * 3) * a,
    eyeOpen: blink(t)
  }),
  TYPING: (t, a) => ({
    headNod: 0.28,
    armL: 1.0 + 0.12 * Math.sin(t * 20) * a,
    armR: -1.0 - 0.12 * Math.sin(t * 20 + Math.PI) * a,
    bodyY: 0.01 * Math.sin(t * 20) * a,
    laptop: 1,
    eyeOpen: blink(t)
  }),
  WAITING: (t, a) => ({
    legR: 0.25 * Math.max(0, Math.sin(t * 6)) * a,
    headTilt: 0.12 * Math.sin(t * 0.9) * a,
    armL: 0.55,
    armR: -0.55,
    eyeOpen: blink(t)
  }),
  SUCCESS: (t, a) => ({
    bodyY: 0.25 * Math.abs(Math.sin(t * 6)) * a,
    squash: 1 - 0.06 * Math.abs(Math.cos(t * 6)) * a,
    armL: -2.4 - 0.3 * Math.sin(t * 12) * a,
    armR: 2.4 + 0.3 * Math.sin(t * 12) * a,
    eyeOpen: 1
  }),
  ERROR: (t, a) => ({
    headTurn: 0.35 * Math.sin(t * 10) * a,
    headNod: 0.2,
    bodyTilt: 0.08,
    armL: 0.05,
    armR: -0.05,
    eyeOpen: 0.6,
    alert: 1
  }),
  NEEDS_INPUT: (t, a) => ({
    armR: 2.2 + 0.45 * Math.sin(t * 8) * a,
    bodyY: 0.04 * Math.abs(Math.sin(t * 4)) * a,
    headTilt: -0.1,
    eyeOpen: 1,
    alert: 1
  }),
  SLEEPING: (t, a) => ({
    headNod: 0.35,
    bodyY: 0.015 * Math.sin(t * 1.2) * a,
    squash: 1 + 0.02 * Math.sin(t * 1.2) * a,
    armL: 0.1,
    armR: -0.1,
    eyeOpen: 0.05,
    sleep: 1
  })
};

export function poseFor(state, t, amp) {
  const make = POSES[state] || POSES.IDLE;
  const a = typeof amp === 'number' && isFinite(amp) ? amp : 1;
  return Object.assign({}, BASE, make(t, a));
}

// The glow of the character (the droid's eye ring and lights): one colour per situation. Its own
// blue while it idles or works, orange when it needs you, green on success, red on error, dim asleep.
const LIGHTS = {
  IDLE: { color: 0x3b2cff, intensity: 0.9 },
  THINKING: { color: 0x3b2cff, intensity: 1.2 },
  NEEDS_INPUT: { color: 0xffa132, intensity: 1.7 },
  SUCCESS: { color: 0x3ddc84, intensity: 1.6 },
  ERROR: { color: 0xff4b4b, intensity: 1.6 },
  SLEEPING: { color: 0x3b2cff, intensity: 0.2 }
};

export function lightFor(state) {
  return LIGHTS[state] || LIGHTS.IDLE;
}

// Linear blend from pose a to pose b. k is 0 to 1.
export function blendPose(a, b, k) {
  if (k <= 0) { return Object.assign({}, a); }
  if (k >= 1) { return Object.assign({}, b); }
  const out = {};
  Object.keys(b).forEach(key => { out[key] = a[key] + (b[key] - a[key]) * k; });
  return out;
}

// Matches a model's animation clip names to states. Names differ between models, so the match is
// by keywords, tried in order: the first keyword that any clip contains wins. That way "walk" is
// preferred to "run" even when a Running clip comes first in the file.
const CLIP_KEYWORDS = {
  IDLE: [/idle/i, /breath/i, /stand/i],
  WALK: [/walk/i, /run/i],
  THINKING: [/think/i, /ponder/i],
  WORKING: [/work/i, /busy/i],
  TYPING: [/typ/i, /keyboard/i],
  WAITING: [/wait/i, /tap/i],
  SUCCESS: [/victory/i, /celebrat/i, /cheer/i, /dance/i, /jump/i, /win/i, /happy/i, /thumb/i],
  ERROR: [/error/i, /fail/i, /sad/i, /defeat/i, /^no$/i, /hit/i],
  NEEDS_INPUT: [/wave/i, /surpris/i, /alert/i, /call/i, /look/i],
  SLEEPING: [/sleep/i, /rest/i, /lie/i, /sit/i]
};

export function mapClips(names) {
  const map = {};
  Object.keys(CLIP_KEYWORDS).forEach(state => {
    for (const keyword of CLIP_KEYWORDS[state]) {
      const match = names.filter(n => keyword.test(n))[0];
      if (match) { map[state] = match; break; }
    }
  });
  return map;
}

// When a model has no clip for a state, the nearest related state is tried, then IDLE, so a
// skinned model never stops in its rest pose. Returns undefined when the model has no clips.
const CLIP_FALLBACK = {
  TYPING: ['WORKING'],
  WORKING: ['TYPING'],
  WALK: [],
  THINKING: [],
  WAITING: [],
  SUCCESS: [],
  ERROR: [],
  NEEDS_INPUT: [],
  SLEEPING: [],
  IDLE: []
};

export function resolveClip(map, state) {
  const chain = [state].concat(CLIP_FALLBACK[state] || [], ['IDLE']);
  for (const s of chain) {
    if (map[s]) { return map[s]; }
  }
  return undefined;
}
