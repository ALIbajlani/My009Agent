'use strict';
var assert=require('assert'), fs=require('fs'),os=require('os'),path=require('path');
var sched=require('../../tools/safe-scheduler.js');
var telemetry=require('../telemetry.js');
function test(name,fn){try{fn();console.log('PASS '+name);}catch(e){console.error('FAIL '+name+' '+e.stack);process.exitCode=1;}}
function task(id,deps,files){return {id:id,text:'Implement '+id,dependsOn:deps||[],affectedFiles:files||[]};}
test('independent disjoint tasks share a preview wave',function(){var x=sched.preview({tasks:[task('a',[],['src/a.js']),task('b',[],['src/b.js'])]},2);assert.deepStrictEqual(x.waves[0].tasks,['a','b']);assert.strictEqual(x.parallelExecutionEnabled,false);});
test('same files and case variants never share a wave',function(){var x=sched.preview({tasks:[task('a',[],['SRC/A.js']),task('b',[],['src/a.js'])]},2);assert.strictEqual(x.waves.length,2);});
test('dependencies and unknown file sets are conservative',function(){var x=sched.preview({tasks:[task('a'),task('b',['a'],['src/b.js']),task('c',[],['src/c.js'])]},2);assert.strictEqual(x.waves[0].tasks.length,1);assert.strictEqual(x.waves[0].tasks[0],'a');assert(x.waves.some(function(w){return w.tasks.indexOf('b')!==-1;}));});
test('unsafe paths cannot be scheduled alongside other tasks',function(){var x=sched.preview({tasks:[task('a',[],['../secret']),task('b',[],['src/b.js'])]},2);assert.strictEqual(x.waves[0].tasks.length,1);});
test('bad parallel limits rejected',function(){assert.throws(function(){sched.preview({tasks:[task('a')]},5);});});
test('telemetry closes completed executions but never counts subagents',function(){var root=fs.mkdtempSync(path.join(os.tmpdir(),'agent009-v14-'));var state=path.join(root,'.agent','state');fs.mkdirSync(path.join(root,'.agent'));fs.mkdirSync(state);fs.writeFileSync(path.join(state,'requests.json'),'[]');fs.writeFileSync(path.join(state,'worker-monitor.jsonl'),[
{runId:'1:req:a',requestId:'req',taskId:'a',model:'claude-haiku-5-5',phase:'execution.started',timestamp:'2026-01-01T00:00:00Z'},
{runId:'1:req:a',requestId:'req',taskId:'a',model:'claude-haiku-5-5',phase:'execution.completed',timestamp:'2026-01-01T00:00:02Z'}].map(JSON.stringify).join('\n')+'\n');var d=telemetry.build(root);assert.strictEqual(d.monitor.executions[0].status,'completed');assert.strictEqual(d.monitor.executions[0].durationMs,2000);assert.strictEqual(d.subagents.tracked,false);assert.strictEqual(d.subagents.count,null);});
