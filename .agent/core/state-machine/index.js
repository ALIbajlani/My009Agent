'use strict';

/**
 * Request state machine package (PHASE 01B).
 *
 * Modules:
 *   transition-rules.js        approved per-axis transition tables and profile restrictions
 *   transition-result.js       structured transition results, error contracts and transition events
 *   legacy-state-adapter.js    pure, non-destructive interpretation of legacy/canonical records
 *   lifecycle-actions.js       named lifecycle actions expanded into axis transitions + evidence
 *   request-state-machine.js   createRequestState / validateTransition / transition / getAllowedTransitions / isTerminal
 *   guarded-request-writer.js  cross-process locked, compare-and-set guarded JSON lifecycle updates
 *
 * The core transition calculations are pure and deterministic: timestamps and event ids are supplied
 * by callers, the original record is never mutated, and transition calculation is independent from
 * event persistence.
 */

var rules = require('./transition-rules.js');
var result = require('./transition-result.js');
var adapter = require('./legacy-state-adapter.js');
var actions = require('./lifecycle-actions.js');
var machine = require('./request-state-machine.js');
var writer = require('./guarded-request-writer.js');

module.exports = {
  // module namespaces
  rules: rules,
  result: result,
  adapter: adapter,
  actions: actions,
  machine: machine,
  writer: writer,

  // core state machine operations
  createRequestState: machine.createRequestState,
  validateTransition: machine.validateTransition,
  canTransition: machine.canTransition,
  transition: machine.transition,
  getAllowedTransitions: machine.getAllowedTransitions,
  isTerminal: machine.isTerminal,
  explainTransitionFailure: machine.explainTransitionFailure,
  checkDelete: machine.checkDelete,

  // legacy interpretation
  adaptLegacy: adapter.adapt,
  legacyStatusView: adapter.legacyStatusView,
  canonicalizeLegacy: adapter.canonicalizeLegacy,

  // guarded persistence
  transitionRequest: writer.transitionRequest,
  patchRequest: writer.patchRequest,
  createRequestGuarded: writer.createRequestGuarded,
  deleteRequestGuarded: writer.deleteRequestGuarded,
  readRequestsStrict: writer.readRequestsStrict
};
