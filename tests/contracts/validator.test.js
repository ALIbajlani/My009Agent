'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const validator = require('../../.agent/core/contracts/validate.js');

test('validator: accepts a valid object against required/properties/types', () => {
  const schema = {
    type: 'object',
    required: ['name', 'count'],
    additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 1 },
      count: { type: 'integer', minimum: 0 }
    }
  };
  const ok = validator.validate(schema, { name: 'x', count: 2 });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.errors, []);
});

test('validator: reports missing required, wrong type, additional property', () => {
  const schema = {
    type: 'object',
    required: ['name'],
    additionalProperties: false,
    properties: { name: { type: 'string' }, count: { type: 'integer' } }
  };
  const res = validator.validate(schema, { count: 1.5, extra: true });
  assert.equal(res.valid, false);
  const keywords = res.errors.map((e) => e.keyword).sort();
  assert.deepEqual(keywords, ['additionalProperties', 'required', 'type']);
  assert.ok(res.errors.some((e) => e.path === '$.name'));
  assert.ok(res.errors.some((e) => e.path === '$.count'));
  assert.ok(res.errors.some((e) => e.path === '$.extra'));
});

test('validator: enum/const/pattern/min/max work', () => {
  const schema = {
    type: 'object',
    properties: {
      mode: { enum: ['a', 'b', null] },
      version: { const: '1.0' },
      sha: { type: 'string', pattern: '^[0-9a-f]{4}$' },
      size: { type: 'number', minimum: 0, maximum: 10 }
    }
  };
  assert.equal(validator.validate(schema, { mode: null, version: '1.0', sha: 'abcd', size: 10 }).valid, true);
  assert.equal(validator.validate(schema, { mode: 'c' }).valid, false);
  assert.equal(validator.validate(schema, { version: '2.0' }).valid, false);
  assert.equal(validator.validate(schema, { sha: 'zzzz' }).valid, false);
  assert.equal(validator.validate(schema, { size: 11 }).valid, false);
  assert.equal(validator.validate(schema, { size: -1 }).valid, false);
});

test('validator: local $ref, items, uniqueItems, anyOf/oneOf/not', () => {
  const schema = {
    type: 'object',
    properties: {
      list: { type: 'array', minItems: 1, maxItems: 2, uniqueItems: true, items: { $ref: '#/definitions/entry' } },
      either: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      exactly: { oneOf: [{ type: 'integer' }, { type: 'string' }] },
      notNull: { not: { type: 'null' } }
    },
    definitions: { entry: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } } }
  };
  assert.equal(validator.validate(schema, { list: [{ id: 'a' }, { id: 'b' }], either: null, exactly: 'x', notNull: 1 }).valid, true);
  assert.equal(validator.validate(schema, { list: [] }).valid, false);
  assert.equal(validator.validate(schema, { list: [{ id: 'a' }, { id: 'a' }] }).valid, false);
  assert.equal(validator.validate(schema, { list: [{ id: 'a' }, { missing: true }] }).valid, false);
  assert.equal(validator.validate(schema, { either: 5 }).valid, false);
  assert.equal(validator.validate(schema, { exactly: true }).valid, false);
  assert.equal(validator.validate(schema, { notNull: null }).valid, false);
});

test('validator: strict ISO-8601 UTC date-time format', () => {
  assert.equal(validator.isIsoUtcTimestamp('2026-12-20T12:00:00.000Z'), true);
  assert.equal(validator.isIsoUtcTimestamp('2026-12-20T12:00:00Z'), true);
  assert.equal(validator.isIsoUtcTimestamp('2026-12-20T12:00:00+02:00'), false);
  assert.equal(validator.isIsoUtcTimestamp('2026-02-30T12:00:00Z'), false);
  assert.equal(validator.isIsoUtcTimestamp('2026-12-20'), false);
  assert.equal(validator.isIsoUtcTimestamp(1792838518845), false);
  const schema = { type: 'string', format: 'date-time' };
  assert.equal(validator.validate(schema, '2026-12-20T12:00:00.000Z').valid, true);
  assert.equal(validator.validate(schema, 'not-a-date').valid, false);
});

test('validator: non-object schema is reported, not thrown', () => {
  const res = validator.validate(null, {});
  assert.equal(res.valid, false);
  assert.equal(res.errors[0].keyword, 'schema');
});
