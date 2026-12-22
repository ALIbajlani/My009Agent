'use strict';

/**
 * Transition tables for the Agent 009 four-axis request state model (PHASE 01B).
 *
 * Source of truth: development/STATE-MODEL-V2.md sections 2-4 (approved design).
 * Pure, dependency-free data and small lookup helpers. No I/O, no clock.
 *
 * Axes use the event-contract names (workflow, execution, review, integration) and map to the
 * canonical record fields workflowStatus, executionStatus, reviewStatus, integrationStatus.
 */

var AXIS_FIELDS = Object.freeze({
  workflow: 'workflowStatus',
  execution: 'executionStatus',
  review: 'reviewStatus',
  integration: 'integrationStatus'
});

var FIELD_TO_AXIS = Object.freeze({
  workflowStatus: 'workflow',
  executionStatus: 'execution',
  reviewStatus: 'review',
  integrationStatus: 'integration'
});

var AXIS_NAMES = Object.freeze(['workflow', 'execution', 'review', 'integration']);

var AXIS_VALUES = Object.freeze({
  workflow: Object.freeze(['pending', 'planning', 'awaiting_approval', 'approved', 'rejected', 'rework', 'completed', 'cancelled', 'legacy_completed']),
  execution: Object.freeze(['not_applicable', 'not_started', 'queued', 'running', 'validating', 'paused', 'interrupted', 'waiting_for_user', 'built', 'failed', 'timed_out', 'budget_exceeded', 'cancelled']),
  review: Object.freeze(['not_applicable', 'not_reviewed', 'reviewing', 'passed', 'blocked', 'error', 'stale']),
  integration: Object.freeze(['not_applicable', 'not_integrated', 'committed', 'ready_to_merge', 'merged', 'unknown_legacy'])
});

/** Approved per-axis transition tables (STATE-MODEL-V2.md section 3). Unlisted edges are invalid. */
var TRANSITIONS = Object.freeze({
  workflow: Object.freeze({
    pending: Object.freeze(['planning', 'completed', 'rejected', 'cancelled']),
    planning: Object.freeze(['awaiting_approval', 'cancelled']),
    awaiting_approval: Object.freeze(['approved', 'rejected', 'planning', 'cancelled']),
    approved: Object.freeze(['rework', 'cancelled', 'completed']),
    rejected: Object.freeze(['planning', 'cancelled']),
    rework: Object.freeze(['approved', 'planning', 'cancelled']),
    completed: Object.freeze([]),
    cancelled: Object.freeze([]),
    legacy_completed: Object.freeze([])
  }),
  execution: Object.freeze({
    not_applicable: Object.freeze([]),
    not_started: Object.freeze(['queued', 'cancelled']),
    queued: Object.freeze(['running', 'paused', 'interrupted', 'cancelled']),
    running: Object.freeze(['validating', 'paused', 'interrupted', 'waiting_for_user', 'timed_out', 'budget_exceeded', 'failed', 'cancelled']),
    validating: Object.freeze(['built', 'failed', 'interrupted', 'cancelled']),
    built: Object.freeze(['queued', 'cancelled']),
    paused: Object.freeze(['queued', 'interrupted', 'cancelled']),
    interrupted: Object.freeze(['queued', 'cancelled']),
    waiting_for_user: Object.freeze(['queued', 'interrupted', 'cancelled']),
    failed: Object.freeze(['queued', 'cancelled']),
    timed_out: Object.freeze(['queued', 'cancelled']),
    budget_exceeded: Object.freeze(['queued', 'cancelled']),
    cancelled: Object.freeze([])
  }),
  review: Object.freeze({
    not_applicable: Object.freeze([]),
    not_reviewed: Object.freeze(['reviewing']),
    reviewing: Object.freeze(['passed', 'blocked', 'error']),
    passed: Object.freeze(['stale', 'not_reviewed', 'reviewing']),
    blocked: Object.freeze(['reviewing', 'not_reviewed']),
    error: Object.freeze(['reviewing', 'not_reviewed']),
    stale: Object.freeze(['reviewing', 'not_reviewed'])
  }),
  integration: Object.freeze({
    not_applicable: Object.freeze([]),
    not_integrated: Object.freeze(['committed']),
    committed: Object.freeze(['ready_to_merge', 'not_integrated']),
    ready_to_merge: Object.freeze(['merged', 'not_integrated']),
    merged: Object.freeze([]),
    unknown_legacy: Object.freeze([])
  })
});

/** Explicit terminal states per axis. `not_applicable` is fixed, not terminal. */
var TERMINAL_STATES = Object.freeze({
  workflow: Object.freeze(['completed', 'cancelled', 'legacy_completed']),
  execution: Object.freeze(['cancelled']),
  review: Object.freeze([]),
  integration: Object.freeze(['merged', 'unknown_legacy'])
});

/**
 * Imported-only values: never produced by new transitions (CS-14).
 * legacy_completed is only for imported historical `done` records; unknown_legacy only for the
 * same records. They appear here so error messages can say why an edge is refused.
 */
var IMPORTED_ONLY_VALUES = Object.freeze({
  workflow: Object.freeze(['legacy_completed']),
  integration: Object.freeze(['unknown_legacy'])
});

/** Execution states that keep the request "in flight" (CS-02 / CS-16). */
var ACTIVE_EXECUTION = Object.freeze(['queued', 'running', 'validating', 'paused', 'interrupted', 'waiting_for_user', 'built']);
var FAILED_EXECUTION = Object.freeze(['failed', 'timed_out', 'budget_exceeded']);
/** Entering `queued` from these resumes the same execution; every other source needs a new executionId. */
var RESUMABLE_FROM = Object.freeze(['paused', 'interrupted', 'waiting_for_user']);
/** Review states reset to not_reviewed when a new execution attempt is approved. */
var RESET_REVIEW_FROM = Object.freeze(['passed', 'blocked', 'error', 'stale']);
/** Integration states reset to not_integrated on an approved rework attempt. */
var RESET_INTEGRATION_FROM = Object.freeze(['committed', 'ready_to_merge']);

function normalizeAxis(name) {
  if (AXIS_FIELDS[name] !== undefined && AXIS_VALUES[name] !== undefined) { return name; }
  if (FIELD_TO_AXIS[name] !== undefined) { return FIELD_TO_AXIS[name]; }
  return null;
}

function isAxisName(name) {
  return normalizeAxis(name) !== null;
}

function isValueValid(axis, value) {
  var values = AXIS_VALUES[axis];
  return Array.isArray(values) && values.indexOf(value) !== -1;
}

function isTerminalValue(axis, value) {
  var list = TERMINAL_STATES[axis];
  return Array.isArray(list) && list.indexOf(value) !== -1;
}

function edgeExists(axis, from, to) {
  var table = TRANSITIONS[axis];
  if (!table || !Object.prototype.hasOwnProperty.call(table, from)) { return false; }
  return table[from].indexOf(to) !== -1;
}

/**
 * Profile restrictions (STATE-MODEL-V2.md section 4).
 * Returns null when allowed, or { code, message } when forbidden.
 */
function profileRestriction(axis, from, to, profile) {
  if (profile === 'engineering') {
    if (axis === 'workflow' && from === 'pending' && (to === 'completed' || to === 'rejected')) {
      return {
        code: 'PROFILE_FORBIDDEN',
        message: 'engineering requests must pass through planning and approval before ' + to + ' (pending -> ' + to + ' is a Documentation/Information fast-path only)'
      };
    }
    return null;
  }
  if (profile === 'documentation' || profile === 'information') {
    if (axis !== 'workflow') {
      return {
        code: 'PROFILE_FORBIDDEN',
        message: axis + ' axis transitions are not available for the ' + profile + ' profile (execution/review/integration are fixed not_applicable)'
      };
    }
    return null;
  }
  return {
    code: 'PROFILE_FORBIDDEN',
    message: 'unknown workflow profile "' + String(profile) + '"; transition refused'
  };
}

/** Targets reachable from a value on one axis under the table and profile restrictions. */
function allowedTargets(axis, from, profile) {
  var table = TRANSITIONS[axis];
  if (!table || !Object.prototype.hasOwnProperty.call(table, from)) { return []; }
  return table[from].filter(function (to) {
    return profileRestriction(axis, from, to, profile) === null;
  });
}

module.exports = {
  AXIS_FIELDS: AXIS_FIELDS,
  FIELD_TO_AXIS: FIELD_TO_AXIS,
  AXIS_NAMES: AXIS_NAMES,
  AXIS_VALUES: AXIS_VALUES,
  TRANSITIONS: TRANSITIONS,
  TERMINAL_STATES: TERMINAL_STATES,
  IMPORTED_ONLY_VALUES: IMPORTED_ONLY_VALUES,
  ACTIVE_EXECUTION: ACTIVE_EXECUTION,
  FAILED_EXECUTION: FAILED_EXECUTION,
  RESUMABLE_FROM: RESUMABLE_FROM,
  RESET_REVIEW_FROM: RESET_REVIEW_FROM,
  RESET_INTEGRATION_FROM: RESET_INTEGRATION_FROM,
  normalizeAxis: normalizeAxis,
  isAxisName: isAxisName,
  isValueValid: isValueValid,
  isTerminalValue: isTerminalValue,
  edgeExists: edgeExists,
  profileRestriction: profileRestriction,
  allowedTargets: allowedTargets
};
