'use strict';
// Desktop movement: where the taskbar is, and walking that never leaves the visible area.
const assert = require('assert');
const { taskbarEdge, restingY, Walker } = require('../src/main/movement');

const BOUNDS = { x: 0, y: 0, width: 1920, height: 1080 };

module.exports = [
  ['the taskbar edge is found from the difference between screen and work area', () => {
    assert.strictEqual(taskbarEdge(BOUNDS, { x: 0, y: 0, width: 1920, height: 1040 }), 'bottom');
    assert.strictEqual(taskbarEdge(BOUNDS, { x: 0, y: 40, width: 1920, height: 1040 }), 'top');
    assert.strictEqual(taskbarEdge(BOUNDS, { x: 60, y: 0, width: 1860, height: 1080 }), 'left');
    assert.strictEqual(taskbarEdge(BOUNDS, { x: 0, y: 0, width: 1860, height: 1080 }), 'right');
    assert.strictEqual(taskbarEdge(BOUNDS, BOUNDS), 'none', 'auto-hidden or no taskbar');
  }],
  ['the character stands on the bottom of the work area', () => {
    assert.strictEqual(restingY({ x: 0, y: 0, width: 1920, height: 1040 }, 200), 840);
  }],
  ['walking stays inside the work area and turns at the edges', () => {
    const area = { x: 0, y: 0, width: 500, height: 1000 };
    const w = new Walker({ area, width: 100, speed: 100, x: 380, direction: 1, random: () => 0.99 });
    for (let i = 0; i < 100; i++) {
      w.step(100);
      assert.ok(w.x >= 0 && w.x <= 400, 'inside: ' + w.x);
    }
    assert.ok(w.turns > 0, 'turned at an edge');
  }],
  ['no movement when wandering is off, the speed is zero, or the character is pinned or dragged', () => {
    const area = { x: 0, y: 0, width: 500, height: 1000 };
    [{ wander: false }, { speed: 0 }, { pinned: true }, { dragging: true }].forEach(opt => {
      const w = new Walker(Object.assign({ area, width: 100, speed: 100, x: 100, direction: 1 }, opt));
      w.step(1000);
      assert.strictEqual(w.x, 100, JSON.stringify(opt));
      assert.strictEqual(w.walking, false);
    });
  }],
  ['a new screen size moves the character back inside', () => {
    const w = new Walker({ area: { x: 0, y: 0, width: 2000, height: 1000 }, width: 100, speed: 50, x: 1800 });
    w.setArea({ x: 0, y: 0, width: 800, height: 600 });
    assert.ok(w.x <= 700);
  }]
];
