// State tones for the companion. Each state is a short list of notes: { at, dur, freq, gain }, with
// `at` and `dur` in seconds and `gain` from 0 to 1. The tones are made in code, so no sound files are
// needed. notesFor() is pure and is tested in Node; the player below plays them with Web Audio.
//
// Every tone is audible at the default volume (half), and idle and walking are the quietest. Needing the
// user is the loudest and the highest, so it is never missed.
const TONES = {
  IDLE: [{ at: 0, dur: 0.14, freq: 660, gain: 0.4 }],
  WALK: [{ at: 0, dur: 0.07, freq: 520, gain: 0.4 }, { at: 0.13, dur: 0.07, freq: 520, gain: 0.4 }],
  THINKING: [{ at: 0, dur: 0.2, freq: 740, gain: 0.5 }],
  WORKING: [0, 0.09, 0.18].map(at => ({ at, dur: 0.06, freq: 880, gain: 0.5 })),
  TYPING: [0, 0.07, 0.14, 0.21].map((at, i) => ({ at, dur: 0.05, freq: i % 2 ? 1040 : 980, gain: 0.45 })),
  WAITING: [{ at: 0, dur: 0.4, freq: 600, gain: 0.45 }],
  SUCCESS: [
    { at: 0, dur: 0.16, freq: 784, gain: 0.53 },
    { at: 0.16, dur: 0.16, freq: 988, gain: 0.53 },
    { at: 0.32, dur: 0.32, freq: 1319, gain: 0.53 }
  ],
  ERROR: [{ at: 0, dur: 0.22, freq: 330, gain: 0.53 }, { at: 0.24, dur: 0.32, freq: 247, gain: 0.53 }],
  NEEDS_INPUT: [
    { at: 0, dur: 0.18, freq: 1175, gain: 0.75 },
    { at: 0.2, dur: 0.18, freq: 1175, gain: 0.75 },
    { at: 0.4, dur: 0.34, freq: 1568, gain: 0.75 }
  ],
  SLEEPING: [{ at: 0, dur: 0.6, freq: 392, gain: 0.42 }]
};

// The notes of a state. An unknown state gets the idle tone.
export function notesFor(state) {
  return (TONES[state] || TONES.IDLE).map(n => ({ at: n.at, dur: n.dur, freq: n.freq, gain: n.gain }));
}

function length(notes) {
  return notes.reduce((end, n) => Math.max(end, n.at + n.dur), 0);
}

// The tone as a 16-bit mono WAV file (a Buffer), for tests and for saving a tone to disk.
export function wavBytes(notes, rate) {
  const count = Math.round(length(notes) * rate);
  const data = new Int16Array(count);
  notes.forEach(n => {
    const start = Math.round(n.at * rate);
    const end = Math.min(count, Math.round((n.at + n.dur) * rate));
    for (let i = start; i < end; i++) {
      const t = (i - start) / rate;
      const fade = Math.min(1, t / 0.01, (n.dur - t) / 0.02); // short attack and release: no clicks
      const v = Math.sin(2 * Math.PI * n.freq * t) * n.gain * Math.max(0, fade);
      data[i] = Math.max(-32767, Math.min(32767, Math.round(v * 32767 + data[i])));
    }
  });
  const out = Buffer.alloc(44 + count * 2);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(36 + count * 2, 4);
  out.write('WAVE', 8, 'ascii');
  out.write('fmt ', 12, 'ascii');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'ascii');
  out.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) { out.writeInt16LE(data[i], 44 + i * 2); }
  return out;
}

// Plays the tone of a state with Web Audio. Off, or with volume 0, nothing is made. A state change
// plays once; the tone is not repeated while the state stays the same.
export class SoundPlayer {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.5;
    this.last = null;
  }

  configure(enabled, volume) {
    this.enabled = !!enabled;
    this.volume = Math.max(0, Math.min(1, Number(volume) || 0));
  }

  play(state) {
    if (state === this.last) { return; }
    this.last = state;
    if (!this.enabled || this.volume === 0) { return; }
    try {
      if (!this.ctx) { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
      const now = this.ctx.currentTime;
      notesFor(state).forEach(n => {
        const osc = this.ctx.createOscillator();
        const amp = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = n.freq;
        const peak = n.gain * this.volume;
        amp.gain.setValueAtTime(0.0001, now + n.at);
        amp.gain.exponentialRampToValueAtTime(peak, now + n.at + 0.01);
        amp.gain.exponentialRampToValueAtTime(0.0001, now + n.at + n.dur);
        osc.connect(amp).connect(this.ctx.destination);
        osc.start(now + n.at);
        osc.stop(now + n.at + n.dur + 0.02);
      });
    } catch (err) {
      // No audio device or no permission: the companion works without sound.
    }
  }
}
