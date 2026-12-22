// The one place that changes a request's status (V2 phase 01B).
// The panel, requests.js, and the worker call these functions. Each one asks the state machine
// in .agent/core/state-machine for a named transition, with the evidence that transition needs.
// The machine refuses an invalid transition, writes requests.json under a lock, and logs an event.
'use strict';

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var SM = require('../core/state-machine');
var CRITERIA = require('../core/planning/acceptance-criteria.js');

function root() {
  return process.env.AGENT_ROOT ? path.resolve(process.env.AGENT_ROOT) : path.resolve(__dirname, '..', '..');
}

function file() { return path.join(root(), '.agent', 'state', 'requests.json'); }

function sha256(text) { return crypto.createHash('sha256').update(text).digest('hex'); }

function newExecutionId() { return 'exec-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'); }

// A refused change becomes an Error that keeps the machine's code, so callers can show the reason.
function unwrap(result) {
  if (result.ok) { return result.record; }
  var err = new Error(result.explanation || (result.error && result.error.message) || 'request change refused');
  var code = result.error && result.error.code;
  var reason = result.error && result.error.details && result.error.details.reason;
  err.code = code;
  err.status = reason === 'request_not_found' ? 404 : (code === 'VALIDATION_FAILED' ? 400 : 409);
  throw err;
}

function create(input, source) {
  return unwrap(SM.createRequestGuarded({ file: file(), input: input, source: source }));
}

function apply(id, source, request) {
  return unwrap(SM.transitionRequest({ file: file(), requestId: id, source: source, request: request }));
}

// Changes fields that are not part of the lifecycle (model, usage, task plan, and so on).
function patch(id, fields, source) {
  return unwrap(SM.patchRequest({ file: file(), requestId: id, source: source, patch: fields }));
}

function remove(id, source) {
  return unwrap(SM.deleteRequestGuarded({ file: file(), requestId: id, source: source }));
}

// The plan a request is approved on: PLAN.md for a project, UPDATES/<id>.md for an update.
function planFile(request, folder) {
  var dir = folder || request.folder || '';
  return request.kind === 'update' ? path.join(dir, 'UPDATES', request.id + '.md') : path.join(dir, 'PLAN.md');
}

// A request with no plan file on disk is identified by its text, so the gate still has a hash.
function planHash(request, folder) {
  var target = planFile(request, folder);
  if ((folder || request.folder) && fs.existsSync(target)) { return sha256(fs.readFileSync(target)); }
  return sha256('no-plan-file:' + String(request.text || ''));
}

// Evidence for steps after the build started: the plan that was approved. A record from before
// the state machine has no plan object, so its current plan is adopted.
function planEvidence(request) {
  var hash = request.plan && request.plan.contentHash ? request.plan.contentHash : planHash(request);
  return { plan: { contentHash: hash }, planCurrentHash: hash };
}

function withPlan(request, fields) {
  var evidence = planEvidence(request);
  Object.keys(evidence).forEach(function (key) { fields[key] = evidence[key]; });
  return fields;
}

// ---------- named changes ----------

function submitPlan(request, folder, source) {
  var again = request.status === 'rejected' || request.workflowStatus === 'rework';
  var fields = { action: 'submit_plan', plan: { contentHash: planHash(request, folder) }, patch: { folder: folder } };
  if (again) { fields.newPlanVersion = true; }
  return apply(request.id, source, fields);
}

// The user approves what the panel shows now. A plan edited after it was submitted is recorded
// as a new plan version first.
function decide(request, decision, source) {
  var now = new Date().toISOString();
  if (decision !== 'approve') {
    return apply(request.id, source, { action: 'reject', decidedAt: now });
  }
  var hash = planHash(request);
  if (request.plan && request.plan.contentHash && request.plan.contentHash !== hash) {
    apply(request.id, source, { action: 'submit_plan', plan: { contentHash: hash } });
  }
  // The criteria are kept as they were approved: the build may tick or edit the plan file later.
  var target = planFile(request);
  var criteria = request.folder && fs.existsSync(target) ? CRITERIA.parse(fs.readFileSync(target, 'utf8')) : [];
  return apply(request.id, source, { action: 'approve', decidedAt: now, plan: { contentHash: hash }, patch: { acceptanceCriteria: criteria } });
}

// Closes a request that needs no build (a skill, a hook, a mode, an answer).
function complete(request, result, source) {
  return apply(request.id, source, { action: 'complete', patch: { result: result } });
}

function reject(request, reason, source) {
  return apply(request.id, source, { action: 'reject', decidedAt: new Date().toISOString(), patch: { result: reason } });
}

// Starts a build attempt. The plan file is checked against the approved plan here: a plan that
// changed after approval does not run.
function start(request, executionId, fields) {
  var approvedHash = request.plan && request.plan.contentHash ? request.plan.contentHash : planHash(request);
  return apply(request.id, 'worker', { action: 'start_execution', executionId: executionId,
    plan: { contentHash: approvedHash }, planCurrentHash: planHash(request), patch: fields || {} });
}

// Continues a paused or interrupted build attempt. The build may have ticked the plan file, so
// the plan is the approved one, as for every step after the start.
function resume(request, executionId, fields) {
  return apply(request.id, 'worker', withPlan(request, { action: 'start_execution', executionId: executionId, patch: fields || {} }));
}

function pause(request) {
  return apply(request.id, 'worker', withPlan(request, { action: 'pause', patch: { pauseRequested: false } }));
}

// `evidence`: { reason: 'worker_dead' | 'lease_expired', detectedAt, detail }.
function interrupt(request, evidence) {
  return apply(request.id, 'worker', withPlan(request, { action: 'interrupt', interruptionEvidence: evidence }));
}

function cancel(request, reason, source) {
  return apply(request.id, source, { action: 'cancel', patch: { result: reason } });
}

// `error` follows the error contract (see core/execution/policy.js failure()).
function fail(request, executionId, error, fields) {
  var extra = fields || {};
  extra.result = error.message;
  return apply(request.id, 'worker', withPlan(request, { action: 'fail', executionId: executionId, patch: extra, error: error }));
}

function built(request, artifact, fields) {
  return apply(request.id, 'worker', withPlan(request, { action: 'complete_build', executionId: artifact.executionId, artifact: artifact, patch: fields || {} }));
}

// `artifact` is what was reviewed. It replaces the build's artifact, because fixes made after a
// blocking review change the tree. `parsed` comes from core/review/review-result.js parse().
function reviewed(request, artifact, parsed, fields) {
  var review = { verdict: parsed.verdict, format: parsed.format };
  ['summary', 'issues', 'requirements'].forEach(function (key) { if (parsed[key] !== undefined) { review[key] = parsed[key]; } });
  if (parsed.verdict === 'NONE') {
    review.error = parsed.error;
  } else {
    review.reviewedIdentity = artifact.identity;
    if (artifact.identity.kind === 'tree') { review.reviewedTree = artifact.identity.sha; } else { review.parallelCommit = artifact.identity.sha; }
  }
  return apply(request.id, 'worker', withPlan(request, { action: 'review', artifact: artifact, review: review, patch: fields || {} }));
}

function finish(request, commitSha, fields) {
  var change = withPlan(request, { action: 'finish', patch: fields || {} });
  if (commitSha) { change.commitSha = commitSha; }
  return apply(request.id, 'worker', change);
}

// The execution a record belongs to. A record built before the state machine has none.
function executionOf(request) {
  return request.artifact && request.artifact.executionId ? request.artifact.executionId : newExecutionId();
}

module.exports = {
  file: file, create: create, patch: patch, remove: remove, planFile: planFile, planHash: planHash,
  newExecutionId: newExecutionId, executionOf: executionOf, submitPlan: submitPlan, decide: decide,
  complete: complete, reject: reject, start: start, resume: resume, pause: pause, interrupt: interrupt, cancel: cancel, fail: fail, built: built, reviewed: reviewed, finish: finish
};
