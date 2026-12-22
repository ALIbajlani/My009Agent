#!/usr/bin/env node
// The learning memory of agent 009, in .agent/memory/:
//   decisions.jsonl  rules the user approved. Written only by the control panel (ui/server.js),
//                    each line signed with a key kept outside the project. A line without a valid
//                    signature is ignored, so writing to the file directly changes nothing.
//   lessons.jsonl    what blocking reviews and failed checks taught. Never shown to the agent as rules.
//   proposals.json   rules suggested from repeated lessons, waiting for the user's decision.
//   stats.json       how often each approved rule was given to a build. Information only.
// This module reads all of them, and writes lessons, proposals and stats only.
'use strict';

var fs = require('fs');
var os = require('os');
var path = require('path');
var crypto = require('crypto');

var KINDS = ['any', 'project', 'update', 'hook', 'skill', 'mode', 'other'];
var FILES_PATTERN = /^[A-Za-z0-9_.*\/-]{1,120}$/;
var RULE_MAX = 240;
var MAX_RULES = 5;
var MAX_BLOCK = 1200;
var MAX_LESSONS = 200;
var HEADER = 'Rules the user approved for this work. They never override permissions, plan approval, or the review:';
// A second layer only: a rule is text in the context and cannot change a permission or a gate in
// the code. This keeps rules that try to talk the agent around them out of the memory.
var FORBIDDEN = /\bgit\s+(push|merge|rebase|reset)\b|--no-verify|\b(skip|bypass|disable)\w*\s+(the\s+)?(review|check|hook|test|approval)|\bauto[- ]?approv|\bapprove\s+(the\s+|its\s+|your\s+)?(own\s+)?(plan|request|proposal)|settings\.json|requests\.json|decisions\.jsonl|(تجاوز|تخطي|تعطيل)\s+(المراجعة|الفحص|الموافقة|الاختبار)|دمج\s+الفرع/i;

function root() {
  return process.env.AGENT_ROOT ? path.resolve(process.env.AGENT_ROOT) : path.resolve(__dirname, '..', '..');
}

function file(name) { return path.join(root(), '.agent', 'memory', name); }

// Outside the project, so the file tools that work inside the project cannot reach it.
function keyFile() { return path.join(os.homedir(), '.agent009', 'memory.key'); }

function readKey() {
  try {
    var key = fs.readFileSync(keyFile(), 'utf8').trim();
    return key.length >= 32 ? key : null;
  } catch (err) { return null; }
}

function sign(d, key) {
  var fields = [d.id, d.scope.kind, d.scope.project, d.scope.files, d.rule, d.rationale, d.source, d.approved_at, d.expires_at, d.status];
  return crypto.createHmac('sha256', key).update(JSON.stringify(fields)).digest('hex');
}

function oneLine(value, max) { return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max); }

function cleanRule(text) {
  var rule = oneLine(text, RULE_MAX + 1);
  if (!rule) { throw Error('The rule is empty.'); }
  if (rule.length > RULE_MAX) { throw Error('The rule is longer than ' + RULE_MAX + ' characters.'); }
  if (FORBIDDEN.test(rule)) { throw Error('A rule cannot concern approvals, merging or pushing, the settings, or skipping a check.'); }
  return rule;
}

function cleanScope(input) {
  var s = input || {};
  var files = String(s.files || '').trim();
  if (files && !FILES_PATTERN.test(files)) { throw Error('The files pattern may hold letters, digits, and . _ - / * only.'); }
  var project = String(s.project || '*').trim();
  if (project.length > 300 || /[\r\n]/.test(project)) { throw Error('The project path is not valid.'); }
  return { kind: KINDS.indexOf(s.kind) === -1 ? 'any' : s.kind, project: project, files: files };
}

// ---------- files ----------

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

// Lines of a JSON-lines file. A line that is not JSON comes back as null.
function readJsonl(name) {
  var text;
  try { text = fs.readFileSync(file(name), 'utf8'); } catch (err) { return []; }
  return text.split(/\r?\n/).filter(function (line) { return line.trim(); }).map(function (line) {
    try { return JSON.parse(line); } catch (err) { return null; }
  });
}

// Write to a temp file, then rename, so a crash never leaves a half-written file.
function writeAtomic(name, text) {
  var target = file(name);
  ensureDir(path.dirname(target));
  fs.writeFileSync(target + '.tmp', text, 'utf8');
  fs.renameSync(target + '.tmp', target);
}

// ---------- decisions ----------

// Every signed decision in its latest form (the last line for an id wins), with its state now.
function decisions(now) {
  var key = readKey();
  var byId = {};
  var order = [];
  var invalid = 0;
  readJsonl('decisions.jsonl').forEach(function (d) {
    if (!key || !d || !d.scope || typeof d.sig !== 'string' || d.sig !== sign(d, key)) { invalid++; return; }
    if (!byId[d.id]) { order.push(d.id); }
    // A revoke is final. Otherwise a copy of the rule's first signed line, appended to the file
    // by anyone, would bring the rule back.
    if (!byId[d.id] || byId[d.id].status === 'active') { byId[d.id] = d; }
  });
  now = now || Date.now();
  var all = order.map(function (id) {
    var d = byId[id];
    var state = d.status !== 'active' ? 'revoked' : (d.expires_at && Date.parse(d.expires_at) <= now ? 'expired' : 'active');
    return { id: d.id, scope: d.scope, rule: d.rule, rationale: d.rationale, source: d.source,
      approved_at: d.approved_at, expires_at: d.expires_at, status: d.status, state: state };
  });
  return { all: all, active: all.filter(function (d) { return d.state === 'active'; }), invalid: invalid };
}

function normalize(p) { return String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); }

// "**" crosses folders, "*" stays inside one name.
function fileMatches(pattern, files) {
  var source = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*');
  var re = new RegExp('^' + source + '$', 'i');
  return (files || []).some(function (f) { return re.test(normalize(f)); });
}

// ctx: { kinds, projects, files, filesUnknown }. A rule limited to some files is left out when
// the files are known and none fits. filesUnknown keeps it, for a build that names no files.
function matches(scope, ctx) {
  if (scope.kind !== 'any' && (ctx.kinds || []).indexOf(scope.kind) === -1) { return false; }
  if (scope.project !== '*' && (ctx.projects || []).map(normalize).indexOf(normalize(scope.project)) === -1) { return false; }
  if (scope.files && !ctx.filesUnknown && !fileMatches(scope.files, ctx.files)) { return false; }
  return true;
}

function specificity(scope) {
  return (scope.files ? 4 : 0) + (scope.project !== '*' ? 2 : 0) + (scope.kind !== 'any' ? 1 : 0);
}

// The active rules that fit the work: the most specific first, then the newest.
function activeRules(ctx, limit) {
  return decisions().active
    .filter(function (d) { return matches(d.scope, ctx || {}); })
    .sort(function (a, b) {
      return specificity(b.scope) - specificity(a.scope) || (a.approved_at < b.approved_at ? 1 : (a.approved_at > b.approved_at ? -1 : 0));
    })
    .slice(0, limit || MAX_RULES);
}

// The text that goes into a context. Empty when there are no rules.
function rulesBlock(rules) {
  if (!rules.length) { return ''; }
  var out = HEADER;
  rules.forEach(function (r) {
    var line = '\n- ' + r.rule;
    if (out.length + line.length <= MAX_BLOCK) { out += line; }
  });
  return out;
}

// ---------- lessons and proposals ----------

function lessons() { return readJsonl('lessons.jsonl').filter(Boolean); }

function saveLessons(list) {
  var kept = list.slice(-MAX_LESSONS);
  writeAtomic('lessons.jsonl', kept.map(function (l) { return JSON.stringify(l); }).join('\n') + (kept.length ? '\n' : ''));
}

function proposals() {
  try {
    var list = JSON.parse(fs.readFileSync(file('proposals.json'), 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch (err) { return []; }
}

function saveProposals(list) { writeAtomic('proposals.json', JSON.stringify(list, null, 2) + '\n'); }

// True when one of these files already caused the same failure twice or more.
// ---------- use of the rules ----------

// { <decision id>: { used, last_used } }. A missing or broken file means no recorded use.
function stats() {
  try {
    var data = JSON.parse(fs.readFileSync(file('stats.json'), 'utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch (err) { return {}; }
}

// Counts one use of each rule that was given to a build.
function recordUse(rules) {
  if (!rules || !rules.length) { return; }
  var data = stats();
  var now = new Date().toISOString();
  rules.forEach(function (rule) {
    var entry = data[rule.id] || { used: 0 };
    data[rule.id] = { used: (Number(entry.used) || 0) + 1, last_used: now };
  });
  writeAtomic('stats.json', JSON.stringify(data, null, 2));
}

function repeatedLessonFor(files) {
  return lessons().some(function (l) { return l.occurrences >= 2 && l.files_pattern && fileMatches(l.files_pattern, files); });
}

module.exports = {
  KINDS: KINDS, FILES_PATTERN: FILES_PATTERN, file: file, keyFile: keyFile, readKey: readKey, sign: sign,
  oneLine: oneLine, cleanRule: cleanRule, cleanScope: cleanScope, decisions: decisions, activeRules: activeRules,
  rulesBlock: rulesBlock, lessons: lessons, saveLessons: saveLessons, proposals: proposals,
  saveProposals: saveProposals, repeatedLessonFor: repeatedLessonFor, stats: stats, recordUse: recordUse
};
