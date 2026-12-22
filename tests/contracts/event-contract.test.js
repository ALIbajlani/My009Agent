'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const events = require('../../.agent/core/contracts/events.js');

function baseEvent(overrides) {
  return Object.assign({
    eventId: 'evt-test-000001',
    schemaVersion: '1.0',
    type: 'request.created',
    requestId: 'req-test-01',
    executionId: null,
    taskId: null,
    timestamp: '2026-12-20T12:00:00.000Z',
    source: 'server',
    sequence: 1,
    data: { kind: 'project' }
  }, overrides || {});
}

test('event contract: valid canonical event passes schema and contract checks', () => {
  const event = baseEvent();
  const res = events.validateEvent(event);
  assert.equal(res.valid, true, JSON.stringify(res.errors));

  const created = events.createEvent({
    type: 'request.created',
    requestId: 'req-test-01',
    source: 'server',
    sequence: 0,
    data: { kind: 'project' }
  });
  assert.equal(created.schemaVersion, '1.0');
  assert.match(created.eventId, /^evt-[A-Za-z0-9-]+$/);
  assert.equal(events.isIsoUtcTimestamp(created.timestamp), true);
  assert.equal(created.executionId, null);
  assert.equal(created.taskId, null);
  assert.equal(events.validateEvent(created).valid, true);
});

test('event contract: catalog and legacy stream descriptors', () => {
  assert.equal(events.EVENT_SCHEMA_VERSION, '1.0');
  assert.equal(events.PAYLOAD_CAP_BYTES, 8192);
  assert.equal(events.LEGACY_EVENT_TYPES.length, 19);
  assert.equal(events.ADDED_EVENT_TYPES.length, 15);
  assert.equal(events.EVENT_TYPES.length, 34);
  assert.equal(new Set(events.EVENT_TYPES).size, 34);
  assert.deepEqual(events.EVENT_SOURCES, ['worker', 'server', 'cli', 'companion', 'memory', 'system', 'migration']);
  assert.deepEqual(events.TRANSITION_AXES, ['workflow', 'execution', 'review', 'integration']);
  assert.equal(events.isKnownEventType('request.status.changed'), true);
  assert.equal(events.isKnownEventType('review.stale'), true);
  assert.equal(events.isKnownEventType('not.an.event'), false);
  assert.equal(events.isKnownEventType(null), false);

  assert.equal(Object.isFrozen(events.LEGACY_STREAMS), true);
  assert.equal(events.LEGACY_STREAMS.eventsJsonl.file, '.agent/state/events.jsonl');
  assert.equal(events.LEGACY_STREAMS.eventsJsonl.canonical, false);
  assert.equal(events.LEGACY_STREAMS.workerMonitorJsonl.file, '.agent/state/worker-monitor.jsonl');
});

test('event contract: schema type enum matches the event catalog exactly', () => {
  const schema = require('../../.agent/core/contracts/schemas/event.schema.json');
  assert.deepEqual(schema.properties.type.enum, events.EVENT_TYPES);
});

test('event contract: rejects unknown type/source, bad timestamp, bad sequence and extra fields', () => {
  assert.equal(events.validateEvent(baseEvent({ type: 'request.unknown' })).valid, false);
  assert.equal(events.validateEvent(baseEvent({ source: 'robot' })).valid, false);
  assert.equal(events.validateEvent(baseEvent({ timestamp: '2026-12-20T12:00:00+02:00' })).valid, false);
  assert.equal(events.validateEvent(baseEvent({ timestamp: '2026-12-20' })).valid, false);
  assert.equal(events.validateEvent(baseEvent({ sequence: -1 })).valid, false);
  assert.equal(events.validateEvent(baseEvent({ extra: true })).valid, false);
  assert.equal(events.validateEvent(baseEvent({ schemaVersion: '2.0' })).valid, false);

  assert.throws(() => events.createEvent({ type: 'request.unknown', source: 'server', sequence: 1, data: {} }), TypeError);
  assert.throws(() => events.createEvent({ type: 'request.created', source: 'server', sequence: 1 }), TypeError);
  assert.throws(() => events.createEvent('not-an-object'), TypeError);
});

test('event contract: request.status.changed transition event carries axis/from/to and requestId', () => {
  const event = events.createTransitionEvent({
    axis: 'execution',
    from: 'running',
    to: 'built',
    requestId: 'req-test-01',
    executionId: 'exec-test-01',
    source: 'worker',
    sequence: 7,
    actor: 'worker',
    reason: 'build completed'
  });
  assert.equal(event.type, 'request.status.changed');
  assert.equal(event.requestId, 'req-test-01');
  assert.equal(event.executionId, 'exec-test-01');
  assert.deepEqual(event.data, {
    axis: 'execution',
    from: 'running',
    to: 'built',
    reason: 'build completed',
    actor: 'worker',
    requestId: 'req-test-01',
    executionId: 'exec-test-01'
  });
  assert.equal(events.validateEvent(event).valid, true);
});

test('event contract: transition validation requires requestId, axis, from and to', () => {
  const noRequest = baseEvent({
    type: 'request.status.changed', requestId: null,
    data: { axis: 'execution', from: 'running', to: 'built' }
  });
  const res1 = events.validateEvent(noRequest);
  assert.equal(res1.valid, false);
  assert.ok(res1.errors.some((e) => e.path === '$.requestId' && e.keyword === 'contract'));

  assert.throws(() => events.createEvent({
    type: 'request.status.changed', requestId: null, source: 'worker', sequence: 1,
    data: { axis: 'execution', from: 'running', to: 'built' }
  }), TypeError);

  assert.equal(events.validateTransitionData({ axis: 'bogus', from: 'a', to: 'b' }).valid, false);
  assert.equal(events.validateTransitionData({ axis: 'execution', from: '', to: 'b' }).valid, false);
  assert.equal(events.validateTransitionData({ axis: 'execution', from: 'a', to: '' }).valid, false);
  assert.equal(events.validateTransitionData({ axis: 'execution', from: 'a', to: 'b', reason: 5 }).valid, false);
  assert.equal(events.validateTransitionData({ axis: 'execution', from: 'a', to: 'b', actor: 5 }).valid, false);
  assert.equal(events.validateTransitionData({ axis: 'execution', from: 'a', to: 'b' }).valid, true);
  assert.equal(events.validateTransitionData(null).valid, false);

  assert.throws(() => events.createTransitionEvent({ axis: 'bogus', from: 'a', to: 'b', requestId: 'req-test-01', source: 'worker', sequence: 1 }), TypeError);
  assert.throws(() => events.createTransitionEvent(null), TypeError);
});

test('event contract: data payload is capped at 8192 bytes', () => {
  const big = baseEvent({ data: { blob: 'x'.repeat(9000) } });
  const res = events.validateEvent(big);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.path === '$.data' && e.keyword === 'maxPayload'));

  assert.throws(() => events.createEvent({
    type: 'budget.warning', requestId: 'req-test-01', source: 'worker', sequence: 2,
    data: { blob: 'x'.repeat(9000) }
  }), TypeError);

  const small = baseEvent({ data: { blob: 'x'.repeat(100) } });
  assert.equal(events.validateEvent(small).valid, true);
});

test('event contract: eventId generator produces unique evt- ids', () => {
  const a = events.generateEventId();
  const b = events.generateEventId();
  assert.match(a, /^evt-[A-Za-z0-9-]+$/);
  assert.notEqual(a, b);
});
