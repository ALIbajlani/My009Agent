'use strict';
// Bounded, asynchronous Claude invocation. Not an OS sandbox.
var cp = require('child_process');
var fs = require('fs');
var path = require('path');

function run(options) {
  options = options || {};
  return new Promise(function(resolve, reject) {
    if (!options.cwd || !options.rulesFile || !options.logFile) return reject(Error('cwd, rulesFile and logFile required'));
    var timeoutMs = options.timeoutMs === undefined ? 60 * 60 * 1000 : options.timeoutMs;
    var maxOutputBytes = options.maxOutputBytes === undefined ? 8 * 1024 * 1024 : options.maxOutputBytes;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || !Number.isSafeInteger(maxOutputBytes) || maxOutputBytes < 1024) {
      return reject(Error('Invalid runner limits'));
    }
    var bin = options.bin || process.env.CLAUDE_BIN || 'claude';
    var args = ['-p', '--permission-mode', 'acceptEdits', '--model', options.model || 'sonnet',
      '--output-format', 'json', '--append-system-prompt-file', options.rulesFile];
    // Optional executable argv prefix for direct binaries (e.g. node.exe in tests).
    // Does not invoke a shell or permit .cmd/.bat wrappers on Windows.
    var prefix = options.binArgsPrefix === undefined ? [] : options.binArgsPrefix;
    if (!Array.isArray(prefix) || prefix.some(function(x){return typeof x !== 'string';})) return reject(Error('Invalid binArgsPrefix'));
    args = prefix.concat(args);
    var child;
    try {
      child = cp.spawn(bin, args, {cwd:options.cwd, shell:false, stdio:['pipe','pipe','pipe'], windowsHide:true,
        detached:process.platform !== 'win32'});
    } catch (e) { return reject(e); }
    var chunks = [], errChunks = [], byteCount = 0, stopped = null, closed = false;
    var killWatchdog = null;
    var settled = false;
    function failOnce(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killWatchdog) clearTimeout(killWatchdog);
      reject(error);
    }
    var timer = setTimeout(function(){ stop(Error('Claude execution timed out')); }, timeoutMs);
    function terminateTree() {
      if (!child.pid) return;
      if (process.platform === 'win32') {
        // taskkill terminates descendants too; do not wait indefinitely for it.
        var killer = cp.spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'],
          {stdio:'ignore', windowsHide:true});
        killer.on('error', function(){ try {child.kill();} catch (_) {} });
      } else {
        try {process.kill(-child.pid, 'SIGKILL');} catch (_) { try {child.kill('SIGKILL');} catch (_) {} }
      }
    }
    function stop(error) {
      if (stopped || closed) return;
      stopped = error;
      try { terminateTree(); } catch (e) { /* watchdog still rejects */ }
      // Prevent a permanently pending Promise if Windows never emits close.
      killWatchdog = setTimeout(function(){ failOnce(stopped); }, 5000);
    }
    function collect(chunk, target) {
      if (stopped) return;
      byteCount += chunk.length;
      if (byteCount > maxOutputBytes) return stop(Error('Claude output limit exceeded'));
      target.push(Buffer.from(chunk));
    }
    child.stdout.on('data', function(chunk){collect(chunk,chunks);});
    child.stderr.on('data', function(chunk){collect(chunk,errChunks);});
    child.on('error', function(e){ stop(e); });
    child.stdin.on('error', function(e){ if (e.code !== 'EPIPE') stop(e); });
    child.on('close', function(code, signal) {
      closed = true;
      clearTimeout(timer);
      if (killWatchdog) clearTimeout(killWatchdog);
      if (stopped) return failOnce(stopped);
      if (settled) return;
      settled = true;
      var stdout = Buffer.concat(chunks).toString('utf8');
      var stderr = Buffer.concat(errChunks).toString('utf8');
      try {
        fs.mkdirSync(path.dirname(options.logFile), {recursive:true});
        fs.writeFileSync(options.logFile, stdout + '\n[stderr]\n' + stderr, {encoding:'utf8', flag:'w'});
      } catch (e) { return reject(e); }
      // stdout and stderr are intentionally bounded together, but preserve JSON stdout separately below.
      resolve({code:code === null ? 1 : code, stdout:stdout, stderr:stderr, signal:signal});
    });
    try { child.stdin.end(options.prompt || ''); } catch (e) { stop(e); }
  });
}
module.exports = {run:run};
