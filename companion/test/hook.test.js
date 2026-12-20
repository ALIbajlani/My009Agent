'use strict';
// The agent-side hook writes one event per Claude Code moment, without blocking the agent.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HOOK = path.resolve(__dirname, '..', '..', '.agent', 'hooks', 'companion-events.js');

function run(root, eventName, payload, raw) {
  return spawnSync(process.execPath, [HOOK, eventName], {
    input: raw !== undefined ? raw : JSON.stringify(payload),
    encoding: 'utf8',
    env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: root })
  });
}

function events(root) {
  const file = path.join(root, '.agent', 'state', 'events.jsonl');
  if (!fs.existsSync(file)) { return []; }
  return fs.readFileSync(file, 'utf8').split('\n').filter(l => l.charAt(0) === '{').map(l => JSON.parse(l));
}

function newRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'companion-hook-'));
  fs.mkdirSync(path.join(root, '.agent', 'state'), { recursive: true });
  return root;
}

module.exports = [
  ['a prompt starts a task, a tool call reports work, and the end of a turn is not a success', () => {
    const root = newRoot();
    assert.strictEqual(run(root, 'UserPromptSubmit', { session_id: 's1', prompt: 'secret text' }).status, 0);
    assert.strictEqual(run(root, 'PreToolUse', { session_id: 's1', tool_name: 'Edit' }).status, 0);
    assert.strictEqual(run(root, 'Stop', { session_id: 's1' }).status, 0);
    const e = events(root);
    assert.deepStrictEqual(e.map(x => x.type), ['task.started', 'agent.status', 'task.ended']);
    assert.strictEqual(e[1].activity, 'Edit');
    assert.ok(e.every(x => x.taskId === 's1' && Number.isFinite(x.timestamp)));
    assert.strictEqual(JSON.stringify(e).indexOf('secret text'), -1, 'prompt text is never stored');
  }],
  ['a permission notification asks for the user, other notifications are ignored', () => {
    const root = newRoot();
    run(root, 'Notification', { session_id: 's1', message: 'Claude needs your permission to use Bash' });
    run(root, 'Notification', { session_id: 's1', message: 'Claude is waiting for your input' });
    assert.deepStrictEqual(events(root).map(x => x.type), ['agent.needs_input']);
  }],
  ['bad input never breaks the agent: the hook still exits 0', () => {
    const root = newRoot();
    assert.strictEqual(run(root, 'PreToolUse', null, 'not json').status, 0);
  }],
  ['the event log is kept small', () => {
    const root = newRoot();
    const file = path.join(root, '.agent', 'state', 'events.jsonl');
    fs.writeFileSync(file, 'x'.repeat(600 * 1024) + '\n');
    run(root, 'Stop', { session_id: 's1' });
    assert.ok(fs.statSync(file).size < 300 * 1024, 'rotated');
    assert.strictEqual(events(root).filter(x => x.type === 'task.ended').length, 1, 'latest event kept');
  }]
];
