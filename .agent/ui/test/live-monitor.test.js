'use strict';
var assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
var telemetry=require('../telemetry');
var root=fs.mkdtempSync(path.join(os.tmpdir(),'agent009-live-'));
function mkdir(p){if(fs.existsSync(p))return;mkdir(path.dirname(p));fs.mkdirSync(p)}
function rm(p){if(!fs.existsSync(p))return;var st=fs.statSync(p);if(st.isDirectory()){fs.readdirSync(p).forEach(function(x){rm(path.join(p,x))});fs.rmdirSync(p)}else fs.unlinkSync(p)}
try{
 var dir=path.join(root,'.agent','state');mkdir(dir);
 var file=path.join(dir,'worker-monitor.jsonl');
 var now=new Date().toISOString();
 fs.writeFileSync(file,[JSON.stringify({timestamp:now,requestId:'r1',taskId:'t1',model:'claude-haiku-5-5',phase:'task.started',detail:'started',runId:'100:r1:t1'}),JSON.stringify({timestamp:now,requestId:'r1',taskId:'t1',model:'claude-sonnet-5-5',phase:'task.retry',detail:'retry',runId:'100:r1:t1'})].join('\n')+'\n');
 var x=telemetry.build(root);assert.strictEqual(x.monitor.tasks.length,1);assert.strictEqual(x.monitor.tasks[0].model,'claude-sonnet-5-5');assert.strictEqual(x.monitor.recentUnclosed,1);assert.strictEqual(x.subagents.count,null);console.log('PASS monitor records model escalation without inventing subagent counts');
 fs.appendFileSync(file,JSON.stringify({timestamp:now,requestId:'r1',taskId:'t1',model:'claude-sonnet-5-5',phase:'task.completed',detail:'done',runId:'100:r1:t1'})+'\n');x=telemetry.build(root);assert.strictEqual(x.monitor.recentUnclosed,0);assert.strictEqual(x.monitor.tasks[0].phase,'task.completed');console.log('PASS completed task is no longer shown as unclosed');
 fs.appendFileSync(file,'{malformed\n');x=telemetry.build(root);assert.strictEqual(x.monitor.tasks.length,1);console.log('PASS malformed monitor event does not break dashboard');
}finally{rm(root)}
