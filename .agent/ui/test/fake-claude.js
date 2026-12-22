#!/usr/bin/env node
// Stands in for the claude CLI in tests. It reads the task from stdin and mirrors the real CLI:
//   --model <id>                      logged to FAKE_CALL_LOG as "model=<id>"
//   --append-system-prompt-file <p>   logged as "system=<p>"; its text counts as part of the prompt
//   --output-format json              prints a result object with token usage, like the real CLI
// FAKE_FAIL_MODEL makes a build fail for that model. A review gets a verdict line.
'use strict';

var fs = require('fs');

var args = process.argv.slice(2);
function option(name) {
  var at = args.indexOf(name);
  return at !== -1 ? args[at + 1] : '';
}

var model = option('--model');
var systemFile = option('--append-system-prompt-file');
var json = option('--output-format') === 'json';
var system = systemFile && fs.existsSync(systemFile) ? fs.readFileSync(systemFile, 'utf8') : '';
var prompt = system + '\n' + fs.readFileSync(0, 'utf8');

if (process.env.FAKE_CALL_LOG) {
  fs.appendFileSync(process.env.FAKE_CALL_LOG, 'model=' + model + '\n' + (systemFile ? 'system=' + systemFile + '\n' : ''), 'utf8');
}

function finish(text) {
  if (json) {
    console.log(JSON.stringify({
      type: 'result', subtype: 'success', is_error: false, result: text,
      total_cost_usd: 0.002,
      usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 900, cache_creation_input_tokens: 100 }
    }));
  } else {
    console.log(text);
  }
  process.exit(0);
}

if (process.env.FAKE_PROMPT_LOG) { fs.appendFileSync(process.env.FAKE_PROMPT_LOG, prompt + '\n', 'utf8'); }

if (/memory distiller/.test(prompt)) {
  finish(process.env.FAKE_LESSONS || '{"lessons":[]}');
}

if (/read-only task planner/.test(prompt)) {
  finish(process.env.FAKE_PLAN_JSON || JSON.stringify({ tasks: [{ id: 'one', text: 'Fix the typo in the footer text.', dependsOn: [], affectedFiles: ['footer.js'] }] }));
}

if (/Review the changes/.test(prompt)) {
  // FAKE_REVIEW_WRITES: a reviewer that changes a file, which it must not do.
  if (process.env.FAKE_REVIEW_WRITES) { fs.writeFileSync(process.env.FAKE_REVIEW_WRITES, 'changed by the reviewer\n', 'utf8'); }
  finish(process.env.STUB_VERDICT || 'VERDICT: OK');
}

// FAKE_HANG_ON: a build whose prompt has this text waits FAKE_HANG_MS first, so a test can pause
// or kill the worker in the middle of a task.
if (process.env.FAKE_HANG_ON && prompt.indexOf(process.env.FAKE_HANG_ON) !== -1) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(process.env.FAKE_HANG_MS || 3000));
}

if (process.env.FAKE_FAIL_MODEL && process.env.FAKE_FAIL_MODEL === model) {
  console.error('fake failure for ' + model);
  process.exit(1);
}

if (process.env.FAKE_FAIL_ALL) {
  console.error('fake failure for every model');
  process.exit(1);
}

// A parallel subtask may change only the files it declares, so write exactly those.
var declared = prompt.match(/^Affected files: (.+)$/m);
if (declared) {
  declared[1].split(', ').forEach(function (name) { fs.writeFileSync(name, 'built by fake claude with ' + model + '\n', 'utf8'); });
  finish('fake claude ran');
}

fs.writeFileSync('built.txt', 'built by fake claude\n', 'utf8');
finish('fake claude ran');
