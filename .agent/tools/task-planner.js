#!/usr/bin/env node
// Validates read-only model-generated draft DAGs. Approval is always a separate UI action.
'use strict';
var path = require('path');
var TASKS = require('./task-decomposer.js');
var RULES_FILE = path.join(__dirname, '..', 'prompts', 'task-planner-rules.md');
function prompt(brief, plan) {
  return 'User request:\n' + String(brief || '').slice(0, 8000) +
    '\n\nApproved-for-review project plan (NOT approved for execution):\n' + String(plan || '').slice(0, 24000) +
    '\n\nReturn ONLY a JSON object with a tasks array. No prose or markdown.';
}
function parse(raw) {
  var value = String(raw || '').trim();
  if (/^```(?:json)?\s*\n/i.test(value)) { value = value.replace(/^```(?:json)?\s*\n/i, '').replace(/\n```\s*$/, ''); }
  var data = JSON.parse(value);
  if (!data || Object.keys(data).some(function (key) { return key !== 'tasks'; })) { throw Error('only tasks is allowed at top level'); }
  return TASKS.validate(data);
}
module.exports = { prompt: prompt, parse: parse, RULES_FILE: RULES_FILE };
