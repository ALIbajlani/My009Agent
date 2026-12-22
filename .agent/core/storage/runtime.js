// Runs an entry script on the Node that has SQLite (V2 phase 02). The system `node` may be an old
// one; node-agent009.cmd names the Node this application uses. A script started on a Node without
// SQLite starts itself again on that one, with the same arguments, input and output.
'use strict';

var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');

function hasSqlite() {
  try { require('node:sqlite'); return true; } catch (err) { return false; }
}

// The node.exe that node-agent009.cmd names, or '' when it cannot be found.
function applicationNode() {
  try {
    var launcher = fs.readFileSync(path.resolve(__dirname, '..', '..', '..', 'node-agent009.cmd'), 'utf8');
    var exe = (launcher.match(/"([^"]+node\.exe)"/i) || [])[1] || '';
    return exe && fs.existsSync(exe) ? exe : '';
  } catch (err) { return ''; }
}

// Call first in an entry script. When there is no better Node, the script goes on where it is, and
// the requests are kept in requests.json only.
function ensure() {
  if (hasSqlite()) { return; }
  var exe = applicationNode();
  if (!exe || exe === process.execPath) { return; }
  var child = childProcess.spawnSync(exe, process.argv.slice(1), { stdio: 'inherit' });
  process.exit(child.status === null ? 1 : child.status);
}

module.exports = { ensure: ensure, hasSqlite: hasSqlite, applicationNode: applicationNode };
