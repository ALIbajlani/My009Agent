'use strict';
// Every state has its own short tone. The tones are made by code, so no sound files are needed.
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'sounds.js')).href);
const STATES = ['IDLE', 'WALK', 'THINKING', 'WORKING', 'TYPING', 'WAITING', 'SUCCESS', 'ERROR', 'NEEDS_INPUT', 'SLEEPING'];

function duration(notes) {
  return notes.reduce((end, n) => Math.max(end, n.at + n.dur), 0);
}

module.exports = [
  ['every state has a tone of its own, and every tone is short', async () => {
    const { notesFor } = await load();
    const seen = new Set();
    for (const s of STATES) {
      const notes = notesFor(s);
      assert.ok(notes.length > 0, s + ' has a tone');
      const d = duration(notes);
      assert.ok(d > 0.05 && d <= 1.5, s + ' lasts a moment, got ' + d.toFixed(2) + 's');
      notes.forEach(n => assert.ok(n.freq >= 80 && n.freq <= 2000, s + ' frequency in range'));
      const key = JSON.stringify(notes);
      assert.ok(!seen.has(key), s + ' differs from the other states');
      seen.add(key);
    }
  }],
  ['the needs-you tone is the most noticeable: higher and louder than the others', async () => {
    const { notesFor } = await load();
    const top = s => Math.max.apply(null, notesFor(s).map(n => n.freq * n.gain));
    const needs = top('NEEDS_INPUT');
    STATES.filter(s => s !== 'NEEDS_INPUT').forEach(s => assert.ok(needs >= top(s), 'louder than ' + s));
  }],
  ['every tone is loud enough to hear at the default volume (half), not only the loud ones', async () => {
    const { notesFor } = await load();
    STATES.forEach(s => {
      const peak = Math.max.apply(null, notesFor(s).map(n => n.gain)) * 0.5;
      assert.ok(peak >= 0.2, s + ' is too quiet at the default volume: ' + peak.toFixed(3));
    });
  }],
  ['playing a state makes one oscillator per note, once, and nothing when sound is off or the volume is zero', async () => {
    const { notesFor, SoundPlayer } = await load();
    const made = [];
    function fakeContext() { return {
      currentTime: 0, destination: {},
      createOscillator() { const o = { connect() { return o; }, start() {}, stop() {}, frequency: {} }; made.push(o); return o; },
      createGain() { const g = { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() { return g; } }; return g; }
    }; }
    global.window = { AudioContext: fakeContext };
    try {
      const p = new SoundPlayer();
      p.configure(true, 0.5);
      p.play('ERROR');
      assert.strictEqual(made.length, notesFor('ERROR').length, 'one oscillator per note');
      p.play('ERROR');
      assert.strictEqual(made.length, notesFor('ERROR').length, 'the same state does not play again');
      p.configure(false, 0.5);
      p.play('SUCCESS');
      assert.strictEqual(made.length, notesFor('ERROR').length, 'off means silent');
      p.configure(true, 0);
      p.play('WAITING');
      assert.strictEqual(made.length, notesFor('ERROR').length, 'zero volume means silent');
    } finally {
      delete global.window;
    }
  }],
  ['an unknown state uses the idle tone', async () => {
    const { notesFor } = await load();
    assert.deepStrictEqual(notesFor('NOPE'), notesFor('IDLE'));
  }],
  ['a tone can be written as a WAV file: a RIFF header, the right length, and 16-bit mono', async () => {
    const { notesFor, wavBytes } = await load();
    const rate = 22050;
    const notes = notesFor('SUCCESS');
    const wav = wavBytes(notes, rate);
    assert.strictEqual(wav.toString('ascii', 0, 4), 'RIFF');
    assert.strictEqual(wav.toString('ascii', 8, 12), 'WAVE');
    assert.strictEqual(wav.readUInt16LE(22), 1, 'mono');
    assert.strictEqual(wav.readUInt32LE(24), rate, 'sample rate');
    assert.strictEqual(wav.readUInt16LE(34), 16, '16 bits');
    const samples = (wav.length - 44) / 2;
    assert.strictEqual(samples, Math.round(duration(notes) * rate), 'length matches the tone');
    assert.strictEqual(wav.readUInt32LE(40), samples * 2, 'data size');
  }]
];
