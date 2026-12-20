#!/usr/bin/env node
// UserPromptSubmit / SessionStart hook. Adds what changes often to the end of the agent's context,
// so CLAUDE.md (part of the cached prefix) never has to change for it:
//   - the active mode: at session start, and again only when it changes
//   - the rules the user approved (.agent/memory), five at most
//   - the requests waiting in the control panel
// Prints nothing and exits 0 when there is nothing new to say.
'use strict';

var fs = require('fs');
var path = require('path');

var root = process.env.AGENT_ROOT || process.env.CLAUDE_PROJECT_DIR || process.cwd();
var stateDir = path.join(root, '.agent', 'state');
var requestsFile = path.join(stateDir, 'requests.json');
var agentFile = path.join(stateDir, 'agent.json');
var announcedFile = path.join(stateDir, 'announced-mode');
var announcedRulesFile = path.join(stateDir, 'announced-rules');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { return fallback; }
}

function pending() {
  var list = readJson(requestsFile, []);
  return Array.isArray(list) ? list.filter(function (r) { return r.status === 'pending'; }) : [];
}

// The active mode line: always at session start; on a prompt, only when it differs from the
// last one announced. With no record of an announcement, a prompt stays silent about the mode.
function modeLine(eventName) {
  var mode = (readJson(agentFile, {}) || {}).mode;
  if (!mode) { return ''; }
  var announced = fs.existsSync(announcedFile) ? fs.readFileSync(announcedFile, 'utf8').trim() : null;
  var due = eventName === 'SessionStart' || (announced !== null && announced !== mode);
  if (!due) { return ''; }
  fs.writeFileSync(announcedFile, mode + '\n', 'utf8');
  return 'Active mode: ' + mode + '. Follow .agent/modes/' + mode + '.md.';
}

function requestLines() {
  var list = pending();
  if (list.length === 0) { return ''; }
  var lines = list.map(function (r) {
    var label = r.name ? ' name: ' + r.name : '';
    return '- id ' + r.id + ' (' + r.kind + ')' + label + ': ' + String(r.text).replace(/\s+/g, ' ').slice(0, 300);
  });
  return 'The control panel has ' + list.length + ' pending request(s) from the user. ' +
    'Handle them before the user\'s message: build each one, register it, then run ' +
    '`node .agent/tools/requests.js done <id> "<result>"`.\n' + lines.join('\n');
}

// The rules the user approved that fit the waiting work: at session start, and again only when
// the set changes. Rules limited to some files are left to the worker, which knows the files.
function rulesPart(eventName) {
  try {
    var memory = require('../tools/memory.js');
    var list = pending();
    var text = memory.rulesBlock(memory.activeRules({
      kinds: list.map(function (r) { return r.kind; }),
      projects: [root].concat(list.map(function (r) { return r.folder; }).filter(Boolean)),
      files: []
    }));
    var announced = fs.existsSync(announcedRulesFile) ? fs.readFileSync(announcedRulesFile, 'utf8') : '';
    if (eventName !== 'SessionStart' && announced === text) { return ''; }
    fs.writeFileSync(announcedRulesFile, text, 'utf8');
    if (text) { return text; }
    return eventName !== 'SessionStart' && announced ? 'No approved rules are active now. Ignore the earlier list of approved rules.' : '';
  } catch (err) { return ''; }
}

function main(eventName) {
  var parts = [modeLine(eventName), rulesPart(eventName), requestLines()].filter(Boolean);
  if (parts.length === 0) { return; }
  console.log(JSON.stringify({
    hookSpecificOutput: { hookEventName: eventName, additionalContext: parts.join('\n\n') }
  }));
}

// The event name comes from the command argument (registered per event in hooks.json).
// Stdin is read only to drain the pipe.
process.stdin.setEncoding('utf8');
process.stdin.on('data', function () {});
process.stdin.on('end', function () {
  main(process.argv[2] || 'UserPromptSubmit');
});
