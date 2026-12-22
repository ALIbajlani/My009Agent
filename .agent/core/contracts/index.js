'use strict';

/**
 * Agent 009 V2 contract modules (PHASE 01A) - dependency-free, pure, Node 20 compatible.
 * The state machine and the worker's execution policy use these; this index itself is for the tests.
 */

var validate = require('./validate.js');
var errors = require('./errors.js');
var events = require('./events.js');
var profiles = require('./workflow-profiles.js');
var request = require('./request-contract.js');
var executionResult = require('./execution-result.js');
var reviewResult = require('./review-result.js');
var consistency = require('./consistency-rules.js');

var schemas = {
  request: require('./schemas/request.schema.json'),
  executionResult: require('./schemas/execution-result.schema.json'),
  reviewResult: require('./schemas/review-result.schema.json'),
  error: require('./schemas/error.schema.json'),
  event: require('./schemas/event.schema.json'),
  workflowProfiles: require('./schemas/workflow-profiles.schema.json')
};

module.exports = {
  CONTRACT_VERSION: '1.0',
  validate: validate,
  errors: errors,
  events: events,
  profiles: profiles,
  request: request,
  executionResult: executionResult,
  reviewResult: reviewResult,
  consistency: consistency,
  schemas: schemas
};
