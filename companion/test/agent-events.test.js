'use strict';
// Reading the agent's real activity: the event log written by hooks, and request status changes.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventFileReader, diffRequests } = require('../src/main/agent-events');

function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'companion-events-'));
  return path.join(dir, 'events.jsonl');
}

function line(obj) { return JSON.stringify(obj) + '\n'; }

module.exports = [
  ['the reader starts at the end, so old history is not replayed', () => {
    const file = tmpFile();
    fs.writeFileSync(file, line({ type: 'task.started', taskId: 'old', timestamp: 1 }));
    const r = new EventFileReader(file);
    r.startAtEnd();
    assert.deepStrictEqual(r.readNew(), []);
  }],
  ['new lines are read once, and invalid lines are skipped', () => {
    const file = tmpFile();
    fs.writeFileSync(file, '');
    const r = new EventFileReader(file);
    r.startAtEnd();
    fs.appendFileSync(file, line({ type: 'task.started', taskId: 'a', timestamp: 5 }) + 'not json\n');
    const first = r.readNew();
    assert.strictEqual(first.length, 1);
    assert.strictEqual(first[0].taskId, 'a');
    assert.deepStrictEqual(r.readNew(), [], 'nothing new');
  }],
  ['a partial last line waits until it is complete', () => {
    const file = tmpFile();
    fs.writeFileSync(file, '');
    const r = new EventFileReader(file);
    r.startAtEnd();
    fs.appendFileSync(file, '{"type":"task.started","taskId":"a",');
    assert.deepStrictEqual(r.readNew(), []);
    fs.appendFileSync(file, '"timestamp":7}\n');
    assert.strictEqual(r.readNew().length, 1);
  }],
  ['a truncated (rotated) file is read again from the start', () => {
    const file = tmpFile();
    fs.writeFileSync(file, 'x'.repeat(200) + '\n');
    const r = new EventFileReader(file);
    r.startAtEnd();
    fs.writeFileSync(file, line({ type: 'task.ended', taskId: 'a', timestamp: 9 }));
    assert.strictEqual(r.readNew().length, 1);
  }],
  ['a missing file is not an error', () => {
    const r = new EventFileReader(path.join(os.tmpdir(), 'no-such-dir-' + Date.now(), 'events.jsonl'));
    r.startAtEnd();
    assert.deepStrictEqual(r.readNew(), []);
  }],
  ['an event that was already cleaned stays valid when cleaned again', () => {
    const { normalizeEvent } = require('../src/shared/events');
    const once = normalizeEvent({ type: 'task.ended', taskId: 's1', timestamp: 3 });
    assert.deepStrictEqual(normalizeEvent(once), once);
  }],
  ['events read from the log are accepted by the state controller (reader and controller together)', () => {
    const { CompanionStateController } = require('../src/main/state-controller');
    const file = tmpFile();
    fs.writeFileSync(file, '');
    const r = new EventFileReader(file);
    r.startAtEnd();
    fs.appendFileSync(file,
      line({ type: 'task.started', taskId: 's1', timestamp: 10, message: 'رسالة جديدة' }) +
      line({ type: 'agent.status', taskId: 's1', state: 'working', activity: 'Bash', timestamp: 11 }) +
      line({ type: 'task.ended', taskId: 's1', timestamp: 12 }) +
      line({ type: 'agent.needs_input', taskId: 's2', message: 'Claude needs your permission', timestamp: 13 }));
    const c = new CompanionStateController();
    c.setConnection(true);
    const seen = r.readNew().map(e => { c.handle(e); return c.view().anim; });
    assert.deepStrictEqual(seen, ['THINKING', 'WORKING', 'IDLE', 'NEEDS_INPUT']);
  }],
  ['request status changes become lifecycle events', () => {
    const prev = [{ id: 'q1', status: 'approved' }, { id: 'q2', status: 'built' }, { id: 'q3', status: 'pending' }];
    const next = [{ id: 'q1', status: 'running' }, { id: 'q2', status: 'reviewed', verdict: 'BLOCKER' }, { id: 'q3', status: 'awaiting_approval' }];
    const byTask = {};
    diffRequests(prev, next, 100).forEach(e => { (byTask[e.taskId] = byTask[e.taskId] || []).push(e.type); });
    assert.deepStrictEqual(byTask['req:q1'], ['task.started', 'agent.status']);
    assert.deepStrictEqual(byTask['req:q2'], ['task.failed']);
    assert.deepStrictEqual(byTask['req:q3'], ['agent.needs_input']);
  }],
  ['only a finished request becomes a completion', () => {
    const events = diffRequests([{ id: 'q', status: 'reviewed', verdict: 'OK' }], [{ id: 'q', status: 'done' }], 1);
    assert.deepStrictEqual(events.map(e => e.type), ['task.completed']);
    assert.deepStrictEqual(diffRequests([{ id: 'q', status: 'done' }], [{ id: 'q', status: 'done' }], 2), [], 'no change: no event');
  }],
  ['a failed or rejected request is not a success', () => {
    assert.deepStrictEqual(diffRequests([{ id: 'q', status: 'running' }], [{ id: 'q', status: 'failed' }], 1).map(e => e.type), ['task.failed']);
    assert.deepStrictEqual(diffRequests([{ id: 'q', status: 'awaiting_approval' }], [{ id: 'q', status: 'rejected' }], 1).map(e => e.type), ['task.cancelled']);
    assert.deepStrictEqual(diffRequests([{ id: 'q', status: 'approved' }], [{ id: 'q', status: 'cancelled' }], 1).map(e => e.type), ['task.cancelled']);
  }],
  ['a build that paused, hit its budget, or lost its worker asks for the user, and is not shown as working', () => {
    const running = { id: 'q', name: 'shop', status: 'running', executionStatus: 'running' };
    const types = next => diffRequests([running], [Object.assign({}, running, next)], 1);
    const paused = types({ executionStatus: 'paused' });
    assert.deepStrictEqual(paused.map(e => e.type), ['agent.needs_input']);
    assert.ok(types({ executionStatus: 'paused', budgetStop: 'model calls: 5 of 5' })[0].message.indexOf('الميزانية') !== -1);
    assert.deepStrictEqual(types({ status: 'approved', executionStatus: 'interrupted' }).map(e => e.type), ['agent.needs_input']);
    // The same halted state seen again is not a new event; a resumed build is working again.
    const halted = Object.assign({}, running, { status: 'approved', executionStatus: 'paused' });
    assert.deepStrictEqual(diffRequests([halted], [halted], 2), []);
    assert.deepStrictEqual(diffRequests([halted], [running], 3).map(e => e.type), ['task.started', 'agent.status']);
    // Other changes of the execution status alone say nothing new.
    const reviewed = { id: 'q', status: 'reviewed', verdict: 'OK', executionStatus: 'built' };
    assert.deepStrictEqual(diffRequests([reviewed], [Object.assign({}, reviewed, { executionStatus: 'succeeded' })], 4), []);
    // A cancelled request that was paused is cancelled, not waiting.
    assert.deepStrictEqual(diffRequests([halted], [Object.assign({}, halted, { status: 'cancelled' })], 5).map(e => e.type), ['task.cancelled']);
  }]
];
