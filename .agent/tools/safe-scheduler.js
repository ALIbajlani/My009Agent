'use strict';
// Groups the tasks of a plan into waves that touch different files. It runs nothing itself:
// worker.js uses it for preview-schedule and for parallel-build.
var TASKS = require('./task-decomposer.js');
function normalizeFile(file) {
  if (typeof file !== 'string' || !file || file.indexOf('\0') !== -1) { return null; }
  var p = file.replace(/\\/g, '/');
  if (p.charAt(0) === '/' || /^[A-Za-z]:/.test(p) || p.split('/').some(function (x) { return x === '..' || x === '.' || !x; })) { return null; }
  return p.toLowerCase();
}
function preview(plan, maxParallel) {
  var tasks = TASKS.validate(plan);
  var limit = Number(maxParallel || 2);
  if (!isFinite(limit) || Math.floor(limit) !== limit || limit < 1 || limit > 4) { throw Error('maxParallel must be 1-4'); }
  var pending = tasks.slice(), done = {}, waves = [];
  while (pending.length) {
    var ready = pending.filter(function (t) { return t.dependsOn.every(function (d) { return done[d]; }); });
    if (!ready.length) { throw Error('no ready tasks'); }
    var selected = [], locked = {}, reasons = {};
    var unknown = ready.filter(function (t) { var files = t.affectedFiles || []; return !files.length || files.some(function (f) { return !normalizeFile(f); }); });
    if (unknown.length) {
      reasons[unknown[0].id] = 'exclusive-unknown-files';
      waves.push({tasks:[unknown[0].id],exclusive:true,deferred:reasons});
      done[unknown[0].id] = true;
      pending = pending.filter(function (t) { return !done[t.id]; });
      continue;
    }
    ready.forEach(function (t) {
      var files = (t.affectedFiles || []).map(normalizeFile);
      // Unknown paths are never treated as safe for concurrent execution.
      if (!files.length || files.some(function (f) { return !f; })) { reasons[t.id] = 'unknown-or-unsafe-files'; return; }
      if (selected.length >= limit) { reasons[t.id] = 'capacity'; return; }
      if (files.some(function (f) { return Object.keys(locked).some(function (other) { return other === f || other.indexOf(f + '/') === 0 || f.indexOf(other + '/') === 0; }); })) { reasons[t.id] = 'file-conflict'; return; }
      selected.push(t);
      files.forEach(function (f) { locked[f] = true; });
    });
    if (!selected.length) { selected.push(ready[0]); reasons[ready[0].id] = 'exclusive-unknown-files'; }
    waves.push({ tasks: selected.map(function (t) { return t.id; }), exclusive: selected.length === 1 && !!reasons[selected[0].id], deferred: reasons });
    selected.forEach(function (t) { done[t.id] = true; });
    pending = pending.filter(function (t) { return !done[t.id]; });
  }
  return {mode:'preview-only', parallelExecutionEnabled:false, maxParallel:limit, waves:waves};
}
module.exports = {preview:preview, normalizeFile:normalizeFile};
