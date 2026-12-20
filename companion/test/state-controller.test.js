'use strict';
// The controller turns agent events into one companion state. It must never claim success
// that did not happen, and must not flicker between tasks.
const assert = require('assert');
const { CompanionStateController } = require('../src/main/state-controller');

function make() {
  let now = 1000;
  const c = new CompanionStateController({ now: () => now, successMs: 2000, errorMs: 4000, sleepAfterMs: 60000 });
  c.setConnection(true);
  return {
    c,
    time: () => now,
    advance: ms => { now += ms; return c.tick(); }
  };
}

module.exports = [
  ['starts idle', () => {
    const { c } = make();
    assert.strictEqual(c.view().anim, 'IDLE');
  }],
  ['a started task shows thinking, then working while a tool runs', () => {
    const { c, time } = make();
    c.handle({ type: 'task.started', taskId: 's1', timestamp: time() });
    assert.strictEqual(c.view().anim, 'THINKING');
    c.handle({ type: 'agent.status', taskId: 's1', state: 'working', activity: 'Bash', timestamp: time() + 1 });
    assert.strictEqual(c.view().anim, 'WORKING');
    assert.strictEqual(c.view().task.activity, 'Bash');
  }],
  ['editing tools show typing', () => {
    const { c, time } = make();
    c.handle({ type: 'task.started', taskId: 's1', timestamp: time() });
    c.handle({ type: 'agent.status', taskId: 's1', state: 'working', activity: 'Edit', timestamp: time() + 1 });
    assert.strictEqual(c.view().anim, 'TYPING');
  }],
  ['a completed task celebrates once, briefly, then returns to idle', () => {
    const { c, time, advance } = make();
    c.handle({ type: 'task.started', taskId: 'r1', timestamp: time() });
    c.handle({ type: 'task.completed', taskId: 'r1', timestamp: time() + 1 });
    assert.strictEqual(c.view().anim, 'SUCCESS');
    assert.strictEqual(c.handle({ type: 'task.completed', taskId: 'r1', timestamp: time() + 2 }), false, 'duplicate ignored');
    assert.strictEqual(advance(2500).anim, 'IDLE');
  }],
  ['a turn that simply ends is not a success', () => {
    const { c, time } = make();
    c.handle({ type: 'task.started', taskId: 's1', timestamp: time() });
    c.handle({ type: 'task.ended', taskId: 's1', timestamp: time() + 1 });
    assert.strictEqual(c.view().anim, 'IDLE');
  }],
  ['completion of a task never seen running is ignored (no celebration on startup or replay)', () => {
    const { c, time } = make();
    assert.strictEqual(c.handle({ type: 'task.completed', taskId: 'old', timestamp: time() }), false);
    assert.strictEqual(c.view().anim, 'IDLE');
  }],
  ['a failure shows the error state, then returns to idle', () => {
    const { c, time, advance } = make();
    c.handle({ type: 'task.started', taskId: 'r1', timestamp: time() });
    c.handle({ type: 'task.failed', taskId: 'r1', message: 'build failed', timestamp: time() + 1 });
    assert.strictEqual(c.view().anim, 'ERROR');
    assert.strictEqual(advance(4500).anim, 'IDLE');
  }],
  ['needs input wins over everything until the task moves on', () => {
    const { c, time } = make();
    c.handle({ type: 'task.started', taskId: 'a', timestamp: time() });
    c.handle({ type: 'agent.status', taskId: 'a', state: 'working', activity: 'Bash', timestamp: time() + 1 });
    c.handle({ type: 'agent.needs_input', taskId: 'b', message: 'plan awaiting approval', timestamp: time() + 2 });
    assert.strictEqual(c.view().anim, 'NEEDS_INPUT');
    c.handle({ type: 'agent.status', taskId: 'b', state: 'waiting', timestamp: time() + 3 });
    assert.strictEqual(c.view().anim, 'WORKING', 'back to the running task');
  }],
  ['an older event for a task is ignored', () => {
    const { c, time } = make();
    c.handle({ type: 'task.started', taskId: 'a', timestamp: time() + 10 });
    c.handle({ type: 'agent.status', taskId: 'a', state: 'working', activity: 'Bash', timestamp: time() + 20 });
    assert.strictEqual(c.handle({ type: 'agent.status', taskId: 'a', state: 'thinking', timestamp: time() + 15 }), false);
    assert.strictEqual(c.view().anim, 'WORKING');
  }],
  ['with several tasks, the most recently started one is shown and the rest are counted', () => {
    const { c, time } = make();
    c.handle({ type: 'task.started', taskId: 'a', timestamp: time() });
    c.handle({ type: 'agent.status', taskId: 'a', state: 'working', activity: 'Bash', timestamp: time() + 1 });
    c.handle({ type: 'task.started', taskId: 'b', timestamp: time() + 2 });
    assert.strictEqual(c.view().task.id, 'b');
    assert.strictEqual(c.view().otherTasks, 1);
    c.handle({ type: 'agent.status', taskId: 'a', state: 'waiting', timestamp: time() + 3 });
    assert.strictEqual(c.view().task.id, 'b', 'an update from the other task does not take over');
  }],
  ['a session id can start a new turn after its previous turn ended', () => {
    const { c, time } = make();
    c.handle({ type: 'task.started', taskId: 's1', timestamp: time() });
    c.handle({ type: 'task.ended', taskId: 's1', timestamp: time() + 1 });
    assert.strictEqual(c.handle({ type: 'task.started', taskId: 's1', timestamp: time() + 2 }), true);
    assert.strictEqual(c.view().anim, 'THINKING');
  }],
  ['losing the connection never shows success, and is reported separately', () => {
    const { c, time } = make();
    c.handle({ type: 'task.started', taskId: 'r1', timestamp: time() });
    c.setConnection(false);
    const v = c.view();
    assert.strictEqual(v.connected, false);
    assert.notStrictEqual(v.anim, 'SUCCESS');
  }],
  ['a long idle period puts the companion to sleep, and any task wakes it', () => {
    const { c, time, advance } = make();
    assert.strictEqual(advance(61000).anim, 'SLEEPING');
    c.handle({ type: 'task.started', taskId: 'x', timestamp: time() });
    assert.strictEqual(c.view().anim, 'THINKING');
  }],
  ['malformed events are rejected', () => {
    const { c } = make();
    assert.strictEqual(c.handle({ type: 'task.started' }), false, 'no task id');
    assert.strictEqual(c.handle({ type: 'nonsense', taskId: 'a', timestamp: 1 }), false, 'unknown type');
    assert.strictEqual(c.handle(null), false);
  }],
  ['listeners are told only when the visible state changes', () => {
    const { c, time } = make();
    let calls = 0;
    c.onChange(() => { calls++; });
    c.handle({ type: 'task.started', taskId: 'a', timestamp: time() });
    c.handle({ type: 'agent.status', taskId: 'a', state: 'thinking', timestamp: time() + 1 });
    assert.strictEqual(calls, 1, 'same state again: no new notification');
  }]
];
