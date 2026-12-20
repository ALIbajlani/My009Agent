'use strict';
var assert = require('assert'); var fs = require('fs'); var os = require('os'); var path = require('path');
var telemetry = require('../telemetry');
var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent009-dashboard-'));
var agentDir = path.join(root, '.agent');
fs.mkdirSync(agentDir);
var state = path.join(agentDir, 'state');
fs.mkdirSync(state);
try {
 fs.writeFileSync(path.join(state, 'agent.json'), JSON.stringify({ name: '009', mode: 'plan-mode' }));
 fs.writeFileSync(path.join(state, 'requests.json'), JSON.stringify([{id:'r1',status:'running',kind:'project',text:'Project A',taskCount:3,completedTasks:['t1'],model:'sonnet',usage:[{model:'sonnet',input:100,output:20,costUsd:0.01}]}]));
 fs.writeFileSync(path.join(state, 'events.jsonl'), '{"timestamp":'+Date.now()+',"type":"agent.status","state":"working","activity":"Bash"}\n');
 var result=telemetry.build(root);
 assert.strictEqual(result.summary.running,1); assert.strictEqual(result.summary.tokensIn,100);
 assert.strictEqual(result.requests[0].completedTasks,1); assert.strictEqual(result.requests[0].taskCount,3);
 assert.strictEqual(result.activity.activity,'Bash'); assert.strictEqual(result.subagents.count,null);
 console.log('PASS dashboard telemetry reports recorded data and does not invent subagents');
 fs.writeFileSync(path.join(state, 'events.jsonl'), '{bad json}\n');
 assert.strictEqual(telemetry.build(root).events.length,0);
 console.log('PASS dashboard tolerates malformed event lines');
 fs.writeFileSync(path.join(state, 'requests.json'), '{}');
 assert.strictEqual(telemetry.build(root).summary.total,0);
 console.log('PASS dashboard tolerates invalid request storage');
} finally {
 function removeTree(dir) {
  if (!fs.existsSync(dir)) { return; }
  fs.readdirSync(dir).forEach(function (name) {
   var target = path.join(dir, name);
   if (fs.lstatSync(target).isDirectory()) { removeTree(target); }
   else { fs.unlinkSync(target); }
  });
  fs.rmdirSync(dir);
 }
 removeTree(root);
}
