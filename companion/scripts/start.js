'use strict';
// Starts the companion with Electron.
//
//   node scripts/start.js [--demo] [--detach] [--agent-root=<folder>]
//
// VS Code and some terminals set ELECTRON_RUN_AS_NODE=1. With it, Electron behaves like plain
// Node and shows no window, so it is removed here. Works with any Node version, including 8.
var spawn = require('child_process').spawn;
var path = require('path');

var root = path.join(__dirname, '..');
var exe = path.join(root, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
var env = Object.assign({}, process.env);
delete env.ELECTRON_RUN_AS_NODE;

var detach = process.argv.indexOf('--detach') !== -1;
var args = [root].concat(process.argv.slice(2).filter(function (a) { return a !== '--detach'; }));
var child = spawn(exe, args, { env: env, stdio: detach ? 'ignore' : 'inherit', detached: detach });
if (detach) {
  child.unref();
} else {
  child.on('exit', function (code) { process.exit(code || 0); });
}
