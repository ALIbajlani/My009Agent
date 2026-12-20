#!/usr/bin/env node
// Validated task DAG for approved project work. Does not generate or approve plans.
'use strict';
var fs = require('fs');
var path = require('path');
var ROUTE = require('./route.js');
var ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
function validate(plan) {
  if (!plan || !Array.isArray(plan.tasks) || !plan.tasks.length || plan.tasks.length > 50) { throw Error('plan.tasks must contain 1-50 tasks'); }
  var seen = {}, tasks = plan.tasks.map(function (raw) {
    if (!raw || typeof raw.id !== 'string' || !ID.test(raw.id) || seen[raw.id]) { throw Error('invalid or duplicate task id'); }
    seen[raw.id] = true;
    if (typeof raw.text !== 'string' || !raw.text.trim() || raw.text.length > 5000) { throw Error('invalid task text: ' + raw.id); }
    if (raw.dependsOn !== undefined && !Array.isArray(raw.dependsOn)) { throw Error('dependsOn must be an array'); }
    if (raw.affectedFiles !== undefined && (!Array.isArray(raw.affectedFiles) || raw.affectedFiles.length > 100 || raw.affectedFiles.some(function (f) { return typeof f !== 'string' || !f || f.length > 300; }))) { throw Error('invalid affectedFiles'); }
    var deps = raw.dependsOn || [];
    if (deps.some(function (d) { return typeof d !== 'string'; }) || new Set(deps).size !== deps.length) { throw Error('invalid dependencies: ' + raw.id); }
    return { id: raw.id, text: raw.text.trim(), dependsOn: deps.slice(), affectedFiles: raw.affectedFiles || [] };
  });
  tasks.forEach(function (t) { t.dependsOn.forEach(function (d) { if (!seen[d] || d === t.id) { throw Error('unknown/self dependency ' + d + ' in ' + t.id); } }); });
  var ordered = [], done = {};
  while (ordered.length < tasks.length) {
    var ready = tasks.filter(function (t) { return !done[t.id] && t.dependsOn.every(function (d) { return done[d]; }); });
    if (!ready.length) { throw Error('cyclic dependencies'); }
    ready.forEach(function (t) { done[t.id] = true; ordered.push(t); });
  }
  return ordered;
}
function summarize(plan) {
  return validate(plan).map(function (task) {
    var choice = ROUTE.route({ kind: 'build', text: task.text, affectedFiles: task.affectedFiles });
    return { id: task.id, dependsOn: task.dependsOn, tier: choice.tier, model: choice.model, text: task.text };
  });
}
function load(file) { return validate(JSON.parse(fs.readFileSync(file, 'utf8'))); }
module.exports = { validate: validate, summarize: summarize, load: load };
if (require.main === module) {
  try {
    var file = process.argv[2];
    if (!file) { throw Error('Usage: node .agent/tools/task-decomposer.js <approved-tasks.json>'); }
    console.log(JSON.stringify(summarize(JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'))), null, 2));
  } catch (err) { console.error(err.message); process.exit(1); }
}
