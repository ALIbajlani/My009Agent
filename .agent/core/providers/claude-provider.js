// Runs the claude command (V2 phase 04). Moved here from worker.js without change.
// CLAUDE_BIN overrides the command; the tests use a stand-in.
'use strict';

var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

// Reads claude's JSON result: the answer text and the real token use of the run.
function parseResult(stdout) {
  try {
    var data = JSON.parse(stdout);
    var u = data.usage || {};
    return {
      text: String(data.result || ''),
      isError: data.is_error === true,
      usage: {
        input: u.input_tokens || 0,
        output: u.output_tokens || 0,
        cacheRead: u.cache_read_input_tokens || 0,
        cacheWrite: u.cache_creation_input_tokens || 0,
        costUsd: data.total_cost_usd || 0
      }
    };
  } catch (err) {
    return { text: stdout, isError: false, usage: null };
  }
}

// Runs claude in print mode. The fixed rules file goes in as an appended system prompt; the task
// goes in on stdin. The raw output goes to a log file.
function run(prompt, cwd, logFile, model, rulesFile, readonly) {
  var bin = process.env.CLAUDE_BIN || 'claude';
  var args = ['-p', '--permission-mode', readonly ? 'plan' : 'acceptEdits', '--model', model, '--output-format', 'json',
    '--append-system-prompt-file', '"' + rulesFile + '"'];
  if (readonly) { args.push('--tools', '""'); }
  var result = childProcess.spawnSync(bin, args, {
    cwd: cwd,
    input: prompt,
    shell: true,
    encoding: 'utf8',
    timeout: 60 * 60 * 1000,
    maxBuffer: 64 * 1024 * 1024
  });
  var output = (result.stdout || '') + (result.stderr || '') + (result.error ? '\n' + result.error.message : '');
  ensureDir(path.dirname(logFile));
  fs.writeFileSync(logFile, output, 'utf8');
  var parsed = parseResult(result.stdout || '');
  var code = result.status === null ? 1 : result.status;
  if (code === 0 && parsed.isError) { code = 1; }
  return { code: code, stdout: parsed.text, usage: parsed.usage };
}

module.exports = { parseResult: parseResult, run: run };
