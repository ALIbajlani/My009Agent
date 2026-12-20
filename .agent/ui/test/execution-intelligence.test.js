'use strict';
var assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
var telemetry=require('../telemetry');
var root=fs.mkdtempSync(path.join(os.tmpdir(),'agent009-intel-'));
function mkdir(p){if(fs.existsSync(p))return;mkdir(path.dirname(p));fs.mkdirSync(p)}
function rm(p){if(!fs.existsSync(p))return;var s=fs.lstatSync(p);if(s.isDirectory()){fs.readdirSync(p).forEach(function(n){rm(path.join(p,n))});fs.rmdirSync(p)}else fs.unlinkSync(p)}
try{
 var state=path.join(root,'.agent','state'),project=path.join(root,'project');mkdir(state);mkdir(project);
 fs.writeFileSync(path.join(project,'TASKS.json'),JSON.stringify({tasks:[{id:'setup',text:'Create setup',dependsOn:[]},{id:'build',text:'Build feature',dependsOn:['setup']}]}));
 fs.writeFileSync(path.join(state,'requests.json'),JSON.stringify([{id:'req1',folder:project,taskPlanFile:'TASKS.json',completedTasks:['setup'],status:'running',usage:[{model:'claude-haiku-5-5',input:120,output:30,costUsd:0.02},{model:'claude-sonnet-5-5',input:40,output:10,costUsd:0.03}]}]));
 var now=new Date().toISOString(),past=new Date(Date.now()-3000).toISOString();
 fs.writeFileSync(path.join(state,'worker-monitor.jsonl'),[
 {requestId:'req1',taskId:'setup',runId:'1:req1:setup',phase:'task.started',model:'claude-haiku-5-5',timestamp:past},
 {requestId:'req1',taskId:'setup',runId:'1:req1:setup',phase:'task.completed',model:'claude-haiku-5-5',timestamp:now},
 {requestId:'req1',taskId:'build',runId:'1:req1:build',phase:'task.started',model:'claude-sonnet-5-5',timestamp:now}
 ].map(JSON.stringify).join('\n')+'\n');
 var x=telemetry.build(root).intelligence[0];
 assert.strictEqual(x.tasks.length,2);assert.deepStrictEqual(x.tasks[1].dependsOn,['setup']);assert.strictEqual(x.tasks[0].status,'completed');assert.strictEqual(x.tasks[1].status,'unconfirmed');assert(x.tasks[0].durationMs>=0);console.log('PASS DAG dependencies and recorded task durations');
 assert.strictEqual(x.models.length,2);assert.strictEqual(x.models[0].input,120);assert.strictEqual(x.models[1].costUsd,0.03);assert.strictEqual(x.events.length,3);console.log('PASS model usage and timeline are request-scoped');
 fs.writeFileSync(path.join(project,'TASKS.json'),'{bad json');x=telemetry.build(root).intelligence[0];assert.strictEqual(x.hasPlan,false);assert.strictEqual(x.events.length,3);console.log('PASS malformed DAG does not break event timeline');
 fs.writeFileSync(path.join(state,'requests.json'),JSON.stringify([{id:'req2',folder:project,taskPlanFile:'../secret.json'}]));x=telemetry.build(root).intelligence[0];assert.strictEqual(x.hasPlan,false);console.log('PASS traversal paths are rejected');
 var html=fs.readFileSync(path.join(__dirname,'..','dashboard.html'),'utf8');assert(html.indexOf('intel-dag')>=0&&html.indexOf('intel-timeline')>=0&&html.indexOf('intel-search')>=0);console.log('PASS dashboard includes DAG, search and timeline panels');
}finally{rm(root)}
