#!/usr/bin/env node
// Turns a blocking review or a failed check into a lesson, and a repeated lesson into a proposal
// for the user. It writes lessons.jsonl and proposals.json only: never decisions, requests, or CLAUDE.md.
// The worker calls it after a review and after finish. By hand, for a request whose review blocked:
//
//   node .agent/tools/memory-distiller.js <request-id>     (counts the lesson once more)
'use strict';

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var MEMORY = require('./memory.js');

var RULES_FILE = path.join(__dirname, '..', 'prompts', 'distill-rules.md');
var CATEGORIES = ['logic', 'missing-test', 'plan-mismatch', 'security', 'input-validation', 'error-handling',
  'rtl-layout', 'accessibility', 'compatibility', 'other'];
var PROPOSE_AT = 2;   // occurrences before a lesson is proposed as a rule
var MAX_PER_REVIEW = 3;

function safePattern(value) {
  var p = String(value || '').trim().replace(/\\/g, '/');
  return MEMORY.FILES_PATTERN.test(p) ? p : '';
}

// The model's answer: { lessons: [...] }. Throws when it is not that; drops items that do not fit.
function parse(raw) {
  var value = String(raw || '').trim();
  if (/^```(?:json)?\s*\n/i.test(value)) { value = value.replace(/^```(?:json)?\s*\n/i, '').replace(/\n```\s*$/, ''); }
  var data = JSON.parse(value);
  if (!data || !Array.isArray(data.lessons)) { throw Error('lessons must be an array'); }
  return data.lessons.slice(0, MAX_PER_REVIEW).filter(function (l) {
    return l && CATEGORIES.indexOf(l.category) !== -1 && MEMORY.oneLine(l.root_cause, 300);
  }).map(function (l) {
    return { kind: 'review', category: l.category, files_pattern: safePattern(l.files_pattern),
      root_cause: MEMORY.oneLine(l.root_cause, 300), fix_pattern: MEMORY.oneLine(l.fix_pattern, 300),
      rule: MEMORY.oneLine(l.rule, 300) };
  });
}

function signatureOf(item) {
  var seed = item.category + '|' + item.files_pattern.toLowerCase() + '|' + (item.seed || '');
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 16);
}

// Suggests a rule for each lesson seen often enough, once. The user decides in the control panel.
function propose(list) {
  var proposals = MEMORY.proposals();
  var added = false;
  list.forEach(function (l) {
    if (l.occurrences < PROPOSE_AT || !l.suggested_rule) { return; }
    if (proposals.some(function (p) { return p.evidence && p.evidence.lessons.indexOf(l.signature) !== -1; })) { return; }
    var rule;
    try { rule = MEMORY.cleanRule(l.suggested_rule); } catch (err) { return; }
    proposals.push({
      id: 'prop-' + Date.now().toString(36) + '-' + l.signature.slice(0, 4),
      scope: { kind: 'any', project: '*', files: l.files_pattern },
      rule: rule,
      rationale: l.root_cause,
      evidence: { lessons: [l.signature], requests: l.requests.slice(), occurrences: l.occurrences },
      created_at: new Date().toISOString(),
      status: 'pending',
      decided_at: null,
      decision_id: null
    });
    added = true;
  });
  if (added) { MEMORY.saveProposals(proposals); }
}

function record(request, items) {
  if (!items.length) { return; }
  var list = MEMORY.lessons();
  var now = new Date().toISOString();
  items.forEach(function (item) {
    var signature = signatureOf(item);
    var lesson = list.filter(function (l) { return l.signature === signature; })[0];
    if (!lesson) {
      lesson = { signature: signature, kind: item.kind, category: item.category, files_pattern: item.files_pattern,
        root_cause: '', fix_pattern: '', suggested_rule: '', occurrences: 0, requests: [], last_seen: now };
      list.push(lesson);
    }
    lesson.occurrences++;
    lesson.last_seen = now;
    lesson.root_cause = item.root_cause || lesson.root_cause;
    lesson.fix_pattern = item.fix_pattern || lesson.fix_pattern;
    lesson.suggested_rule = item.rule || lesson.suggested_rule;
    if (lesson.requests.indexOf(request.id) === -1) { lesson.requests = lesson.requests.concat(request.id).slice(-20); }
  });
  MEMORY.saveLessons(list);
  propose(list);
}

// After a blocking review. `run(prompt)` asks the model and returns its text, or '' on failure.
// Returns the number of lessons recorded.
function afterReview(request, reviewText, diff, run) {
  var files = [];
  String(diff || '').replace(/^diff --git a\/(.+?) b\//gm, function (all, name) {
    if (files.indexOf(name) === -1 && files.length < 40) { files.push(name); }
    return all;
  });
  var raw = run('Changed files:\n' + (files.join('\n') || '(not known)') + '\n\n## Review\n' + String(reviewText || '').slice(0, 8000));
  var items;
  try { items = parse(raw); } catch (err) { return 0; }
  record(request, items);
  return items.length;
}

// After a failed quality check. No model call: the first failing line is the lesson.
function checkFailed(request, step, output) {
  var lines = String(output || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  var line = lines.filter(function (l) { return /fail|error|assert|not ok/i.test(l); })[0] || lines[lines.length - 1];
  if (!line) { return; }
  record(request, [{ kind: 'check', category: 'failed-check', files_pattern: safePattern((step.affectedFiles || [])[0]),
    root_cause: MEMORY.oneLine(line, 300), fix_pattern: '', rule: '', seed: line.replace(/\d+/g, '#').slice(0, 200) }]);
}

// After a request finishes with an OK review: the fix for its earlier lessons is confirmed.
function afterFinish(request) {
  var list = MEMORY.lessons();
  var changed = false;
  list.forEach(function (l) {
    if (l.requests.indexOf(request.id) !== -1 && !l.confirmed) { l.confirmed = true; changed = true; }
  });
  if (changed) { MEMORY.saveLessons(list); }
}

module.exports = { RULES_FILE: RULES_FILE, CATEGORIES: CATEGORIES, parse: parse, afterReview: afterReview,
  checkFailed: checkFailed, afterFinish: afterFinish };

if (require.main === module) {
  var id = process.argv[2];
  if (!id) {
    console.error('Usage: node .agent/tools/memory-distiller.js <request-id>');
    process.exit(1);
  }
  var worker = require('./worker.js');
  var reviewFile = path.join(worker.STATE, 'reviews', id + '.md');
  if (!fs.existsSync(reviewFile)) {
    console.error('No review recorded for ' + id);
    process.exit(2);
  }
  console.log('Lessons recorded: ' + worker.distill(id, fs.readFileSync(reviewFile, 'utf8'), ''));
}
