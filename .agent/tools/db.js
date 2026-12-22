#!/usr/bin/env node
// Looks into the requests database (V2 phase 02). Read-only.
//
//   node .agent/tools/db.js status           the database file, its integrity check, and the counts
//   node .agent/tools/db.js export [file]    the stored requests as JSON, printed or written to a file
//
// There is no import command: an old or edited requests.json is taken in by the next change to a
// request, after a backup in .agent/state/backup/.
'use strict';

if (require.main === module) { require('../core/storage/runtime.js').ensure(); }

var fs = require('fs');
var path = require('path');
var STORE = require('../core/storage/request-store.js');

var root = process.env.AGENT_ROOT ? path.resolve(process.env.AGENT_ROOT) : path.resolve(__dirname, '..', '..');
var file = path.join(root, '.agent', 'state', 'requests.json');
var command = process.argv[2];

if (!STORE.available()) {
  console.error('This Node (' + process.version + ') has no SQLite. Run: node-agent009.cmd .agent/tools/db.js ' + (command || 'status'));
  process.exit(2);
}
if (!fs.existsSync(STORE.dbFile(file))) {
  console.error('No database yet. It is created by the first change to a request.');
  process.exit(3);
}

if (command === 'status') {
  console.log(JSON.stringify(STORE.status(file), null, 2));
} else if (command === 'export') {
  var text = STORE.textOf(STORE.exportList(file));
  if (process.argv[3]) { fs.writeFileSync(path.resolve(process.argv[3]), text, 'utf8'); console.log('Written: ' + path.resolve(process.argv[3])); }
  else { process.stdout.write(text); }
} else {
  console.error('Usage: node .agent/tools/db.js status | export [file]');
  process.exit(1);
}
