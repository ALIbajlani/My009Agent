'use strict';

/**
 * Structured transition results, error contracts and transition events (PHASE 01B).
 *
 * Reuses the PHASE 01A event and error contracts:
 *   - accepted transitions produce `request.status.changed` events through createTransitionEvent;
 *   - rejected transitions produce an error contract object through errors.createError.
 *
 * Pure functions only: no filesystem, clock or random writes (callers pass timestamp/event ids).
 */

var eventsContract = require('../contracts/events.js');
var errorsContract = require('../contracts/errors.js');
var validator = require('../contracts/validate.js');

var REQUEST_ID_RE = /^req-[A-Za-z0-9-]+$/;
var MAX_DETAILS_BYTES = errorsContract.MAX_DETAILS_BYTES;
var MAX_PROBLEMS = 40;

function clip(text, max) {
  var value = String(text === undefined || text === null ? '' : text);
  if (value.length <= max) { return value; }
  return value.slice(0, max - 1) + '…';
}

function jsonBytes(value) {
  try { return Buffer.byteLength(JSON.stringify(value), 'utf8'); } catch (err) { return Infinity; }
}

function simplifyProblem(entry) {
  var out = { code: entry.code || 'VALIDATION_FAILED', message: clip(entry.message, 300) };
  if (entry.rule) { out.rule = entry.rule; }
  if (entry.axis) { out.axis = entry.axis; }
  if (entry.from !== undefined) { out.from = entry.from; }
  if (entry.to !== undefined) { out.to = entry.to; }
  return out;
}

/**
 * Create the canonical `request.status.changed` events for a list of axis transitions.
 * meta: { requestId, action, source, actor, reason, timestamp, sequence, executionId, taskId,
 *         attemptId, eventId, eventIds, nextRowVersion }
 * Throws on invalid metadata (callers validate request metadata first and convert to a failure).
 */
function createTransitionEvents(transitions, meta) {
  var baseSequence = meta.sequence !== undefined ? meta.sequence : meta.nextRowVersion;
  return transitions.map(function (transition, index) {
    var eventId;
    if (Array.isArray(meta.eventIds) && meta.eventIds[index] !== undefined) {
      eventId = meta.eventIds[index];
    } else if (transitions.length === 1 && meta.eventId !== undefined) {
      eventId = meta.eventId;
    } else {
      eventId = 'evt-' + meta.requestId.replace(/[^A-Za-z0-9-]/g, '') + '-' + meta.nextRowVersion + '-' + index;
    }
    var event = eventsContract.createTransitionEvent({
      axis: transition.axis,
      from: transition.from,
      to: transition.to,
      requestId: meta.requestId,
      executionId: meta.executionId === undefined ? null : meta.executionId,
      taskId: meta.taskId === undefined ? null : meta.taskId,
      attemptId: meta.attemptId,
      actor: meta.actor,
      reason: meta.reason !== undefined ? meta.reason : meta.action,
      source: meta.source,
      sequence: baseSequence + index,
      timestamp: meta.timestamp,
      eventId: eventId
    });
    if (meta.action !== undefined) { event.data.action = meta.action; }
    var check = eventsContract.validateEvent(event);
    if (!check.valid) {
      throw new TypeError('invalid transition event: ' + check.errors.map(function (e) { return e.path + ' ' + e.message; }).join('; '));
    }
    return event;
  });
}

/**
 * Build a rejected transition result with a contract-shaped error.
 * input: { requestId?, action?, problems: [{ code, message, rule?, axis?, from?, to? }],
 *          violations?, previous?, transitions?, recoverable?, details? }
 */
function buildFailure(input) {
  var data = validator.isPlainObject(input) ? input : {};
  var problems = Array.isArray(data.problems) && data.problems.length > 0
    ? data.problems.slice(0, MAX_PROBLEMS)
    : [{ code: 'VALIDATION_FAILED', message: 'transition rejected' }];
  var first = problems[0];
  var requestId = typeof data.requestId === 'string' && REQUEST_ID_RE.test(data.requestId) ? data.requestId : undefined;
  var violations = Array.isArray(data.violations)
    ? data.violations.map(function (v) {
      return { rule: v.rule || v.code || 'TRANSITION', scope: v.scope || 'transition', message: clip(v.message, 300) };
    })
    : problems.map(function (p) {
      return { rule: p.rule || p.code || 'TRANSITION', scope: 'transition', message: clip(p.message, 300) };
    });

  var details = {};
  if (validator.isPlainObject(data.details)) {
    Object.keys(data.details).forEach(function (key) { details[key] = data.details[key]; });
  }
  details.problems = problems.map(simplifyProblem);
  if (data.action !== undefined) { details.action = data.action; }
  if (data.previous !== undefined) { details.previous = data.previous; }

  // Keep error details under the contract cap (8192 bytes) by trimming problems/violations.
  var keep = problems.length;
  while (jsonBytes(details) > MAX_DETAILS_BYTES && keep > 1) {
    keep = Math.max(1, Math.floor(keep / 2));
    details.problems = problems.slice(0, keep).map(simplifyProblem);
  }
  if (jsonBytes(details) > MAX_DETAILS_BYTES) {
    details.problems = [simplifyProblem({ code: first.code, message: clip(first.message, 120) })];
    if (details.previous !== undefined) { details.previous = clip(JSON.stringify(details.previous), 200); }
  }

  var error;
  try {
    var errorInput = {
      code: first.code,
      message: clip(first.message, 1900) || 'transition rejected',
      phase: 'state',
      category: null,
      recoverable: data.recoverable !== undefined ? data.recoverable === true : first.recoverable === true,
      details: details
    };
    if (requestId) { errorInput.requestId = requestId; }
    error = errorsContract.createError(errorInput);
  } catch (err) {
    error = errorsContract.createError({
      code: 'VALIDATION_FAILED',
      message: 'transition rejected: ' + clip(first.message, 1500),
      phase: 'state',
      category: null,
      recoverable: false,
      details: { problems: [simplifyProblem(first)] }
    });
  }

  var result = {
    ok: false,
    applied: false,
    persisted: false,
    valid: false,
    record: null,
    error: error,
    problems: problems.map(simplifyProblem),
    violations: violations,
    transitions: Array.isArray(data.transitions) ? data.transitions : [],
    events: []
  };
  if (data.previous !== undefined) { result.previous = data.previous; }
  result.explanation = explainTransitionFailure(result);
  return result;
}

/** Build an accepted transition result (pure calculation; persistence is the writer's job). */
function buildSuccess(input) {
  var result = {
    ok: true,
    applied: true,
    persisted: false,
    valid: true,
    record: input.record,
    previous: input.previous,
    transitions: input.transitions,
    events: input.events,
    rowVersion: input.record.rowVersion,
    violations: [],
    explanation: ''
  };
  return result;
}

/**
 * Explain why a transition failed. Accepts a result object, an error contract, or a string.
 */
function explainTransitionFailure(source) {
  if (typeof source === 'string') { return source; }
  if (!validator.isPlainObject(source)) { return 'transition rejected'; }
  var error = validator.isPlainObject(source.error) ? source.error : source;
  var lines = [];
  var code = typeof error.code === 'string' ? error.code : 'VALIDATION_FAILED';
  var message = typeof error.message === 'string' ? error.message : 'transition rejected';
  lines.push(code + ': ' + message);
  var seen = {};
  var violations = Array.isArray(source.violations) ? source.violations : [];
  violations.forEach(function (violation) {
    var rule = violation.rule ? '[' + violation.rule + '] ' : '';
    var line = ' - ' + rule + String(violation.message || '');
    if (!seen[line]) { seen[line] = true; lines.push(line); }
  });
  return lines.join('\n');
}

module.exports = {
  createTransitionEvents: createTransitionEvents,
  buildFailure: buildFailure,
  buildSuccess: buildSuccess,
  explainTransitionFailure: explainTransitionFailure
};
