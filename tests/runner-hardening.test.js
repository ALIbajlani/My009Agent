'use strict';
var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var runner = require('../.agent/tools/async-claude-runner.js');
var dir = fs.mkdtempSync(path.join(os.tmpdir(),'agent009-runner-'));
var fake = process.execPath;
fs.writeFileSync(path.join(dir,'fake.js'), "var mode=process.env.AGENT009_TEST_MODE; if(mode==='hang')setInterval(function(){},1000);else if(mode==='flood')process.stdout.write('x'.repeat(200000));else {process.stdout.write(JSON.stringify({result:'ok'}));process.stderr.write('note');}");
var rules = path.join(dir,'rules.md'); fs.writeFileSync(rules,'test');
function opts(n){return {cwd:dir,rulesFile:rules,logFile:path.join(dir,n+'.log'),bin:fake,binArgsPrefix:[path.join(dir,'fake.js')],timeoutMs:1000,maxOutputBytes:4096,prompt:'test'};}
(async function(){
 try {
  process.env.AGENT009_TEST_MODE='normal';
  var r=await runner.run(opts('normal')); assert.strictEqual(r.code,0);assert.strictEqual(JSON.parse(r.stdout).result,'ok');assert.strictEqual(r.stderr,'note');
  process.env.AGENT009_TEST_MODE='flood';
  await assert.rejects(runner.run(opts('flood')),/output limit/);
  process.env.AGENT009_TEST_MODE='hang';
  await assert.rejects(runner.run(opts('hang')),/timed out/);
  console.log('PASS: async runner normal output, bounded output, timeout');
 } catch(e){console.error(e.stack);process.exitCode=1;} finally {delete process.env.AGENT009_TEST_MODE;fs.rmSync(dir,{recursive:true,force:true});}
})();
