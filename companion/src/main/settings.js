'use strict';
// Companion settings: validated on load and before use, saved as JSON in Electron's userData folder.
// Holds no secrets. A broken or missing file falls back to the defaults.
const fs = require('fs');
const path = require('path');

const DEFAULTS = Object.freeze({
  size: 1,                 // scale of the character window, 0.6 to 2
  walkSpeed: 40,           // pixels per second, 0 to 200
  motion: 'full',          // full | reduced | off
  wander: true,            // walk along the bottom of the screen when idle
  pinned: false,           // stay where the user dropped it
  pinnedX: null,           // x position when pinned
  sleepWhenIdle: true,
  sleepAfterMinutes: 10,   // 1 to 240
  visible: true,
  model: 'MySubAgent_CuteBot_Animated.glb', // file name in assets/characters; '' draws the simple fallback
  notifySuccess: true,
  sound: true,             // a tone for each state change
  soundVolume: 0.5         // 0 (silent) to 1
});

const MOTIONS = ['full', 'reduced', 'off'];
const MODEL_NAME = /^[A-Za-z0-9_\- .]{1,100}\.(glb|gltf)$/i;

function num(value, min, max, fallback) {
  if (typeof value !== 'number' || !isFinite(value)) { return fallback; }
  return Math.min(max, Math.max(min, value));
}

function bool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function modelName(value) {
  if (typeof value !== 'string' || !value) { return ''; }
  if (value.indexOf('..') !== -1 || /[\\/:]/.test(value)) { return ''; }
  return MODEL_NAME.test(value) ? value : '';
}

function validateSettings(input) {
  const s = input && typeof input === 'object' ? input : {};
  return {
    size: num(s.size, 0.6, 2, DEFAULTS.size),
    walkSpeed: num(s.walkSpeed, 0, 200, DEFAULTS.walkSpeed),
    motion: MOTIONS.indexOf(s.motion) !== -1 ? s.motion : DEFAULTS.motion,
    wander: bool(s.wander, DEFAULTS.wander),
    pinned: bool(s.pinned, DEFAULTS.pinned),
    pinnedX: typeof s.pinnedX === 'number' && isFinite(s.pinnedX) ? Math.round(s.pinnedX) : null,
    sleepWhenIdle: bool(s.sleepWhenIdle, DEFAULTS.sleepWhenIdle),
    sleepAfterMinutes: num(s.sleepAfterMinutes, 1, 240, DEFAULTS.sleepAfterMinutes),
    visible: bool(s.visible, DEFAULTS.visible),
    model: s.model === undefined ? DEFAULTS.model : modelName(s.model),
    notifySuccess: bool(s.notifySuccess, DEFAULTS.notifySuccess),
    sound: bool(s.sound, DEFAULTS.sound),
    soundVolume: num(s.soundVolume, 0, 1, DEFAULTS.soundVolume)
  };
}

function loadSettings(file) {
  try {
    return validateSettings(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (err) {
    return validateSettings({});
  }
}

function saveSettings(file, settings) {
  const clean = validateSettings(settings);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
  return clean;
}

module.exports = { DEFAULTS, validateSettings, loadSettings, saveSettings };
