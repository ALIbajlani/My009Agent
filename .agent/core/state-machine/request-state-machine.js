'use strict';

/**
 * Deterministic request State Machine (PHASE 01B).
 *
 * Uses the approved four-axis domain model, STATE-MODEL-V2.md (kept in the git history: `git show fd15313:development/STATE-MODEL-V2.md`),
 * and reuses the PHASE 01A
 * contracts (validate, errors, events, workflow-profiles, request-contract, consistency-rules).
 *
 * Public operations:
 *   createRequestState(input, options)  build a canonical new request record + request.created event
 *   validateTransition(record, request) { valid, errors, violations, transitions, events, ... }
 *   canTransition(record, request)      boolean shorthand
 *   transition(record, request)         structured transition result (pure; never mutates input)
 *   getAllowedTransitions(record)       reachable targets per axis for the record's profile
 *   isTerminal(record, axis?)           explicit terminal state checks
 *   explainTransitionFailure(source)    human-readable explanation of a rejected transition
 *   checkDelete(record)                 deletion guard (non-active states only; F-SM-006)
 *
 * All calculations are pure and deterministic: timestamps/event ids are supplied by the caller, the
 * original record is never mutated, and transition calculation is independent from event persistence.
 */

var validator = require('../contracts/validate.js');
var eventsContract = require('../contracts/events.js');
var profiles = require('../contracts/workflow-profiles.js');
var requestContract = require('../contracts/request-contract.js');
var consistency = require('../contracts/consistency-rules.js');
var rules = require('./transition-rules.js');
var resultBuilder = require('./transition-result.js');
var adapter = require('./legacy-state-adapter.js');
var actions = require('./lifecycle-actions.js');

var REQUEST_ID_RE = /^req-[A-Za-z0-9-]+$/;
var EVENT_ID_RE = /^evt-[A-Za-z0-9-]+$/;
var AXIS_FIELDS = ['workflowStatus', 'executionStatus', 'reviewStatus', 'integrationStatus'];
var RESERVED_PATCH_FIELDS = [
  'id', 'kind', 'workflowProfile', 'workflowStatus', 'executionStatus', 'reviewStatus', 'integrationStatus',
  'status', 'rowVersion', 'createdAt', 'updatedAt', 'readOnly', 'transitionsAllowed', 'schemaVersion'
];

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function validateAxes(record) {
  var problems = [];
  AXIS_FIELDS.forEach(function (field) {
    var axis = rules.normalizeAxis(field);
    if (!has(record, field)) {
      problems.push({ code: 'VALIDATION_FAILED', message: 'canonical request requires all four status axes (' + field + ' missing)', rule: 'STATE', axis: axis });
    } else if (!rules.isValueValid(axis, record[field])) {
      problems.push({ code: 'VALIDATION_FAILED', message: field + ' has unknown value ' + JSON.stringify(record[field]), rule: 'STATE', axis: axis });
    }
  });
  return problems;
}

function profileOf(record) {
  if (profiles.PROFILES.indexOf(record.workflowProfile) !== -1) {
    if (profiles.KINDS.indexOf(record.kind) !== -1 && !profiles.validateProfileAssignment(record.kind, record.workflowProfile).valid) {
      return null;
    }
    return record.workflowProfile;
  }
  if (record.workflowProfile !== undefined && record.workflowProfile !== null) { return null; }
  if (profiles.KINDS.indexOf(record.kind) === -1) { return null; }
  return profiles.deriveProfile(record.kind);
}

function validateMeta(req) {
  var problems = [];
  if (!validator.isPlainObject(req)) {
    return [{ code: 'VALIDATION_FAILED', message: 'transition request must be a plain object', rule: 'REQUEST' }];
  }
  if (req.timestamp === undefined || !validator.isIsoUtcTimestamp(req.timestamp)) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'timestamp is required and must be an ISO-8601 UTC timestamp', rule: 'REQUEST' });
  }
  if (typeof req.source !== 'string' || eventsContract.EVENT_SOURCES.indexOf(req.source) === -1) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'source is required and must be one of: ' + eventsContract.EVENT_SOURCES.join(', '), rule: 'REQUEST' });
  }
  if (req.actor !== undefined && typeof req.actor !== 'string') {
    problems.push({ code: 'VALIDATION_FAILED', message: 'actor must be a string', rule: 'REQUEST' });
  }
  if (req.reason !== undefined && typeof req.reason !== 'string') {
    problems.push({ code: 'VALIDATION_FAILED', message: 'reason must be a string', rule: 'REQUEST' });
  }
  if (req.sequence !== undefined && !(typeof req.sequence === 'number' && Number.isInteger(req.sequence) && req.sequence >= 0)) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'sequence must be a non-negative integer', rule: 'REQUEST' });
  }
  if (req.action !== undefined && (typeof req.action !== 'string' || !req.action)) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'action must be a non-empty string', rule: 'REQUEST' });
  }
  if (req.action === undefined && req.axis === undefined) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'transition request requires a lifecycle action or axis+to', rule: 'REQUEST' });
  }
  if (req.eventId !== undefined && (typeof req.eventId !== 'string' || !EVENT_ID_RE.test(req.eventId))) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'eventId must match ^evt-[A-Za-z0-9-]+$', rule: 'REQUEST' });
  }
  if (req.eventIds !== undefined) {
    if (!Array.isArray(req.eventIds) || !req.eventIds.every(function (id) { return typeof id === 'string' && EVENT_ID_RE.test(id); })) {
      problems.push({ code: 'VALIDATION_FAILED', message: 'eventIds must be an array of event ids (^evt-[A-Za-z0-9-]+$)', rule: 'REQUEST' });
    }
  }
  if (req.expectedRowVersion !== undefined && !(typeof req.expectedRowVersion === 'number' && Number.isInteger(req.expectedRowVersion) && req.expectedRowVersion >= 0)) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'expectedRowVersion must be a non-negative integer', rule: 'REQUEST' });
  }
  if (req.expected !== undefined && !validator.isPlainObject(req.expected)) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'expected must be a plain object', rule: 'REQUEST' });
  }
  if (req.requestId !== undefined && (typeof req.requestId !== 'string' || !REQUEST_ID_RE.test(req.requestId))) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'requestId must match ^req-[A-Za-z0-9-]+$', rule: 'REQUEST' });
  }
  return problems;
}

function validatePatch(patch) {
  var problems = [];
  if (patch === undefined) { return problems; }
  if (!validator.isPlainObject(patch)) {
    return [{ code: 'VALIDATION_FAILED', message: 'request.patch must be a plain object', rule: 'REQUEST' }];
  }
  Object.keys(patch).forEach(function (key) {
    if (RESERVED_PATCH_FIELDS.indexOf(key) !== -1) {
      problems.push({ code: 'VALIDATION_FAILED', message: 'request.patch cannot modify lifecycle field "' + key + '"; use a lifecycle action', rule: 'REQUEST' });
      return;
    }
    if (patch[key] === undefined) {
      problems.push({ code: 'VALIDATION_FAILED', message: 'request.patch.' + key + ' must not be undefined', rule: 'REQUEST' });
      return;
    }
    try {
      JSON.stringify(patch[key]);
    } catch (err) {
      problems.push({ code: 'VALIDATION_FAILED', message: 'request.patch.' + key + ' is not JSON-serializable', rule: 'REQUEST' });
    }
  });
  return problems;
}

function checkExpected(record, req, currentRow) {
  var problems = [];
  var expected = validator.isPlainObject(req.expected) ? req.expected : {};
  var expectedRow = req.expectedRowVersion !== undefined ? req.expectedRowVersion : expected.rowVersion;
  if (expectedRow !== undefined && expectedRow !== currentRow) {
    problems.push({ code: 'CONCURRENCY_CONFLICT', message: 'stale rowVersion: expected ' + expectedRow + ' but current is ' + currentRow + ' (compare-and-set) (CS-20)', rule: 'CS-20' });
  }
  if (expected.status !== undefined) {
    var current = adapter.legacyStatusView(record);
    if (current !== expected.status) {
      problems.push({ code: 'CONCURRENCY_CONFLICT', message: 'expected status "' + expected.status + '" does not match current status "' + current + '"', rule: 'REQUEST' });
    }
  }
  AXIS_FIELDS.forEach(function (field) {
    if (expected[field] !== undefined && record[field] !== expected[field]) {
      problems.push({ code: 'CONCURRENCY_CONFLICT', message: 'expected ' + field + '=' + expected[field] + ' but current is ' + String(record[field]), rule: 'REQUEST' });
    }
  });
  return problems;
}

function codeForViolation(violation) {
  var rule = violation.rule;
  var message = String(violation.message || '');
  if (rule === 'CS-14') { return 'LEGACY_RECORD_READ_ONLY'; }
  if (rule === 'CS-03') { return /does not equal the current plan hash/.test(message) ? 'PLAN_HASH_MISMATCH' : 'VALIDATION_FAILED'; }
  if (rule === 'CS-04') { return 'ARTIFACT_EVIDENCE_MISSING'; }
  if (rule === 'CS-05' || rule === 'CS-06' || rule === 'CS-07' || rule === 'CS-08') { return 'REVIEW_INVALID'; }
  if (rule === 'CS-11') { return 'INTEGRATION_EVIDENCE_REQUIRED'; }
  if (rule === 'CS-13') { return 'REJECTED_PLAN_EXECUTION'; }
  if (rule === 'CS-15') { return 'CANCELLATION_ORDER'; }
  if (rule === 'CS-20') { return 'CONCURRENCY_CONFLICT'; }
  return 'VALIDATION_FAILED';
}

function pickPrimaryTransition(transitions) {
  var chosen = null;
  transitions.forEach(function (transition) {
    if (!chosen && transition.axis === 'execution' && (transition.from === 'paused' || transition.to === 'interrupted')) {
      chosen = transition;
    }
  });
  return chosen || transitions[transitions.length - 1];
}

/**
 * Create a new canonical request record (pure).
 * input: { id, kind, name?, folder?, text?, workflowProfile?, changeFacts?, deliverable?, result? }
 * options: { timestamp, source, actor?, reason?, sequence?, eventId? }
 */
function createRequestState(input, options) {
  var opts = validator.isPlainObject(options) ? options : {};
  var problems = [];
  var requestId = validator.isPlainObject(input) && typeof input.id === 'string' && REQUEST_ID_RE.test(input.id) ? input.id : undefined;

  if (!validator.isPlainObject(input)) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'request input must be a plain object', rule: 'REQUEST' });
  }
  if (opts.timestamp === undefined || !validator.isIsoUtcTimestamp(opts.timestamp)) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'timestamp is required and must be an ISO-8601 UTC timestamp', rule: 'REQUEST' });
  }
  if (typeof opts.source !== 'string' || eventsContract.EVENT_SOURCES.indexOf(opts.source) === -1) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'source is required and must be one of: ' + eventsContract.EVENT_SOURCES.join(', '), rule: 'REQUEST' });
  }
  if (opts.sequence !== undefined && !(typeof opts.sequence === 'number' && Number.isInteger(opts.sequence) && opts.sequence >= 0)) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'sequence must be a non-negative integer', rule: 'REQUEST' });
  }
  if (opts.eventId !== undefined && (typeof opts.eventId !== 'string' || !EVENT_ID_RE.test(opts.eventId))) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'eventId must match ^evt-[A-Za-z0-9-]+$', rule: 'REQUEST' });
  }
  if (problems.length > 0) {
    return resultBuilder.buildFailure({ requestId: requestId, action: 'create', problems: problems });
  }

  if (typeof input.id !== 'string' || !REQUEST_ID_RE.test(input.id)) {
    problems.push({ code: 'VALIDATION_FAILED', message: 'request id must match ^req-[A-Za-z0-9-]+$', rule: 'REQUEST' });
  }
  var classification = profiles.classifyRequest(input);
  if (classification.status !== 'classified') {
    var reasons = classification.reasons.concat(classification.clarificationReasons || []);
    problems.push({
      code: 'VALIDATION_FAILED',
      message: 'request classification failed (' + classification.status + '): ' + (reasons.join('; ') || 'invalid request'),
      rule: 'PROFILE'
    });
  }
  if (problems.length > 0) {
    return resultBuilder.buildFailure({ requestId: requestId, action: 'create', problems: problems });
  }

  var record = adapter.deepClone(input);
  delete record.status;
  delete record.workflowStatus;
  delete record.executionStatus;
  delete record.reviewStatus;
  delete record.integrationStatus;
  delete record.rowVersion;
  delete record.readOnly;
  delete record.transitionsAllowed;
  record.workflowProfile = classification.profile;
  var axes = profiles.initialAxes(classification.profile);
  record.workflowStatus = axes.workflowStatus;
  record.executionStatus = axes.executionStatus;
  record.reviewStatus = axes.reviewStatus;
  record.integrationStatus = axes.integrationStatus;
  record.rowVersion = 0;
  if (record.createdAt === undefined) {
    record.createdAt = opts.timestamp;
  } else if (record.createdAt !== '' && !validator.isIsoUtcTimestamp(record.createdAt)) {
    return resultBuilder.buildFailure({
      requestId: requestId,
      action: 'create',
      problems: [{ code: 'VALIDATION_FAILED', message: 'createdAt must be an ISO-8601 UTC timestamp or empty string', rule: 'REQUEST' }]
    });
  }
  record.updatedAt = opts.timestamp;
  if (record.result === undefined) { record.result = ''; }
  record.status = adapter.legacyStatusView(record);

  var check = requestContract.validateRequest(record, { mode: 'canonical' });
  if (!check.valid) {
    return resultBuilder.buildFailure({
      requestId: requestId,
      action: 'create',
      problems: check.errors.map(function (entry) {
        return { code: 'VALIDATION_FAILED', message: entry.path + ' ' + entry.message, rule: 'REQUEST' };
      })
    });
  }

  var event;
  try {
    event = eventsContract.createEvent({
      eventId: opts.eventId || ('evt-' + record.id + '-0-create'),
      type: 'request.created',
      requestId: record.id,
      executionId: null,
      taskId: null,
      timestamp: opts.timestamp,
      source: opts.source,
      sequence: opts.sequence !== undefined ? opts.sequence : 0,
      data: { kind: record.kind, workflowProfile: record.workflowProfile, status: record.status }
    });
  } catch (err) {
    return resultBuilder.buildFailure({
      requestId: requestId,
      action: 'create',
      problems: [{ code: 'VALIDATION_FAILED', message: err.message, rule: 'CS-19' }]
    });
  }

  return {
    ok: true,
    applied: true,
    persisted: false,
    valid: true,
    record: record,
    previous: null,
    transitions: [],
    events: [event],
    rowVersion: 0,
    violations: [],
    explanation: ''
  };
}

/**
 * Compute a guarded transition. Pure: never mutates `record`; returns a structured result:
 *   success: { ok:true, applied:true, persisted:false, valid:true, record, previous, transitions, events, rowVersion, violations:[], explanation:'' }
 *   failure: { ok:false, applied:false, persisted:false, valid:false, record:null, error, problems, violations, transitions, events:[], previous, explanation }
 */
function transition(record, request) {
  var req = validator.isPlainObject(request) ? request : {};
  var recordId = validator.isPlainObject(record) && typeof record.id === 'string' ? record.id : undefined;
  var reqId = typeof req.requestId === 'string' ? req.requestId : recordId;
  var actionLabel = typeof req.action === 'string' && req.action
    ? req.action
    : (typeof req.axis === 'string' ? req.axis + ':' + String(req.to) : undefined);
  var previousClone = validator.isPlainObject(record) ? adapter.deepClone(record) : undefined;

  function failure(problems, extra) {
    var options = {
      requestId: reqId,
      action: actionLabel,
      problems: problems,
      previous: previousClone
    };
    if (validator.isPlainObject(extra)) {
      Object.keys(extra).forEach(function (key) { options[key] = extra[key]; });
    }
    return resultBuilder.buildFailure(options);
  }

  var metaProblems = validateMeta(req);
  if (metaProblems.length > 0) { return failure(metaProblems); }

  if (!validator.isPlainObject(record)) {
    return failure([{ code: 'VALIDATION_FAILED', message: 'request record must be a plain object', rule: 'STATE' }]);
  }
  if (req.requestId !== undefined && recordId !== undefined && req.requestId !== recordId) {
    return failure([{ code: 'VALIDATION_FAILED', message: 'requestId ' + req.requestId + ' does not match record id ' + recordId, rule: 'REQUEST' }]);
  }
  if (!requestContract.hasAxes(record)) {
    return failure([{ code: 'LEGACY_RECORD_READ_ONLY', message: 'legacy request records are read-only for the state machine; canonicalize through the guarded writer before transitioning (CS-14)', rule: 'CS-14' }]);
  }
  if (record.readOnly === true || record.workflowStatus === 'legacy_completed' || record.integrationStatus === 'unknown_legacy') {
    return failure([{ code: 'LEGACY_RECORD_READ_ONLY', message: 'imported legacy records are read-only; no outbound transitions are allowed (CS-14)', rule: 'CS-14' }]);
  }
  var axisProblems = validateAxes(record);
  if (axisProblems.length > 0) { return failure(axisProblems); }

  var currentRow = record.rowVersion === undefined ? 0 : record.rowVersion;
  if (!(typeof currentRow === 'number' && Number.isInteger(currentRow) && currentRow >= 0)) {
    return failure([{ code: 'VALIDATION_FAILED', message: 'rowVersion must be a non-negative integer (CS-20)', rule: 'CS-20' }]);
  }
  var expectedProblems = checkExpected(record, req, currentRow);
  if (expectedProblems.length > 0) { return failure(expectedProblems); }

  var profile = profileOf(record);
  if (!profile) {
    return failure([{ code: 'PROFILE_FORBIDDEN', message: 'unknown workflow profile/kind ' + JSON.stringify(record.workflowProfile) + '; transition refused', rule: 'PROFILE' }]);
  }
  var patchProblems = validatePatch(req.patch);
  if (patchProblems.length > 0) { return failure(patchProblems); }

  var sim = actions.expand(record, req, profile);
  if (sim.problems.length > 0) {
    return failure(sim.problems, { transitions: sim.transitions, previous: previousClone });
  }
  if (sim.transitions.length === 0) {
    return failure([{ code: 'VALIDATION_FAILED', message: 'lifecycle action "' + String(req.action) + '" produced no state transition', rule: 'STATE' }], { transitions: [], previous: previousClone });
  }

  var next = adapter.deepClone(record);
  if (validator.isPlainObject(req.patch)) {
    Object.keys(req.patch).forEach(function (key) {
      if (req.patch[key] !== undefined) { next[key] = adapter.deepClone(req.patch[key]); }
    });
  }
  Object.keys(sim.patch).forEach(function (key) {
    if (sim.patch[key] !== undefined) { next[key] = adapter.deepClone(sim.patch[key]); }
  });
  next.workflowStatus = sim.axes.workflowStatus;
  next.executionStatus = sim.axes.executionStatus;
  next.reviewStatus = sim.axes.reviewStatus;
  next.integrationStatus = sim.axes.integrationStatus;
  if (!next.workflowProfile) { next.workflowProfile = profile; }
  next.rowVersion = currentRow + 1;
  next.updatedAt = req.timestamp;
  next.status = adapter.legacyStatusView(next);

  var nextRow = next.rowVersion;
  var events;
  try {
    events = resultBuilder.createTransitionEvents(sim.transitions, {
      requestId: record.id,
      action: actionLabel,
      source: req.source,
      actor: req.actor,
      reason: req.reason,
      timestamp: req.timestamp,
      sequence: req.sequence,
      executionId: sim.executionId !== null && sim.executionId !== undefined
        ? sim.executionId
        : (req.executionId !== undefined ? req.executionId : null),
      attemptId: req.attemptId,
      eventId: req.eventId,
      eventIds: req.eventIds,
      nextRowVersion: nextRow
    });
  } catch (err) {
    return failure([{ code: 'VALIDATION_FAILED', message: err.message, rule: 'CS-19' }], { transitions: sim.transitions });
  }

  var primaryTransition = pickPrimaryTransition(sim.transitions);
  // CS-20 compares the pre-transition rowVersion with the expected/next row versions, so the
  // consistency rule expects `state` to be the pre-transition snapshot for those context fields.
  // Check CS-20 against the previous record, then run the remaining rules against the next record
  // (where CS-20 only verifies that rowVersion is a non-negative integer).
  var casState = validator.isPlainObject(record) ? Object.assign({}, record, { rowVersion: currentRow }) : record;
  var casViolations = consistency.checkRule('CS-20', casState, { expectedRowVersion: currentRow, nextRowVersion: nextRow });
  if (casViolations.length > 0) {
    var casMapped = casViolations.map(function (message) {
      return { code: 'CONCURRENCY_CONFLICT', message: 'CS-20: ' + message, rule: 'CS-20' };
    });
    return failure(casMapped, { transitions: sim.transitions });
  }
  var ctx = {
    plan: next.plan,
    currentPlanHash: validator.isPlainObject(next.plan) ? next.plan.currentHash : undefined,
    transitions: sim.transitions,
    transition: primaryTransition,
    events: events,
    requestId: record.id,
    interruptionEvidence: next.interruptionEvidence
  };
  var consistencyCheck = consistency.checkConsistency(next, ctx);
  if (!consistencyCheck.valid) {
    var mapped = consistencyCheck.violations.map(function (violation) {
      return { code: codeForViolation(violation), message: violation.rule + ': ' + violation.message, rule: violation.rule };
    });
    return failure(mapped, { violations: consistencyCheck.violations, transitions: sim.transitions });
  }

  return resultBuilder.buildSuccess({
    record: next,
    previous: previousClone,
    transitions: sim.transitions,
    events: events
  });
}

function validateTransition(record, request) {
  var result = transition(record, request);
  return {
    valid: result.ok === true,
    ok: result.ok === true,
    errors: result.ok ? [] : result.problems,
    problems: result.problems || [],
    violations: result.violations || [],
    transitions: result.transitions || [],
    events: result.events || [],
    error: result.error || null,
    explanation: result.ok ? '' : result.explanation,
    result: result
  };
}

function canTransition(record, request) {
  return validateTransition(record, request).valid;
}

function axesOf(record) {
  if (!validator.isPlainObject(record)) { return null; }
  if (requestContract.hasAxes(record)) {
    if (validateAxes(record).length > 0) { return null; }
    return {
      workflowStatus: record.workflowStatus,
      executionStatus: record.executionStatus,
      reviewStatus: record.reviewStatus,
      integrationStatus: record.integrationStatus
    };
  }
  return adapter.adapt(record).axes;
}

function getAllowedTransitions(record) {
  var empty = { workflow: [], execution: [], review: [], integration: [] };
  if (!validator.isPlainObject(record)) { return empty; }
  var axes;
  var profile;
  if (requestContract.hasAxes(record)) {
    // Imported / read-only canonical records have no outbound transitions at all (CS-14).
    if (record.readOnly === true || record.workflowStatus === 'legacy_completed' || record.integrationStatus === 'unknown_legacy') {
      return empty;
    }
    axes = axesOf(record);
    profile = axes ? profileOf(record) : null;
  } else {
    var view = adapter.adapt(record);
    // Historical completion is terminal and read-only; nothing is reachable from it (CS-14).
    if (view.legacy.interpretation === 'legacy_completed') { return empty; }
    axes = view.axes;
    profile = view.profile;
  }
  if (!axes || !profile) { return empty; }
  var out = {};
  rules.AXIS_NAMES.forEach(function (axis) {
    out[axis] = rules.allowedTargets(axis, axes[rules.AXIS_FIELDS[axis]], profile);
  });
  return out;
}

function isTerminal(record, axis) {
  var axes = axesOf(record);
  if (axis !== undefined) {
    var normalized = rules.normalizeAxis(axis);
    if (!normalized || !axes) { return false; }
    return rules.isTerminalValue(normalized, axes[rules.AXIS_FIELDS[normalized]]);
  }
  var map = {};
  rules.AXIS_NAMES.forEach(function (name) {
    map[name] = axes ? rules.isTerminalValue(name, axes[rules.AXIS_FIELDS[name]]) : false;
  });
  return map;
}

/**
 * Deletion guard (F-SM-006): deletion is restricted to non-active requests and must be audited by
 * the guarded writer. Planning/approval/rework/in-flight/active executions are rejected.
 */
function checkDelete(record) {
  if (!validator.isPlainObject(record)) {
    return { allowed: false, code: 'VALIDATION_FAILED', message: 'request record must be a plain object' };
  }
  var view = adapter.adapt(record);
  if (view.axes === null) {
    return {
      allowed: false,
      code: 'LEGACY_RECORD_READ_ONLY',
      message: 'legacy record has no supported interpretation and cannot be deleted (status: ' + String(view.legacy.originalStatus) + ')'
    };
  }
  var wf = view.axes.workflowStatus;
  var ex = view.axes.executionStatus;
  var rv = view.axes.reviewStatus;
  var idle = false;
  if (wf === 'completed' || wf === 'legacy_completed' || wf === 'cancelled' || wf === 'pending' || wf === 'rejected') {
    idle = true;
  } else if (wf === 'approved' && (rules.FAILED_EXECUTION.indexOf(ex) !== -1 || ex === 'cancelled')) {
    idle = true;
  }
  if (rv === 'reviewing') { idle = false; }
  if (!idle) {
    return {
      allowed: false,
      code: 'INVALID_TRANSITION',
      message: 'deletion is only allowed for non-active requests (workflowStatus=' + wf + ', executionStatus=' + ex + '); cancel or complete the request instead'
    };
  }
  return { allowed: true, code: null, message: '', status: view.legacy.originalStatus, axes: view.axes };
}

module.exports = {
  RESERVED_PATCH_FIELDS: RESERVED_PATCH_FIELDS,
  createRequestState: createRequestState,
  validateTransition: validateTransition,
  canTransition: canTransition,
  transition: transition,
  getAllowedTransitions: getAllowedTransitions,
  isTerminal: isTerminal,
  explainTransitionFailure: resultBuilder.explainTransitionFailure,
  checkDelete: checkDelete,
  profileOf: profileOf
};
