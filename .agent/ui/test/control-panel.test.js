#!/usr/bin/env node
// Integration tests for the control panel. Starts server.js against a temporary project root.
//
//   node .agent/ui/test/control-panel.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var http = require('http');
var childProcess = require('child_process');

var UI_SERVER = path.resolve(__dirname, '..', 'server.js');
var REQUESTS_TOOL = path.resolve(__dirname, '..', '..', 'tools', 'requests.js');
var INBOX_HOOK = path.resolve(__dirname, '..', '..', 'hooks', 'requests-inbox.js');
var PORT = 4455;

var root;
var server;
var sessionKey = '';

// Node 8 has no mkdirSync recursive option, so create parents one by one.
function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function makeRoot() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-ui-test-'));
  var files = {
    'CLAUDE.md': '# Test\n',
    '.agent/modes/plan-mode.md': '# Mode: plan\n\nRead-only analysis.\n',
    '.agent/modes/code-mode.md': '# Mode: code\n\nScoped edits.\n',
    '.agent/skills/existing-skill.md': '# Skill: existing-skill\n\n## When to use\n\nWhen testing.\n',
    '.agent/hooks/post-file-edit.js': '// builtin placeholder\n',
    '.agent/hooks/pre-commit-check.js': '// builtin placeholder\n'
  };
  Object.keys(files).forEach(function (rel) {
    var full = path.join(dir, rel);
    ensureDir(path.dirname(full));
    fs.writeFileSync(full, files[rel], 'utf8');
  });
  return dir;
}

function call(method, urlPath, body) {
  return new Promise(function (resolve, reject) {
    var data = body ? JSON.stringify(body) : null;
    var headers = { 'Host': '127.0.0.1:' + PORT, 'X-Agent-UI': '1', 'X-Agent-Session': sessionKey, 'Content-Type': 'application/json' };
    if (data) { headers['Content-Length'] = Buffer.byteLength(data); }
    var req = http.request({ host: '127.0.0.1', port: PORT, path: urlPath, method: method, headers: headers }, function (res) {
      var raw = '';
      res.setEncoding('utf8');
      res.on('data', function (chunk) { raw += chunk; });
      res.on('end', function () {
        var parsed;
        try { parsed = JSON.parse(raw); } catch (err) { parsed = raw; }
        resolve({ status: res.statusCode, body: parsed });
      });
    });
    req.on('error', reject);
    if (data) { req.write(data); }
    req.end();
  });
}

function startServer() {
  return new Promise(function (resolve, reject) {
    server = childProcess.spawn(process.execPath, [UI_SERVER], {
      env: Object.assign({}, process.env, { AGENT_ROOT: root, AGENT_UI_PORT: String(PORT) }),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    var started = false;
    server.stdout.on('data', function (d) {
      // The link the server prints carries the session key, as it does for the user.
      var key = String(d).match(/\?k=([a-f0-9]{32})/);
      if (!started && key) { sessionKey = key[1]; started = true; resolve(); }
    });
    server.on('error', reject);
    server.on('exit', function (code) { if (!started) { reject(new Error('server exited with ' + code)); } });
  });
}

function readRel(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function existsRel(rel) {
  return fs.existsSync(path.join(root, rel));
}

function readSettings() {
  return JSON.parse(readRel('.claude/settings.json'));
}

// Returns the most recently added hook with this command (built-ins come first in the registry).
function findHookByCommand(command) {
  var state = readRegistry();
  var matches = state.filter(function (h) { return h.command === command; });
  return matches[matches.length - 1];
}

// A hook is registered by the agent for a request: the panel has no route that creates one.
function registerHook(command) {
  var registry = readRegistry();
  registry.push({ id: 'hook-' + registry.length, builtin: false, enabled: true, event: 'Stop', matcher: '', condition: '',
    command: command, timeout: 10, statusMessage: '' });
  fs.writeFileSync(path.join(root, '.agent/state/hooks.json'), JSON.stringify(registry, null, 2), 'utf8');
}

function readRegistry() {
  return JSON.parse(readRel('.agent/state/hooks.json'));
}

// ---------- tests ----------

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('skill can be deleted from the agent: file, CLAUDE.md entry and state all update', async function () {
  // A skill is written by the agent for a request. Saving it in the panel lists it in CLAUDE.md.
  var skillText = '---\nname: temp-skill\ndescription: When testing deletion\n---\n\n# Skill: Temp\n';
  fs.writeFileSync(path.join(root, '.agent/skills/temp-skill.md'), skillText, 'utf8');
  var created = await call('PUT', '/api/skills/temp-skill', { content: skillText });
  assert.strictEqual(created.status, 200);
  assert.ok(existsRel('.agent/skills/temp-skill.md'));
  assert.ok(readRel('CLAUDE.md').indexOf('temp-skill') !== -1, 'CLAUDE.md lists the new skill');

  var deleted = await call('DELETE', '/api/skills/temp-skill');
  assert.strictEqual(deleted.status, 200);
  assert.strictEqual(existsRel('.agent/skills/temp-skill.md'), false, 'skill file removed');
  assert.strictEqual(readRel('CLAUDE.md').indexOf('temp-skill'), -1, 'CLAUDE.md no longer lists it');
  assert.ok(deleted.body.state.skills.every(function (s) { return s.name !== 'temp-skill'; }));
});

test('deleting a missing skill returns 404', async function () {
  var res = await call('DELETE', '/api/skills/never-existed');
  assert.strictEqual(res.status, 404);
});

test('request inbox: create a hook request and see it in state as pending', async function () {
  var res = await call('POST', '/api/requests', { kind: 'hook', text: 'Warn when a file over 500 lines is written' });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.state.requests.length, 1);
  var req = res.body.state.requests[0];
  assert.strictEqual(req.kind, 'hook');
  assert.strictEqual(req.status, 'pending');
  assert.strictEqual(req.text, 'Warn when a file over 500 lines is written');
  assert.ok(req.id);
});

test('request inbox rejects unknown kinds and empty text', async function () {
  assert.strictEqual((await call('POST', '/api/requests', { kind: 'weird', text: 'x' })).status, 400);
  assert.strictEqual((await call('POST', '/api/requests', { kind: 'hook', text: '   ' })).status, 400);
});

test('skill request keeps the name the user chose and writes no skill file yet', async function () {
  var res = await call('POST', '/api/requests', { kind: 'skill', name: 'invoice-screens', text: 'Pages for invoice review' });
  assert.strictEqual(res.status, 200);
  var req = res.body.state.requests.filter(function (r) { return r.text === 'Pages for invoice review'; })[0];
  assert.strictEqual(req.name, 'invoice-screens');
  assert.strictEqual(existsRel('.agent/skills/invoice-screens.md'), false, 'agent writes the skill when it processes the request');
});

test('inbox hook adds pending requests to the agent context on each prompt', function () {
  var requests = [{ id: 'req-inbox-1', kind: 'hook', name: '', text: 'Warn on big files', status: 'pending', createdAt: '', result: '' }];
  fs.writeFileSync(path.join(root, '.agent/state/requests.json'), JSON.stringify(requests), 'utf8');
  var out = childProcess.spawnSync(process.execPath, [INBOX_HOOK], {
    env: Object.assign({}, process.env, { AGENT_ROOT: root }), input: '{"hook_event_name":"UserPromptSubmit"}', encoding: 'utf8'
  });
  assert.strictEqual(out.status, 0, out.stderr);
  var json = JSON.parse(out.stdout);
  assert.strictEqual(json.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.ok(json.hookSpecificOutput.additionalContext.indexOf('req-inbox-1') !== -1);
});

test('inbox hook says nothing when there are no pending requests', function () {
  fs.writeFileSync(path.join(root, '.agent/state/requests.json'), '[]', 'utf8');
  var out = childProcess.spawnSync(process.execPath, [INBOX_HOOK], {
    env: Object.assign({}, process.env, { AGENT_ROOT: root }), input: '{}', encoding: 'utf8'
  });
  assert.strictEqual(out.status, 0);
  assert.strictEqual(out.stdout.trim(), '');
});

function runInbox(eventName) {
  return childProcess.spawnSync(process.execPath, [INBOX_HOOK, eventName], {
    env: Object.assign({}, process.env, { AGENT_ROOT: root }), input: '{}', encoding: 'utf8'
  });
}

function setMode(mode) {
  fs.writeFileSync(path.join(root, '.agent/state/agent.json'), JSON.stringify({ name: '009', mode: mode, model: '' }), 'utf8');
}

test('session start tells the agent which mode is active', function () {
  fs.writeFileSync(path.join(root, '.agent/state/requests.json'), '[]', 'utf8');
  setMode('code-mode');
  var out = runInbox('SessionStart');
  assert.strictEqual(out.status, 0, out.stderr);
  var json = JSON.parse(out.stdout);
  assert.strictEqual(json.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.ok(json.hookSpecificOutput.additionalContext.indexOf('Active mode: code-mode') !== -1);
});

test('a prompt repeats the mode only after it changes', function () {
  fs.writeFileSync(path.join(root, '.agent/state/requests.json'), '[]', 'utf8');
  setMode('code-mode');
  runInbox('SessionStart');
  assert.strictEqual(runInbox('UserPromptSubmit').stdout.trim(), '', 'unchanged mode: silent');
  setMode('plan-mode');
  var changed = JSON.parse(runInbox('UserPromptSubmit').stdout);
  assert.ok(changed.hookSpecificOutput.additionalContext.indexOf('Active mode: plan-mode') !== -1, 'announces the change');
  assert.strictEqual(runInbox('UserPromptSubmit').stdout.trim(), '', 'announced once');
});

test('watch command prints one line for each new pending request and keeps running', async function () {
  fs.writeFileSync(path.join(root, '.agent/state/requests.json'), '[]', 'utf8');
  var watcher = childProcess.spawn(process.execPath, [REQUESTS_TOOL, 'watch'], {
    env: Object.assign({}, process.env, { AGENT_ROOT: root, AGENT_WATCH_INTERVAL_MS: '200' })
  });
  var out = '';
  watcher.stdout.setEncoding('utf8');
  watcher.stdout.on('data', function (d) { out += d; });
  await new Promise(function (r) { setTimeout(r, 400); });
  fs.writeFileSync(path.join(root, '.agent/state/requests.json'), JSON.stringify([
    { id: 'req-watch-1', kind: 'mode', name: '', text: 'Make a review mode', status: 'pending', createdAt: '', result: '' }
  ]), 'utf8');
  await new Promise(function (r) { setTimeout(r, 800); });
  var stillRunning = watcher.exitCode === null;
  watcher.kill();
  assert.ok(stillRunning, 'watch keeps running');
  assert.strictEqual(out.split('req-watch-1').length - 1, 1, 'announced exactly once, got: ' + out);
});

test('skill request rejects an invalid skill name', async function () {
  var res = await call('POST', '/api/requests', { kind: 'skill', name: '../../x', text: 'bad name' });
  assert.strictEqual(res.status, 400);
});

test('mode change request does not modify the mode file', async function () {
  var before = readRel('.agent/modes/plan-mode.md');
  var res = await call('POST', '/api/requests', { kind: 'mode', text: 'Make plan mode also list risks' });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(readRel('.agent/modes/plan-mode.md'), before, 'mode file untouched until the request is processed');
});

test('modes cannot be written through the panel, only changed by processing a request', async function () {
  var before = readRel('.agent/modes/plan-mode.md');
  var edited = await call('PUT', '/api/modes/plan-mode', { content: '# Mode: plan\n\nchanged from UI\n' });
  var created = await call('POST', '/api/modes', { name: 'ui-made', description: 'x' });
  assert.ok(edited.status >= 400, 'PUT rejected, got ' + edited.status);
  assert.ok(created.status >= 400, 'POST rejected, got ' + created.status);
  assert.strictEqual(readRel('.agent/modes/plan-mode.md'), before);
  assert.strictEqual(existsRel('.agent/modes/ui-made.md'), false);
});

// CLAUDE.md is part of the cached prompt prefix. Any byte that changes forces a full cache rewrite,
// so things that change often (requests, the active mode) reach the agent through the inbox hook.
test('CLAUDE.md stays byte-identical when a request arrives', async function () {
  var before = readRel('CLAUDE.md');
  var created = await call('POST', '/api/requests', { kind: 'other', text: 'cache check' });
  assert.strictEqual(created.status, 200);
  assert.strictEqual(readRel('CLAUDE.md'), before, 'CLAUDE.md unchanged');
  assert.strictEqual(before.indexOf('agent-ui:requests'), -1, 'no requests block in CLAUDE.md');
  var id = created.body.state.requests.filter(function (r) { return r.text === 'cache check'; })[0].id;
  await call('DELETE', '/api/requests/' + id);
});

test('CLAUDE.md stays byte-identical when the active mode changes', async function () {
  var before = readRel('CLAUDE.md');
  assert.strictEqual((await call('POST', '/api/agent', { name: '009', mode: 'code-mode', model: '' })).status, 200);
  assert.strictEqual(readRel('CLAUDE.md'), before, 'CLAUDE.md unchanged');
  assert.strictEqual(JSON.parse(readRel('.agent/state/agent.json')).mode, 'code-mode', 'mode saved in state');
  await call('POST', '/api/agent', { name: '009', mode: 'plan-mode', model: '' });
});

test('requests tool lists pending requests and marks one done with a result', async function () {
  var id = (await call('GET', '/api/state')).body.requests[0].id;

  var listed = childProcess.spawnSync(process.execPath, [REQUESTS_TOOL, 'list'], {
    env: Object.assign({}, process.env, { AGENT_ROOT: root }), encoding: 'utf8'
  });
  assert.strictEqual(listed.status, 0, listed.stderr);
  assert.ok(listed.stdout.indexOf(id) !== -1, 'list shows the pending id');

  var done = childProcess.spawnSync(process.execPath, [REQUESTS_TOOL, 'done', id, 'Created warn-large-write hook'], {
    env: Object.assign({}, process.env, { AGENT_ROOT: root }), encoding: 'utf8'
  });
  assert.strictEqual(done.status, 0, done.stderr);

  var state = (await call('GET', '/api/state')).body;
  var req = state.requests.filter(function (r) { return r.id === id; })[0];
  assert.strictEqual(req.status, 'done');
  assert.strictEqual(req.result, 'Created warn-large-write hook');
});

test('a request can be cancelled from the panel', async function () {
  var created = await call('POST', '/api/requests', { kind: 'other', text: 'Cancel me' });
  var id = created.body.state.requests.filter(function (r) { return r.text === 'Cancel me'; })[0].id;
  var res = await call('DELETE', '/api/requests/' + id);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.state.requests.filter(function (r) { return r.id === id; }).length, 0);
});

test('custom hook can be deleted and its script file is removed with it', async function () {
  ensureDir(path.join(root, '.agent/hooks/custom'));
  fs.writeFileSync(path.join(root, '.agent/hooks/custom/demo-hook.js'), 'process.exit(0);\n', 'utf8');
  registerHook('node .agent/hooks/custom/demo-hook.js');
  var hook = findHookByCommand('node .agent/hooks/custom/demo-hook.js');
  assert.ok(hook, 'registered');

  var deleted = await call('DELETE', '/api/hooks/' + hook.id);
  assert.strictEqual(deleted.status, 200);
  assert.strictEqual(existsRel('.agent/hooks/custom/demo-hook.js'), false, 'script removed');
  assert.strictEqual(JSON.stringify(readSettings().hooks.Stop || []).indexOf('demo-hook.js'), -1, 'settings no longer register it');
});

test('deleting a hook whose script is outside custom/ keeps that script', async function () {
  registerHook('node .agent/hooks/post-file-edit.js');
  var hook = findHookByCommand('node .agent/hooks/post-file-edit.js');
  assert.strictEqual((await call('DELETE', '/api/hooks/' + hook.id)).status, 200);
  assert.ok(existsRel('.agent/hooks/post-file-edit.js'), 'shared script is not deleted');
});

test('the panel serves its stylesheet and the page links to it', async function () {
  var css = await call('GET', '/panel.css');
  assert.strictEqual(css.status, 200);
  assert.ok(String(css.body).indexOf('--accent') !== -1, 'design tokens present');
  var html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.indexOf('href="/panel.css"') !== -1, 'page links the stylesheet');
  assert.strictEqual(html.indexOf('<style>'), -1, 'no inline styles left in the page');
});

test('project request is accepted and stored with its brief', async function () {
  var brief = 'Goal: order tracking page\nStack: React 15\nFeatures:\n- list orders';
  var res = await call('POST', '/api/requests', { kind: 'project', name: 'order-tracking', text: brief });
  assert.strictEqual(res.status, 200);
  var req = res.body.state.requests.filter(function (r) { return r.kind === 'project'; })[0];
  assert.strictEqual(req.name, 'order-tracking');
  assert.strictEqual(req.text, brief);
  await call('DELETE', '/api/requests/' + req.id);
});

test('the page keeps the session key from the address, clears the address, and sends the key with every change', function () {
  var html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  var start = html.indexOf('var SESSION_STORE');
  var code = html.slice(start, html.indexOf('var wanted', start));
  function open(hash, stored) {
    var store = stored ? { agent009_session: stored } : {};
    var bar = { hash: hash, pathname: '/' };
    var replaced = [];
    var key = new Function('location', 'localStorage', 'history', code + '; return sessionKey;')(bar,
      { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = v; } },
      { replaceState: function (a, b, url) { replaced.push(url); } });
    return { key: key, store: store, replaced: replaced };
  }
  var token = '0123456789abcdef0123456789abcdef';
  var first = open('#k=' + token);
  assert.strictEqual(first.key, token);
  assert.strictEqual(first.store.agent009_session, token, 'kept for the next visit');
  assert.deepStrictEqual(first.replaced, ['/'], 'the key leaves the address bar');
  assert.strictEqual(open('#requests', token).key, token, 'a later visit uses the kept key');
  assert.strictEqual(open('', '').key, '');
  assert.strictEqual(open('#k=<script>').key, '', 'only a key is read from the address');
  assert.ok(html.indexOf("'X-Agent-Session': sessionKey") !== -1, 'sent with every request');
});

test('a hooks file that is broken stops the panel instead of replacing the hooks with the defaults', function () {
  var dir = makeRoot();
  var out = function () { return childProcess.spawnSync(process.execPath, [UI_SERVER, '--sync'], { env: Object.assign({}, process.env, { AGENT_ROOT: dir }), encoding: 'utf8' }); };
  assert.strictEqual(out().status, 0);
  var settings = fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8');
  fs.writeFileSync(path.join(dir, '.agent', 'state', 'hooks.json'), '[{"event":"Stop",', 'utf8');
  var broken = out();
  assert.notStrictEqual(broken.status, 0);
  assert.ok(broken.stderr.indexOf('hooks.json is not a valid JSON list') !== -1, broken.stderr);
  assert.strictEqual(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'), settings, 'settings untouched');
});

test('overview has a new-project form that sends a project request with the brief', function () {
  var html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.indexOf('ابدأ مشروعاً جديداً') !== -1, 'section title');
  assert.ok(html.indexOf('data-act="project-request"') !== -1, 'send action');
  assert.ok(html.indexOf('id="proj-goal"') !== -1, 'goal field');
});

test('project builder skill exists and says how to build step by step', function () {
  var skill = fs.readFileSync(path.resolve(__dirname, '..', '..', 'skills', 'project-builder.md'), 'utf8');
  assert.ok(skill.indexOf('## Procedure') !== -1);
  assert.ok(skill.indexOf('plan') !== -1 && skill.indexOf('milestone') !== -1);
});

test('overview shows a pending-requests tile and a copy button for the launch command', function () {
  var html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.indexOf('الطلبات المعلّقة') !== -1, 'pending tile');
  assert.ok(html.indexOf('data-act="copy-launch"') !== -1, 'copy action kept');
});

test('skill list in the UI offers a delete button for each skill', function () {
  var html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.indexOf('data-act="skill-delete-item"') !== -1, 'per-row delete control exists');
});

test('built-in hooks cannot be deleted', async function () {
  var res = await call('DELETE', '/api/hooks/commit-check');
  assert.strictEqual(res.status, 400);
});

// ---------- runner ----------

async function main() {
  root = makeRoot();
  var failures = 0;
  try {
    await startServer();
    for (var i = 0; i < tests.length; i++) {
      try {
        await tests[i].fn();
        console.log('PASS  ' + tests[i].name);
      } catch (err) {
        failures++;
        console.log('FAIL  ' + tests[i].name + '\n      ' + String(err.message).split('\n')[0]);
      }
    }
  } finally {
    if (server) { server.kill(); }
  }
  console.log('\n' + (tests.length - failures) + ' passed, ' + failures + ' failed');
  process.exitCode = failures ? 1 : 0;
}

main().catch(function (err) {
  console.error(err);
  if (server) { server.kill(); }
  process.exitCode = 1;
});
