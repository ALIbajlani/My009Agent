#!/usr/bin/env node
// Chooses the Claude model for a task: the cheapest model that can do it well.
//
//   node .agent/tools/route.js "<task text>" [files]     print the choice for a task
//
// Rules, in order:
//   - planning and review always use the strongest model (Opus)
//   - otherwise the task gets points for size, number of files, and hard topics
//   - 0 to 1 points: Haiku, 2 to 3: Sonnet, 4 or more: Opus
//   - after a failed attempt, escalate() moves the task one step up
//
// Fable is not chosen automatically. Set it in .agent/state/models.json when you want it.
'use strict';

var fs = require('fs');
var path = require('path');

var DEFAULTS = {
  haiku: 'claude-haiku-5-5',
  sonnet: 'claude-sonnet-5-5',
  opus: 'claude-opus-5-5',
  fable: 'claude-fable-5-1'
};
var LADDER = ['haiku', 'sonnet', 'opus'];
// Match concepts, not raw word length alone. Keep this deterministic and ES5-compatible.
var CRITICAL_TOPICS = /\b(security|authentication|authorization|auth|encryption|payment|privacy|permissions|access control|database schema|data migration|race condition|concurrency)\b|(أمان|حماية|مصادقة|صلاحيات|تشفير|مدفوعات|ترحيل البيانات)/i;
var COMPLEX_TOPICS = /\b(architecture|architectural|migration|refactor|performance|scalability|distributed|integration|design system|multi[- ]service)\b|(معمارية|هندسة النظام|إعادة هيكلة|تكامل|أداء|توسّع)/i;
var SIMPLE_ACTION = /\b(typo|spelling|rename|label|copy change|text change|comment|formatting|fix the text|change the text)\b|(خطأ إملائي|تعديل نص|تغيير نص|تسمية|تصحيح كلمة)/i;
var LARGE_SCOPE = /\b(entire|whole|complete|end[- ]to[- ]end|from scratch|full application|full project|multiple modules|across services)\b|(كامل|بالكامل|من الصفر|مشروع متكامل|عدة خدمات)/i;

function agentRoot() {
  return process.env.AGENT_ROOT ? path.resolve(process.env.AGENT_ROOT) : path.resolve(__dirname, '..', '..');
}

// The model identifiers. The state file may override any of them.
function models() {
  var file = path.join(agentRoot(), '.agent', 'state', 'models.json');
  var out = {};
  Object.keys(DEFAULTS).forEach(function (k) { out[k] = DEFAULTS[k]; });
  if (fs.existsSync(file)) {
    try {
      var stored = JSON.parse(fs.readFileSync(file, 'utf8'));
      Object.keys(stored).forEach(function (k) { if (typeof stored[k] === 'string') { out[k] = stored[k]; } });
    } catch (err) { /* a broken file leaves the defaults in place */ }
  }
  return out;
}

// Explicit affected files, not the repository's total tracked files.
function affectedCount(task) {
  if (Array.isArray(task.affectedFiles)) { return task.affectedFiles.length; }
  if (typeof task.affectedFiles === 'number' && isFinite(task.affectedFiles)) { return Math.max(0, task.affectedFiles); }
  // "files" is retained for compatibility with existing callers.
  if (typeof task.files === 'number' && isFinite(task.files)) { return Math.max(0, task.files); }
  return 0;
}

function score(task) {
  task = task || {};
  var text = String(task.text || '');
  var files = affectedCount(task);
  var points = 0;
  if (CRITICAL_TOPICS.test(text)) { points += 4; }
  if (COMPLEX_TOPICS.test(text)) { points += 2; }
  if (LARGE_SCOPE.test(text)) { points += 2; }
  if (files > 10) { points += 3; } else if (files >= 4) { points += 2; } else if (files > 1) { points += 1; }
  if (text.length > 1200) { points += 2; } else if (text.length > 400) { points += 1; }
  if (task.failedAttempts) { points += 2; }
  if (SIMPLE_ACTION.test(text) && !CRITICAL_TOPICS.test(text) && !COMPLEX_TOPICS.test(text) && files <= 1 && !LARGE_SCOPE.test(text)) {
    points = Math.min(points, 1);
  }
  // A file that already caused the same failure twice is harder than its task text looks.
  if (Array.isArray(task.affectedFiles) && task.affectedFiles.length) {
    try { if (require('./memory.js').repeatedLessonFor(task.affectedFiles)) { points += 1; } } catch (err) { /* no memory: no change */ }
  }
  return points;
}

function route(task) {
  task = task || {};
  var m = models();
  if (task.kind === 'plan' || task.kind === 'review') {
    return { model: m.opus, tier: 'opus', reason: 'planning and review use the strongest model' };
  }
  var points = score(task);
  var tier = points <= 1 ? 'haiku' : (points <= 3 ? 'sonnet' : 'opus');
  return { model: m[tier], tier: tier, score: points, affectedFiles: affectedCount(task), reason: 'difficulty ' + points + ' points; affected files ' + affectedCount(task) + '; tier ' + tier };
}

// The next model up the ladder. Opus has nothing above it, so it stays Opus.
function escalate(model) {
  var m = models();
  var tier = Object.keys(m).filter(function (k) { return m[k] === model; })[0];
  var index = LADDER.indexOf(tier);
  if (index === -1 || index === LADDER.length - 1) { return model; }
  return m[LADDER[index + 1]];
}

module.exports = { models: models, route: route, escalate: escalate, score: score };

if (require.main === module) {
  var text = process.argv[2];
  if (!text) {
    console.error('Usage: node .agent/tools/route.js "<task text>" [file count | file paths...]');
    process.exit(1);
  }
  var rest = process.argv.slice(3);
  var files = rest.length === 1 && /^\d+$/.test(rest[0]) ? Number(rest[0]) : (rest.length || 1);
  var choice = route({ kind: 'build', text: text, files: files });
  console.log(choice.model + '  (' + choice.reason + ')');
}
