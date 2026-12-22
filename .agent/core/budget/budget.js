// The budget of a request (V2 phase 06): how many model calls it may make. A build that reaches
// its budget is paused before the next task, and waits for the user to raise the budget.
//
// The limit comes from the request (budget.maxModelCalls), or from .agent/state/budget.json for
// every request. No limit is set by default. 0 on a request lifts the limit from the file.
'use strict';

var fs = require('fs');
var path = require('path');

var WARN_AT = 0.8;

function limitOf(value) { return typeof value === 'number' && value > 0 && isFinite(value) ? Math.floor(value) : 0; }

// The limits for every request, from the state file. A missing or broken file means no limit.
function defaults(stateDir) {
  try { return JSON.parse(fs.readFileSync(path.join(stateDir, 'budget.json'), 'utf8')) || {}; }
  catch (err) { return {}; }
}

// shortcut: a call is counted from its usage record, so a call that died without reporting usage
// is not counted; count started calls when that gap matters.
function check(request, fallback) {
  var own = request.budget && request.budget.maxModelCalls;
  var max = own === 0 ? 0 : limitOf(own) || limitOf(fallback && fallback.maxModelCalls);
  var used = (request.usage || []).length;
  var state = !max ? 'ok' : used >= max ? 'exceeded' : used >= max * WARN_AT ? 'warning' : 'ok';
  return { state: state, used: used, max: max,
    reason: state === 'ok' ? '' : 'model calls: ' + used + ' of ' + max };
}

module.exports = { check: check, defaults: defaults };
