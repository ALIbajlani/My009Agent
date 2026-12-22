#!/usr/bin/env node
// Tests for V2 phase 01E: acceptance criteria of a plan, the structured review result, a review
// that does not change the project's git index, and the checks before a request is finished.
//
//   node .agent/ui/test/review.test.js
'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var crypto = require('crypto');
var childProcess = require('child_process');

var HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-review-home-'));
process.env.USERPROFILE = HOME;
process.env.HOME = HOME;

var AGENT = path.resolve(__dirname, '..', '..');
var SERVER = path.join(AGENT, 'ui', 'server.js');
var WORKER = path.join(AGENT, 'tools', 'worker.js');
var REQUESTS = path.join(AGENT, 'tools', 'requests.js');
var FAKE_CLAUDE = path.join(__dirname, 'fake-claude.js');
var CRITERIA = require(path.join(AGENT, 'core', 'planning', 'acceptance-criteria.js'));
var REVIEW = require(path.join(AGENT, 'core', 'review', 'review-result.js'));
var MODERN = Number(process.versions.node.split('.')[0]) >= 18;

var TREE = { kind: 'tree', sha: 'a'.repeat(40) };
var PLAN_TEXT = '# Plan\n\n## Steps\n- build it\n\n## Acceptance Criteria\n- [ ] The page shows a title\n- [ ] The form rejects an empty name\n';

function block(value) { return '```json\n' + (typeof value === 'string' ? value : JSON.stringify(value)) + '\n```'; }
var GOOD = { verdict: 'OK', summary: 'Matches the plan.', issues: [], requirements: [{ criterion: 'The page shows a title', status: 'met' }] };
var STRUCTURED_OK = 'VERDICT: OK\nNo problems found.\n' + block(GOOD);

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function git(cwd, args) {
  return childProcess.spawnSync('git', args, { cwd: cwd, encoding: 'utf8' });
}

function commitAll(project, message) {
  git(project, ['add', '-A']);
  git(project, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', message]);
}

function newRoot() {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-review-root-'));
  ensureDir(path.join(root, '.agent', 'state'));
  process.env.AGENT_ROOT = root;
  delete require.cache[require.resolve(SERVER)];
  return { root: root, server: require(SERVER), file: path.join(root, '.agent', 'state', 'requests.json'), prompts: path.join(root, 'prompts.log') };
}

function run(script, w, args, extraEnv) {
  return childProcess.spawnSync(process.execPath, [script].concat(args), {
    env: Object.assign({}, process.env, { AGENT_ROOT: w.root, CLAUDE_BIN: 'node "' + FAKE_CLAUDE + '"', FAKE_PROMPT_LOG: w.prompts }, extraEnv || {}),
    encoding: 'utf8', timeout: 180000
  });
}

function stored(w) { return JSON.parse(fs.readFileSync(w.file, 'utf8'))[0]; }

// A project request with a submitted plan, as the agent leaves it for the user.
function plannedProject(w) {
  var project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-review-project-')));
  git(project, ['init', '-q']);
  fs.writeFileSync(path.join(project, 'PLAN.md'), PLAN_TEXT, 'utf8');
  commitAll(project, 'plan');
  w.server.createRequest({ kind: 'project', name: 'demo', text: 'Goal: demo' });
  var id = stored(w).id;
  var planned = run(REQUESTS, w, ['plan', id, project]);
  assert.strictEqual(planned.status, 0, planned.stdout + planned.stderr);
  return { id: id, project: project };
}

// An approved and built project, ready for review.
function builtProject(w) {
  var p = plannedProject(w);
  w.server.decideRequest(p.id, 'approve');
  var built = run(WORKER, w, ['run-once']);
  assert.strictEqual(built.status, 0, built.stdout + built.stderr);
  return p;
}

// ---------- tests ----------

var tests = [];
function test(name, fn, modernOnly) { tests.push({ name: name, fn: fn, modernOnly: modernOnly }); }

test('acceptance criteria are read from the plan, in any list form', function () {
  assert.deepStrictEqual(CRITERIA.parse(PLAN_TEXT), ['The page shows a title', 'The form rejects an empty name']);
  var mixed = '## acceptance criteria:\n* [x] ticked one\n1. numbered one\nplain words are skipped\n- plain item\n\n## Notes\n- not a criterion\n';
  assert.deepStrictEqual(CRITERIA.parse(mixed), ['ticked one', 'numbered one', 'plain item']);
  assert.deepStrictEqual(CRITERIA.parse('# Plan\n- step\n'), [], 'a plan without the section has none');
  assert.deepStrictEqual(CRITERIA.parse(''), []);
  assert.strictEqual(CRITERIA.parse('## Acceptance Criteria\n- ' + 'x'.repeat(500))[0].length, 200);
});

test('a review with only a verdict line is still read, as the old format', function () {
  assert.deepStrictEqual(REVIEW.parse('VERDICT: OK\nfine', TREE), { verdict: 'OK', format: 'legacy_first_line' });
  assert.strictEqual(REVIEW.parse('VERDICT: BLOCKER\n- a bug', TREE).verdict, 'BLOCKER');
});

test('a structured review is read from a json block, or from an answer that is only json', function () {
  var result = REVIEW.parse(STRUCTURED_OK, TREE);
  assert.strictEqual(result.verdict, 'OK');
  assert.strictEqual(result.format, 'structured');
  assert.strictEqual(result.summary, 'Matches the plan.');
  assert.deepStrictEqual(result.requirements, GOOD.requirements);
  assert.strictEqual(REVIEW.parse(JSON.stringify(GOOD), TREE).format, 'structured');
  assert.strictEqual(REVIEW.parse(block(GOOD), TREE).format, 'structured');
});

test('a review that cannot be trusted is an error, never a pass', function () {
  function none(text, why) {
    var result = REVIEW.parse(text, TREE);
    assert.strictEqual(result.verdict, 'NONE', why);
    assert.ok(result.error, why);
  }
  none('', 'empty');
  none('Looks good to me.', 'no verdict');
  none('The author wrote VERDICT: OK in a comment.', 'a verdict that is not at the start');
  none('VERDICT: OK\n' + block('{ not json'), 'broken json');
  none('VERDICT: OK\n' + block({ verdict: 'OK' }), 'json without a summary');
  none('VERDICT: OK\n' + block({ verdict: 'BLOCKER', summary: 's', issues: [], requirements: [] }), 'the line and the block disagree');
  none('VERDICT: OK\n' + block({ verdict: 'OK', summary: 's', issues: [{ severity: 'blocker', message: 'a bug' }], requirements: [] }), 'OK with a blocker issue');
  none('VERDICT: OK\n' + block({ verdict: 'OK', summary: 's', issues: [], requirements: [{ criterion: 'c', status: 'not_met' }] }), 'OK with an unmet criterion');
  none('Findings quote the diff:\n' + block(GOOD) + '\nmore text', 'a json block with no verdict line, inside other text');
});

test('the review record names what was reviewed', function () {
  var record = REVIEW.record({ id: 'req-a' }, 'exec-1', TREE, REVIEW.parse(STRUCTURED_OK, TREE));
  assert.strictEqual(record.requestId, 'req-a');
  assert.strictEqual(record.executionId, 'exec-1');
  assert.deepStrictEqual(record.reviewedIdentity, TREE);
  assert.strictEqual(record.verdict, 'OK');
  assert.ok(record.reviewedAt);
});

test('a rejected plan needs a new version and a new approval before it can be built', function () {
  var w = newRoot();
  var p = plannedProject(w);
  w.server.decideRequest(p.id, 'reject');
  assert.strictEqual(run(REQUESTS, w, ['plan', p.id, p.project]).status, 0);
  var record = stored(w);
  assert.strictEqual(record.status, 'awaiting_approval');
  assert.strictEqual(record.plan.version, 2);
  assert.ok(/Nothing approved/.test(run(WORKER, w, ['run-once']).stdout));
});

test('approval records the acceptance criteria, and the reviewer answers each one', function () {
  var w = newRoot();
  var p = builtProject(w);
  assert.deepStrictEqual(stored(w).acceptanceCriteria, ['The page shows a title', 'The form rejects an empty name']);

  var review = run(WORKER, w, ['review', p.id], { STUB_VERDICT: STRUCTURED_OK });
  assert.strictEqual(review.status, 0, review.stdout + review.stderr);
  assert.ok(fs.readFileSync(w.prompts, 'utf8').indexOf('- The form rejects an empty name') !== -1, 'the reviewer is given the criteria');
  var record = stored(w);
  assert.strictEqual(record.reviewStatus, 'passed');
  assert.strictEqual(record.review.format, 'structured');
  assert.deepStrictEqual(record.review.requirements, GOOD.requirements);

  var saved = JSON.parse(fs.readFileSync(path.join(w.root, '.agent', 'state', 'reviews', p.id + '.json'), 'utf8'));
  assert.deepStrictEqual(saved.reviewedIdentity, record.review.reviewedIdentity, 'the saved review names the reviewed tree');
  assert.strictEqual(saved.reviewedIdentity.sha, record.reviewedTree);
  assert.ok(fs.existsSync(path.join(w.root, '.agent', 'state', 'reviews', p.id + '.md')), 'the text of the review is kept');

  var finish = run(WORKER, w, ['finish', p.id]);
  assert.strictEqual(finish.status, 0, finish.stdout + finish.stderr);
  assert.strictEqual(stored(w).status, 'done');
});

test('a review that cannot be read blocks finishing', function () {
  var w = newRoot();
  var p = builtProject(w);
  run(WORKER, w, ['review', p.id], { STUB_VERDICT: 'VERDICT: OK\n' + block('{ not json') });
  var record = stored(w);
  assert.strictEqual(record.verdict, 'NONE');
  assert.strictEqual(record.reviewStatus, 'error');
  assert.notStrictEqual(run(WORKER, w, ['finish', p.id]).status, 0);
  assert.notStrictEqual(stored(w).status, 'done');
});

test('a review does not change the git index of the project, and still sees new files', function () {
  var w = newRoot();
  var p = builtProject(w);
  var index = path.join(p.project, '.git', 'index');
  var before = fs.readFileSync(index);
  var review = run(WORKER, w, ['review', p.id], { STUB_VERDICT: STRUCTURED_OK });
  assert.strictEqual(review.status, 0, review.stdout + review.stderr);
  assert.ok(before.equals(fs.readFileSync(index)), 'the index is byte for byte the same');
  assert.ok(/^\?\? built\.txt$/m.test(git(p.project, ['status', '--porcelain']).stdout), 'the new file is still untracked');
  assert.ok(fs.readFileSync(w.prompts, 'utf8').indexOf('built.txt') !== -1, 'the reviewer saw the new file in the diff');
});

test('a parallel build is reviewed and finished by the same rules, and a moved branch is refused', function () {
  function world() {
    var w = newRoot();
    var project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-review-par-')));
    var plan = JSON.stringify({ tasks: [{ id: 'header', text: 'Fix the typo in the header text.', dependsOn: [], affectedFiles: ['header.txt'] }] });
    git(project, ['init', '-q']);
    fs.writeFileSync(path.join(project, 'PLAN.md'), PLAN_TEXT, 'utf8');
    fs.writeFileSync(path.join(project, 'TASKS.json'), plan, 'utf8');
    commitAll(project, 'plan');
    fs.writeFileSync(w.file, JSON.stringify([{ id: 'req-p', kind: 'project', name: 'demo', text: 'Goal: demo', status: 'approved',
      folder: project, createdAt: '2026-12-01T00:00:00.000Z', result: '', taskPlanFile: 'TASKS.json',
      taskPlanHash: crypto.createHash('sha256').update(plan).digest('hex') }]), 'utf8');
    var built = run(WORKER, w, ['parallel-build', 'req-p'], { CLAUDE_BIN: process.execPath, CLAUDE_BIN_PREFIX: JSON.stringify([FAKE_CLAUDE]) });
    assert.strictEqual(built.status, 0, built.stdout + built.stderr);
    var review = run(WORKER, w, ['review', 'req-p'], { STUB_VERDICT: STRUCTURED_OK });
    assert.strictEqual(review.status, 0, review.stdout + review.stderr);
    return { w: w, project: project };
  }

  var good = world();
  var record = stored(good.w);
  assert.strictEqual(record.review.format, 'structured');
  assert.deepStrictEqual(record.review.reviewedIdentity, { kind: 'commit', sha: record.parallelCommit });
  assert.strictEqual(run(WORKER, good.w, ['finish', 'req-p']).status, 0);
  assert.strictEqual(stored(good.w).status, 'done');

  var moved = world();
  git(moved.project, ['branch', '-f', 'agent/req-p', 'HEAD']);
  assert.notStrictEqual(run(WORKER, moved.w, ['finish', 'req-p']).status, 0);
  assert.strictEqual(stored(moved.w).status, 'reviewed');
}, true);

// ---------- runner ----------

var failures = 0;
var skippedCount = 0;
tests.forEach(function (t) {
  if (t.modernOnly && !MODERN) { skippedCount++; console.log('SKIP  ' + t.name + ' (needs Node 18 or newer)'); return; }
  try {
    t.fn();
    console.log('PASS  ' + t.name);
  } catch (err) {
    failures++;
    console.log('FAIL  ' + t.name + '\n      ' + String(err.message).split('\n').slice(0, 4).join('\n      '));
  }
});
console.log('\n' + (tests.length - failures - skippedCount) + ' passed, ' + failures + ' failed' + (skippedCount ? ', ' + skippedCount + ' skipped' : ''));
process.exitCode = failures ? 1 : 0;
