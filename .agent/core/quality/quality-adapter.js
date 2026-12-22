// The quality check that both build paths run (V2 phase 01D). It runs a fixed test command that
// the operator chose with the request's taskCheck value, never a command written by a model, and
// returns a normalized result. Which checks run is decided by the caller and by profiles.js.
//
// Statuses: PASS, FAIL, SKIPPED, NOT_APPLICABLE, ERROR.
//   SKIPPED is not PASS: a check that did not run proves nothing. It does not block either.
//   FAIL and ERROR block the step. Only FAIL is worth a repair attempt by the model.
'use strict';

var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');

var STATUSES = ['PASS', 'FAIL', 'SKIPPED', 'NOT_APPLICABLE', 'ERROR'];
var DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;
var COMPAT_SCRIPT = path.join(__dirname, '..', '..', 'hooks', 'pre-commit-check.js');

// npm is a .cmd file on Windows, which cannot be started without a shell. The command line is
// fixed text here, so the shell receives nothing from a request or a model.
function commandFor(check, files) {
  if (check === 'npm-test') {
    return process.platform === 'win32' ? [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm test']] : ['npm', ['test']];
  }
  if (check === 'node-test') { return [process.execPath, ['--test']]; }
  // The commit hook's rules, run by hand on the given files. It exits with 2 when a rule is broken.
  if (check === 'compat') { return [process.execPath, [COMPAT_SCRIPT].concat(files || [])]; }
  return null;
}

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function result(options, status, exitCode, output, logged) {
  return { name: options.name || 'taskCheck', status: status, exitCode: exitCode, logPath: logged ? options.logPath : null, output: output || '' };
}

// options: { check, cwd, name, logPath, engineering, depsFrom, timeoutMs, files }
//   check        'npm-test', 'node-test', 'compat' (with files), or empty
//   engineering  false for a request that builds no code
//   depsFrom     a folder whose node_modules the check may use, for a worktree that has none
function run(options) {
  if (options.engineering === false) { return result(options, 'NOT_APPLICABLE', null); }
  if (!options.check) { return result(options, 'SKIPPED', null); }
  var command = commandFor(options.check, options.files);
  if (!command) { return result(options, 'ERROR', null, 'unsupported taskCheck "' + options.check + '" (use npm-test or node-test)'); }

  // CI tells test runners that watch for changes (react-scripts, vitest) to run once and exit.
  var env = Object.assign({}, process.env, { CI: 'true' });
  if (options.depsFrom) {
    var modules = path.join(options.depsFrom, 'node_modules');
    // Windows names the variable "Path"; a second key that differs only in case would be ambiguous.
    var pathKey = Object.keys(process.env).filter(function (key) { return key.toUpperCase() === 'PATH'; })[0] || 'PATH';
    env.NODE_PATH = modules;
    env[pathKey] = path.join(modules, '.bin') + path.delimiter + (process.env[pathKey] || '');
  }
  var child = childProcess.spawnSync(command[0], command[1], {
    cwd: options.cwd, env: env, encoding: 'utf8', shell: false, windowsHide: true,
    timeout: options.timeoutMs || DEFAULT_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024
  });
  var output = String(child.stdout || '') + String(child.stderr || '') + (child.error ? child.error.message : '');
  if (options.logPath) {
    ensureDir(path.dirname(options.logPath));
    fs.writeFileSync(options.logPath, output, 'utf8');
  }
  // No exit code means the check did not finish: it could not start, or it ran out of time.
  // shortcut: on Windows the time limit stops the shell, and the tests it started may run on until
  // they end by themselves; stop the whole process tree when a real project needs it.
  if (child.error || child.status === null) { return result(options, 'ERROR', null, output, true); }
  return result(options, child.status === 0 ? 'PASS' : 'FAIL', child.status, output, true);
}

function passed(check) { return check.status === 'PASS'; }
function blocks(check) { return check.status === 'FAIL' || check.status === 'ERROR'; }

// The row stored in the execution result.
function row(check) {
  return { name: check.name, status: check.status, exitCode: check.exitCode, logPath: check.logPath };
}

module.exports = { STATUSES: STATUSES, run: run, passed: passed, blocks: blocks, row: row };
