'use strict';
// Settings are validated before use, so a bad value never breaks the character.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DEFAULTS, validateSettings, loadSettings, saveSettings } = require('../src/main/settings');

module.exports = [
  ['defaults are valid as they are', () => {
    assert.deepStrictEqual(validateSettings(DEFAULTS), DEFAULTS);
  }],
  ['out-of-range numbers are clamped', () => {
    const s = validateSettings({ size: 99, walkSpeed: -5, sleepAfterMinutes: 0 });
    assert.strictEqual(s.size, 2);
    assert.strictEqual(s.walkSpeed, 0);
    assert.strictEqual(s.sleepAfterMinutes, 1);
  }],
  ['wrong types fall back to defaults', () => {
    const s = validateSettings({ size: 'big', wander: 'yes', motion: 'wild' });
    assert.strictEqual(s.size, DEFAULTS.size);
    assert.strictEqual(s.wander, DEFAULTS.wander);
    assert.strictEqual(s.motion, DEFAULTS.motion);
  }],
  ['a model must be a plain .glb or .gltf file name inside the characters folder', () => {
    assert.strictEqual(validateSettings({ model: 'robot.glb' }).model, 'robot.glb');
    assert.strictEqual(validateSettings({ model: '../../secret.glb' }).model, '', 'no path traversal');
    assert.strictEqual(validateSettings({ model: 'C:/x/robot.glb' }).model, '', 'no absolute path');
    assert.strictEqual(validateSettings({ model: 'robot.exe' }).model, '', 'only model files');
  }],
  ['the CuteBot is the default character', () => {
    assert.strictEqual(DEFAULTS.model, 'MySubAgent_CuteBot_Animated.glb');
    assert.strictEqual(validateSettings({}).model, 'MySubAgent_CuteBot_Animated.glb');
  }],
  ['sounds are on by default at half volume; the volume stays between 0 and 1', () => {
    assert.strictEqual(DEFAULTS.sound, true);
    assert.strictEqual(DEFAULTS.soundVolume, 0.5);
    assert.strictEqual(validateSettings({ soundVolume: 4 }).soundVolume, 1);
    assert.strictEqual(validateSettings({ soundVolume: -1 }).soundVolume, 0);
    assert.strictEqual(validateSettings({ sound: 'yes' }).sound, true, 'wrong type falls back to the default');
  }],
  ['settings are saved and loaded back, and a broken file gives defaults', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'companion-settings-'));
    const file = path.join(dir, 'settings.json');
    saveSettings(file, Object.assign({}, DEFAULTS, { size: 1.4 }));
    assert.strictEqual(loadSettings(file).size, 1.4);
    fs.writeFileSync(file, '{broken');
    assert.deepStrictEqual(loadSettings(file), DEFAULTS);
  }]
];
