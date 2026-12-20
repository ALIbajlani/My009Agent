#!/usr/bin/env node
// Lists and closes requests written in the control panel.
//
//   node .agent/tools/requests.js list                 pending requests
//   node .agent/tools/requests.js all                  every request, with status
//   node .agent/tools/requests.js done <id> "<result>" mark a request done and record what was built
//   node .agent/tools/requests.js reject <id> "<why>"  mark a request rejected and record why
//   node .agent/tools/requests.js watch               print one line per new pending request, keep running
'use strict';

var fs = require('fs');
var path = require('path');
var server = require(path.resolve(__dirname, '..', 'ui', 'server.js'));

function usage() {
  console.error('Usage: node .agent/tools/requests.js list | all | watch | done <id> "<result>" | reject <id> "<reason>"');
  process.exit(1);
}

function announce(r) {
  var label = r.name ? ' ' + r.name : '';
  console.log('NEW REQUEST ' + r.id + ' (' + r.kind + ')' + label + ': ' + r.text.replace(/\s+/g, ' ').slice(0, 200));
}

// Polls the request file. Each new pending request and each approval is printed once,
// so a monitor can wake the agent for both.
function watch() {
  var interval = Number(process.env.AGENT_WATCH_INTERVAL_MS) || 5000;
  var seen = {};
  function poll() {
    try {
      server.readRequests().forEach(function (r) {
        var key = r.id + ':' + r.status;
        if (seen[key]) { return; }
        if (r.status === 'pending') {
          seen[key] = true;
          announce(r);
        } else if (r.status === 'approved') {
          seen[key] = true;
          console.log('APPROVED ' + r.id + (r.name ? ' (' + r.name + ')' : '') + ': the build can start');
        }
      });
    } catch (err) {
      console.error('watch: ' + err.message);
    }
  }
  console.log('Watching .agent/state/requests.json every ' + interval + ' ms');
  poll();
  setInterval(poll, interval);
}

function print(list) {
  if (list.length === 0) {
    console.log('No requests.');
    return;
  }
  list.forEach(function (r) {
    console.log(r.id + '  [' + r.status + '] (' + r.kind + ') ' + r.createdAt);
    console.log('    ' + r.text.replace(/\n/g, '\n    '));
    if (r.result) { console.log('    -> ' + r.result); }
  });
}

// The plan a request is approved on: PLAN.md for a project, UPDATES/<id>.md for an update.
function planPathFor(request, folder) {
  return request.kind === 'update' ? path.join(folder, 'UPDATES', request.id + '.md') : path.join(folder, 'PLAN.md');
}

// Records the folder and PLAN.md of a project request, then waits for approval in the panel.
function setPlan(id, folderArg) {
  var folder = path.resolve(process.cwd(), folderArg);
  var list = server.readRequests();
  var match = list.filter(function (r) { return r.id === id; })[0];
  if (!match) { console.error('No request with id ' + id); process.exit(2); }
  if (match.kind !== 'project' && match.kind !== 'update') { console.error('Only project and update requests need a plan.'); process.exit(3); }
  var planFile = planPathFor(match, folder);
  if (!fs.existsSync(planFile)) {
    console.error(path.relative(folder, planFile) + ' not found in ' + folder);
    process.exit(4);
  }
  match.status = 'awaiting_approval';
  match.folder = folder;
  server.writeRequests(list);
  server.syncAll();
  console.log(id + ' is awaiting approval in the control panel. Build starts after approval.');
}

function setStatus(id, status, note) {
  var list = server.readRequests();
  var match = list.filter(function (r) { return r.id === id; })[0];
  if (!match) {
    console.error('No request with id ' + id);
    process.exit(2);
  }
  if (status === 'done' && match.kind === 'project') {
    console.error('Project requests are closed by the worker after review: node .agent/tools/worker.js finish ' + id);
    process.exit(3);
  }
  match.status = status;
  match.result = note;
  match.updatedAt = new Date().toISOString();
  server.writeRequests(list);
  server.syncAll();
  console.log(id + ' marked ' + status);
}

var args = process.argv.slice(2);
var command = args[0];

if (command === 'list') {
  print(server.readRequests().filter(function (r) { return r.status === 'pending'; }));
} else if (command === 'all') {
  print(server.readRequests());
} else if (command === 'watch') {
  watch();
} else if (command === 'plan') {
  if (!args[1] || !args[2]) { usage(); }
  setPlan(args[1], args[2]);
} else if (command === 'done' || command === 'reject') {
  if (!args[1] || !args[2]) { usage(); }
  setStatus(args[1], command === 'done' ? 'done' : 'rejected', args.slice(2).join(' '));
} else {
  usage();
}
