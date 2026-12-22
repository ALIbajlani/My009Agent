'use strict';

/**
 * Canonical event contract factory and catalog (PHASE 01A).
 *
 * Envelope (V2-MASTER-PLAN-REVISED.md section 9):
 *   { eventId, schemaVersion, type, requestId, executionId, taskId, timestamp, source, sequence, data }
 *
 * Timestamps are ISO-8601 UTC. The data payload JSON is capped at 8192 bytes (long text is referenced
 * by path instead). Legacy streams keep their existing format during transition (dual-write later).
 * Dependency-free and pure; eventId/timestamp default only when omitted.
 */

var crypto = require('crypto');
var validator = require('./validate.js');
var eventSchema = require('./schemas/event.schema.json');

var EVENT_SCHEMA_VERSION = '1.0';
var PAYLOAD_CAP_BYTES = 8192;

var LEGACY_EVENT_TYPES = [
  'request.created',
  'plan.created',
  'plan.approved',
  'plan.rejected',
  'execution.started',
  'execution.completed',
  'execution.failed',
  'task.started',
  'task.completed',
  'task.failed',
  'review.started',
  'review.passed',
  'review.blocked',
  'memory.lesson.created',
  'memory.proposal.created',
  'memory.decision.approved',
  'worker.interrupted',
  'budget.warning',
  'budget.exceeded'
];

var ADDED_EVENT_TYPES = [
  'request.status.changed',
  'plan.version.created',
  'plan.superseded',
  'review.error',
  'review.stale',
  'execution.paused',
  'execution.resumed',
  'execution.cancelled',
  'execution.interrupted',
  'integration.committed',
  'integration.ready_to_merge',
  'integration.merged',
  'memory.rule.evaluated',
  'memory.rule.renewed',
  'memory.rule.retired'
];

var EVENT_TYPES = LEGACY_EVENT_TYPES.concat(ADDED_EVENT_TYPES);
var EVENT_TYPE_SET = Object.freeze(EVENT_TYPES.reduce(function (acc, type) { acc[type] = true; return acc; }, {}));
var EVENT_SOURCES = ['worker', 'server', 'cli', 'companion', 'memory', 'system', 'migration'];
var TRANSITION_AXES = ['workflow', 'execution', 'review', 'integration'];

/** Legacy streams remain unchanged during the transition (no schema break; read by companion today). */
var LEGACY_STREAMS = Object.freeze({
  eventsJsonl: Object.freeze({
    file: '.agent/state/events.jsonl',
    canonical: false,
    timestamp: 'epoch-ms number',
    sampleFields: ['taskId', 'timestamp', 'source', 'type', 'state', 'activity'],
    note: 'Companion event stream; canonical envelope is dual-written here from PHASE 04/P9 only.'
  }),
  workerMonitorJsonl: Object.freeze({
    file: '.agent/state/worker-monitor.jsonl',
    canonical: false,
    timestamp: 'ISO-8601 string inside legacy record',
    note: 'Worker monitor stream; keeps its existing shape until PHASE 09.'
  })
});

var ID_RE = /^[A-Za-z0-9-]+$/;

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function generateEventId() {
  return 'evt-' + Date.now().toString(36) + '-' + crypto.randomBytes(6).toString('hex');
}

function byteLength(value) {
  var json;
  try { json = JSON.stringify(value); } catch (err) { throw new TypeError('event data must be JSON-serializable'); }
  if (json === undefined) { throw new TypeError('event data must be JSON-serializable'); }
  return Buffer.byteLength(json, 'utf8');
}

function validateTransitionData(data) {
  var errors = [];
  if (!validator.isPlainObject(data)) {
    return { valid: false, errors: [{ path: '$.data', keyword: 'type', message: 'transition data must be an object' }] };
  }
  if (TRANSITION_AXES.indexOf(data.axis) === -1) {
    errors.push({ path: '$.data.axis', keyword: 'enum', message: 'axis must be one of: ' + TRANSITION_AXES.join(', ') });
  }
  if (typeof data.from !== 'string' || data.from.length === 0) {
    errors.push({ path: '$.data.from', keyword: 'type', message: 'from must be a non-empty string' });
  }
  if (typeof data.to !== 'string' || data.to.length === 0) {
    errors.push({ path: '$.data.to', keyword: 'type', message: 'to must be a non-empty string' });
  }
  if (data.reason !== undefined && typeof data.reason !== 'string') {
    errors.push({ path: '$.data.reason', keyword: 'type', message: 'reason must be a string' });
  }
  if (data.actor !== undefined && typeof data.actor !== 'string') {
    errors.push({ path: '$.data.actor', keyword: 'type', message: 'actor must be a string' });
  }
  return { valid: errors.length === 0, errors: errors };
}

/** Validate a canonical event against the schema plus contract rules (transition data, payload cap). */
function validateEvent(event) {
  var result = validator.validate(eventSchema, event);
  var errors = result.errors.slice();
  if (validator.isPlainObject(event)) {
    if (event.type === 'request.status.changed') {
      if (typeof event.requestId !== 'string' || event.requestId.length === 0) {
        errors.push({ path: '$.requestId', keyword: 'contract', message: 'request.status.changed requires a non-null requestId' });
      }
      var transition = validateTransitionData(event.data);
      if (!transition.valid) {
        transition.errors.forEach(function (entry) { errors.push(entry); });
      }
    }
    if (validator.isPlainObject(event.data)) {
      var size;
      try { size = byteLength(event.data); } catch (err) {
        errors.push({ path: '$.data', keyword: 'contract', message: 'event data must be JSON-serializable' });
        size = 0;
      }
      if (size > PAYLOAD_CAP_BYTES) {
        errors.push({
          path: '$.data',
          keyword: 'maxPayload',
          message: 'event data payload exceeds ' + PAYLOAD_CAP_BYTES + ' bytes (got ' + size + ')'
        });
      }
    }
  }
  return { valid: errors.length === 0, errors: errors };
}

/**
 * Create a canonical event. Required: type, source, sequence, data. requestId/executionId/taskId are
 * nullable but must be explicit (use null). eventId and timestamp are defaulted when omitted.
 * Throws TypeError on invalid input.
 */
function createEvent(input) {
  if (!validator.isPlainObject(input)) {
    throw new TypeError('event input must be a plain object');
  }
  var event = {
    eventId: input.eventId === undefined ? generateEventId() : input.eventId,
    schemaVersion: EVENT_SCHEMA_VERSION,
    type: input.type,
    requestId: input.requestId === undefined ? null : input.requestId,
    executionId: input.executionId === undefined ? null : input.executionId,
    taskId: input.taskId === undefined ? null : input.taskId,
    timestamp: input.timestamp === undefined ? new Date().toISOString() : input.timestamp,
    source: input.source,
    sequence: input.sequence,
    data: input.data
  };
  if (typeof event.eventId !== 'string' || !/^evt-[A-Za-z0-9-]+$/.test(event.eventId)) {
    throw new TypeError('eventId must match ^evt-[A-Za-z0-9-]+$');
  }
  var result = validateEvent(event);
  if (!result.valid) {
    throw new TypeError('invalid event: ' + result.errors.map(function (e) { return e.path + ' ' + e.message; }).join('; '));
  }
  return event;
}

/**
 * Convenience factory for the generic transition event (CS-19).
 * input: { axis, from, to, requestId, executionId?, taskId?, attemptId?, actor?, reason?, source, sequence, timestamp?, eventId? }
 */
function createTransitionEvent(input) {
  if (!validator.isPlainObject(input)) {
    throw new TypeError('transition event input must be a plain object');
  }
  var data = { axis: input.axis, from: input.from, to: input.to };
  if (input.reason !== undefined) { data.reason = input.reason; }
  if (input.actor !== undefined) { data.actor = input.actor; }
  if (input.attemptId !== undefined) { data.attemptId = input.attemptId; }
  if (input.requestId !== undefined) { data.requestId = input.requestId; }
  if (input.executionId !== undefined && input.executionId !== null) { data.executionId = input.executionId; }
  return createEvent({
    eventId: input.eventId,
    type: 'request.status.changed',
    requestId: input.requestId,
    executionId: input.executionId === undefined ? null : input.executionId,
    taskId: input.taskId === undefined ? null : input.taskId,
    timestamp: input.timestamp,
    source: input.source,
    sequence: input.sequence,
    data: data
  });
}

function isKnownEventType(type) {
  return typeof type === 'string' && EVENT_TYPE_SET[type] === true;
}

module.exports = {
  EVENT_SCHEMA_VERSION: EVENT_SCHEMA_VERSION,
  PAYLOAD_CAP_BYTES: PAYLOAD_CAP_BYTES,
  LEGACY_EVENT_TYPES: LEGACY_EVENT_TYPES,
  ADDED_EVENT_TYPES: ADDED_EVENT_TYPES,
  EVENT_TYPES: EVENT_TYPES,
  EVENT_SOURCES: EVENT_SOURCES,
  TRANSITION_AXES: TRANSITION_AXES,
  LEGACY_STREAMS: LEGACY_STREAMS,
  createEvent: createEvent,
  createTransitionEvent: createTransitionEvent,
  validateEvent: validateEvent,
  validateTransitionData: validateTransitionData,
  isKnownEventType: isKnownEventType,
  isIsoUtcTimestamp: validator.isIsoUtcTimestamp,
  generateEventId: generateEventId
};
