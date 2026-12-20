#!/usr/bin/env node
// Claude Code hook for the desktop companion. Registered on UserPromptSubmit, PreToolUse,
// Notification, and Stop. Appends one event per moment to .agent/state/events.jsonl.
//
// The event name comes from the command argument. It never stores prompt text, never blocks the
// agent, and always exits 0. The log is cut to its newest part when it grows past MAX_BYTES.
// Written for Node 8, because Claude Code runs hooks with the system node.
'use strict';

var fs = require('fs');
var path = require('path');

var MAX_BYTES = 512 * 1024;
var KEEP_BYTES = 128 * 1024;

var root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
var file = path.join(root, '.agent', 'state', 'events.jsonl');

function eventFor(name, payload) {
  var base = { taskId: String(payload.session_id || 'session').slice(0, 200), timestamp: Date.now(), source: 'claude-code' };
  if (name === 'UserPromptSubmit') {
    return Object.assign(base, { type: 'task.started', message: 'رسالة جديدة' });
  }
  if (name === 'PreToolUse') {
    return Object.assign(base, { type: 'agent.status', state: 'working', activity: String(payload.tool_name || 'tool').slice(0, 60) });
  }
  if (name === 'Notification') {
    var message = String(payload.message || '');
    if (!/permission/i.test(message)) { return null; }
    return Object.assign(base, { type: 'agent.needs_input', message: message.slice(0, 160) });
  }
  if (name === 'Stop') {
    return Object.assign(base, { type: 'task.ended' });
  }
  return null;
}

// Keeps the newest KEEP_BYTES, starting at a line boundary.
function rotate() {
  var size;
  try { size = fs.statSync(file).size; } catch (err) { return; }
  if (size <= MAX_BYTES) { return; }
  var text = fs.readFileSync(file, 'utf8');
  var tail = text.slice(text.length - KEEP_BYTES);
  var cut = tail.indexOf('\n');
  fs.writeFileSync(file, cut === -1 ? '' : tail.slice(cut + 1), 'utf8');
}

function main(raw, name) {
  var payload;
  try { payload = JSON.parse(raw) || {}; } catch (err) { return; }
  var event = eventFor(name, payload);
  if (!event) { return; }
  if (!fs.existsSync(path.dirname(file))) { return; }
  rotate();
  fs.appendFileSync(file, JSON.stringify(event) + '\n', 'utf8');
}

var input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', function (chunk) { input += chunk; });
process.stdin.on('end', function () {
  try { main(input, process.argv[2] || ''); } catch (err) { /* never block the agent */ }
  process.exitCode = 0;
});
