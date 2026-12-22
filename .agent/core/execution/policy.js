// Policies that the serial and the parallel build share (V2 phase 01C): the limits, the plan line
// and the approved rules in a task prompt, the retry with a stronger model, the error record, and
// the normalized result of a build. The worker calls these from both build paths.
'use strict';

var path = require('path');
var MEMORY = require(path.join(__dirname, '..', '..', 'tools', 'memory.js'));
var ROUTE = require(path.join(__dirname, '..', '..', 'tools', 'route.js'));

var LIMITS = Object.freeze({
  maxParallel: 2,          // parallel tasks in one wave
  escalationRetries: 1,    // retries of a failed task, each with the next stronger model
  reviewLimit: 60000,      // largest diff, in characters, that a review accepts
  runTimeoutMs: 60 * 60 * 1000
});

function planFileOf(request) {
  return request.kind === 'update' ? 'UPDATES/' + request.id + '.md' : 'PLAN.md';
}

// The line that ties a subtask to the plan the user approved.
function planReference(request) {
  return 'Follow the approved project plan: ' + planFileOf(request);
}

// The rules the user approved that fit this step. They go in the message, not in the rules file,
// so the cached prefix stays the same. Memory that cannot be read gives no rules, never an error.
function memoryBlock(request, folder, step) {
  try {
    var files = (step && step.affectedFiles) || [];
    var rules = MEMORY.activeRules({ kinds: [request.kind], projects: [folder], files: files, filesUnknown: !files.length });
    var block = MEMORY.rulesBlock(rules);
    // A count that cannot be written must not stop a build.
    // The block has a size limit, so count only the rules that are in it.
    if (block) { try { MEMORY.recordUse(rules.filter(function (r) { return block.indexOf(r.rule) !== -1; })); } catch (err) { /* information only */ } }
    return block ? '\n\n' + block : '';
  } catch (err) { return ''; }
}

// The model for the next attempt of a failed task, or null when it should not be retried.
function retryModel(model, attemptsDone) {
  if (attemptsDone > LIMITS.escalationRetries) { return null; }
  var next = ROUTE.escalate(model);
  return next === model ? null : next;
}

// The model that repairs a task whose quality check failed, or null. Only a FAIL is repaired: an
// ERROR (unknown check, time limit, could not start) is not something a model can fix in the code.
function repairModel(model, check) {
  if (check.status !== 'FAIL') { return null; }
  var next = ROUTE.escalate(model);
  return next === model ? null : next;
}

function repairPrompt(prompt, checkOutput) {
  return prompt + '\nQuality gate failed. Repair this task without undoing previous work. Test output:\n' + String(checkOutput || '').slice(-8000);
}

// A failure in the shape of the error contract.
function failure(message, code) {
  return { code: code || 'WORKSPACE_ERROR', message: String(message || 'build failed').slice(0, 1900), phase: 'build',
    category: code === 'QUALITY_FAILED' ? 'TEST' : null, recoverable: true, details: {} };
}

// The normalized result of one build attempt, the same shape for both strategies. A check that
// did not run is listed as SKIPPED: nothing is left out silently.
function executionResult(input) {
  var artifact = input.artifact || {};
  var workspace = input.workspace || {};
  var out = {
    schemaVersion: '1.0',
    executionId: input.executionId,
    requestId: input.requestId,
    strategy: input.strategy,
    planId: input.planId || null,
    status: input.status,
    identity: {
      branch: artifact.branch || null,
      baseBranch: artifact.baseBranch || null,
      baseCommit: artifact.baseCommit || null,
      identity: artifact.identity || null,
      commitSha: artifact.commitSha || null,
      treeSha: artifact.treeSha || null
    },
    tasks: input.tasks || [],
    quality: input.quality && input.quality.length ? input.quality : [{ name: 'taskCheck', status: 'SKIPPED', exitCode: null, logPath: null }],
    error: input.error || null,
    startedAt: input.startedAt,
    finishedAt: new Date().toISOString(),
    workspace: { ref: workspace.ref || null, cleaned: workspace.cleaned !== false }
  };
  if (workspace.cleanupWarning) { out.workspace.cleanupWarning = String(workspace.cleanupWarning).slice(0, 2000); }
  return out;
}

module.exports = { LIMITS: LIMITS, planFileOf: planFileOf, planReference: planReference, memoryBlock: memoryBlock,
  retryModel: retryModel, repairModel: repairModel, repairPrompt: repairPrompt, failure: failure, executionResult: executionResult };
