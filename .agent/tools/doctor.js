#!/usr/bin/env node
// Read-only health check of the agent (V2 phase 01F). It reports; it never writes or repairs.
//
//   node .agent/tools/doctor.js          one line for each check
//   node .agent/tools/doctor.js --json   the same as JSON
//
// Exit code 0: ready (warnings allowed). Exit code 1: at least one check failed.
// It runs no command of a target project and makes no model call.
'use strict';

if (require.main === module) { require('../core/storage/runtime.js').ensure(); }

var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');
var ADAPTER = require('../core/state-machine/legacy-state-adapter.js');
var STORE = require('../core/storage/request-store.js');

var PARALLEL_NODE = 18;
var STUCK_AFTER_MS = 2 * 60 * 60 * 1000;   // a build is stopped after one hour, so two means stuck

function root() {
  return process.env.AGENT_ROOT ? path.resolve(process.env.AGENT_ROOT) : path.resolve(__dirname, '..', '..');
}

function row(name, status, message) { return { name: name, status: status, message: message }; }

function checkVersion(base) {
  try { return row('version', 'OK', 'agent ' + fs.readFileSync(path.join(base, '.agent', 'VERSION'), 'utf8').trim().slice(0, 40)); }
  catch (err) { return row('version', 'WARN', 'no .agent/VERSION file: run the installer again to upgrade this copy'); }
}

function checkNode() {
  var major = Number(process.versions.node.split('.')[0]);
  var sqlite = false;
  try { require('node:sqlite'); sqlite = true; } catch (err) { sqlite = false; }
  var note = 'Node ' + process.version + '; node:sqlite ' + (sqlite ? 'available' : 'not available') + '';
  if (major < PARALLEL_NODE) {
    return row('node', 'WARN', note + '. parallel-build and the node:test suites need Node ' + PARALLEL_NODE + ' or newer: use node-agent009.cmd');
  }
  return row('node', 'OK', note);
}

function checkGit() {
  var result = childProcess.spawnSync('git', ['--version'], { encoding: 'utf8' });
  if (result.status !== 0) { return row('git', 'FAIL', 'git is not available. Install git and put it on the path.'); }
  return row('git', 'OK', String(result.stdout).trim());
}

// Looks for the claude command without starting it.
function checkClaude() {
  if (process.env.CLAUDE_BIN) { return row('claude', 'OK', 'set by CLAUDE_BIN'); }
  var finder = process.platform === 'win32' ? 'where' : 'which';
  var result = childProcess.spawnSync(finder, ['claude'], { encoding: 'utf8' });
  if (result.status !== 0) { return row('claude', 'FAIL', 'the claude command was not found. Install Claude Code, or set CLAUDE_BIN.'); }
  return row('claude', 'OK', String(result.stdout).split(/\r?\n/)[0]);
}

// Every hook in the settings must point to a script that exists.
function checkHooks(base) {
  var file = path.join(base, '.claude', 'settings.json');
  if (!fs.existsSync(file)) { return row('hooks', 'WARN', 'no .claude/settings.json. Run: node .agent/ui/server.js --sync'); }
  var settings;
  try { settings = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (err) { return row('hooks', 'FAIL', '.claude/settings.json is not valid JSON: ' + err.message); }
  var missing = [];
  var count = 0;
  Object.keys(settings.hooks || {}).forEach(function (event) {
    (settings.hooks[event] || []).forEach(function (group) {
      (group.hooks || []).forEach(function (hook) {
        var script = (String(hook.command || '').match(/^node\s+(\S+)/) || [])[1];
        if (!script) { return; }
        count++;
        if (!fs.existsSync(path.resolve(base, script))) { missing.push(script); }
      });
    });
  });
  if (missing.length) { return row('hooks', 'FAIL', 'hook scripts not found: ' + missing.join(', ')); }
  return row('hooks', 'OK', count + ' hook commands, every script exists');
}

function checkState(base, now) {
  var file = path.join(base, '.agent', 'state', 'requests.json');
  if (!fs.existsSync(file)) { return [row('state', 'OK', 'no requests yet')]; }
  var list;
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (err) { return [row('state', 'FAIL', 'requests.json cannot be read (' + err.message + '). It was not changed. Restore it from a backup or fix the JSON by hand.')]; }
  if (!Array.isArray(list)) { return [row('state', 'FAIL', 'requests.json is not a list. It was not changed.')]; }

  var unknown = [];
  var warned = 0;
  var stuck = [];
  list.forEach(function (record) {
    var view = ADAPTER.adapt(record);
    var id = record && record.id ? record.id : '(no id)';
    if (!view.axes || view.legacy.interpretation === 'unknown') { unknown.push(id + ' (status: ' + String(record && record.status) + ')'); }
    else if (view.legacy.warnings.length) { warned++; }
    var at = Date.parse((record && (record.updatedAt || record.createdAt)) || '');
    if (record && record.status === 'running' && at && now - at > STUCK_AFTER_MS) { stuck.push(id); }
  });

  var rows = [];
  if (unknown.length) { rows.push(row('state', 'WARN', list.length + ' requests; not understood, kept read-only: ' + unknown.join(', '))); }
  else { rows.push(row('state', 'OK', list.length + ' requests readable' + (warned ? '; ' + warned + ' old records read with notes' : ''))); }
  if (stuck.length) { rows.push(row('stuck', 'WARN', 'running for more than two hours: ' + stuck.join(', ') + '. Nothing was changed. Run: node .agent/tools/worker.js recover')); }
  return rows;
}

function checkDatabase(base) {
  var file = path.join(base, '.agent', 'state', 'requests.json');
  if (!STORE.available()) { return row('database', 'WARN', 'this Node has no SQLite, so requests are kept in requests.json only. Use node-agent009.cmd'); }
  if (!fs.existsSync(STORE.dbFile(file))) { return row('database', 'OK', 'not created yet; the first change to a request creates it'); }
  var status;
  try { status = STORE.status(file); }
  catch (err) { return row('database', 'FAIL', 'the database cannot be opened: ' + err.message + '. requests.json and .agent/state/backup/ hold copies.'); }
  if (status.integrity !== 'ok') { return row('database', 'FAIL', 'integrity check: ' + status.integrity); }
  var note = status.requests + ' requests, ' + status.events + ' events, integrity ok';
  if (status.mirrorInStep === false) { return row('database', 'WARN', note + '; requests.json differs and will be taken in by the next change'); }
  return row('database', 'OK', note);
}

function run(now) {
  var base = root();
  var rows = [checkVersion(base), checkNode(), checkGit(), checkClaude(), checkHooks(base)].concat(checkState(base, now || Date.now()));
  rows.push(checkDatabase(base));
  var failed = rows.some(function (r) { return r.status === 'FAIL'; });
  return { ready: !failed, checks: rows };
}

module.exports = { run: run, checkHooks: checkHooks, checkState: checkState };

if (require.main === module) {
  var report = run();
  if (process.argv.indexOf('--json') !== -1) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    report.checks.forEach(function (r) { console.log((r.status + '        ').slice(0, 8) + r.name + ': ' + r.message); });
    console.log(report.ready ? '\nREADY' : '\nNOT READY: fix the FAIL lines above.');
  }
  process.exitCode = report.ready ? 0 : 1;
}
