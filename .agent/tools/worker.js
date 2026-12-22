#!/usr/bin/env node
// Runs approved project requests without a chat session.
//
//   node .agent/tools/worker.js run-once            build the first approved request on its own branch
//   node .agent/tools/worker.js review <id>         independent review of the branch's changes
//   node .agent/tools/worker.js finish <id>         commit on the request branch, if the review passed
//   node .agent/tools/worker.js parallel-build <id> build the tasks of an approved task plan side by side (Node 18+)
//   recover | resume <id> | pause <id> | cancel <id> | status <id> | budget <id> <calls> | plan-tasks <id> | parallel-status
//
// Rules the worker enforces:
//   - only requests approved in the control panel are built
//   - every request works on its own branch, agent/<id>, never on the base branch
//   - a request finishes only after a review whose verdict is OK
//   - the worker never pushes, merges, or resets
//
// CLAUDE_BIN overrides the claude command (the tests use a fake one).
'use strict';

// The requests are stored in SQLite, which the system node may not have.
if (require.main === module) { require('../core/storage/runtime.js').ensure(); }

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var AGENT = path.resolve(__dirname, '..', '..');
var server = require(path.join(AGENT, '.agent', 'ui', 'server.js'));
var ROUTE = require(path.join(AGENT, '.agent', 'tools', 'route.js'));
var TASKS = require(path.join(AGENT, '.agent', 'tools', 'task-decomposer.js'));
var DRAFT = require(path.join(AGENT, '.agent', 'tools', 'task-planner.js'));
var SCHEDULER = require(path.join(AGENT, '.agent', 'tools', 'safe-scheduler.js'));
var LIFE = require(path.join(AGENT, '.agent', 'tools', 'lifecycle.js'));
var POLICY = require(path.join(AGENT, '.agent', 'core', 'execution', 'policy.js'));
var QUALITY = require(path.join(AGENT, '.agent', 'core', 'quality', 'quality-adapter.js'));
var BUDGET = require(path.join(AGENT, '.agent', 'core', 'budget', 'budget.js'));
var PROFILES = require(path.join(AGENT, '.agent', 'core', 'quality', 'profiles.js'));
var REVIEW = require(path.join(AGENT, '.agent', 'core', 'review', 'review-result.js'));
var DISTILL = require(path.join(AGENT, '.agent', 'tools', 'memory-distiller.js'));
var STATE = path.join(server.ROOT, '.agent', 'state');
var REVIEW_LIMIT = POLICY.LIMITS.reviewLimit;
// Fixed rules, sent as an appended system prompt so they sit in the cached prefix. The message
// carries only the task, which is the part that changes from run to run.
var BUILD_RULES_FILE = path.join(AGENT, '.agent', 'prompts', 'build-rules.md');
var REVIEW_RULES_FILE = path.join(AGENT, '.agent', 'prompts', 'review-rules.md');
var GIT = require(path.join(AGENT, '.agent', 'core', 'git', 'git-service.js'));
var CLAUDE = require(path.join(AGENT, '.agent', 'core', 'providers', 'claude-provider.js'));
var IDENTITY = GIT.IDENTITY;
var git = GIT.git;
var currentBranch = GIT.currentBranch;
var ensureRepo = GIT.ensureRepo;
var workTree = GIT.workTree;
var parseResult = CLAUDE.parseResult;
var runClaude = CLAUDE.run;

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function monitorEvent(id, task, model, phase, detail) {
  try {
    var file = path.join(STATE, 'worker-monitor.jsonl');
    ensureDir(path.dirname(file));
    fs.appendFileSync(file, JSON.stringify({timestamp: new Date().toISOString(), requestId: id,
      taskId: task, model: model || null, phase: phase, detail: String(detail || '').slice(0, 500),
      runId: process.pid + ':' + id + ':' + task}) + '\n', 'utf8');
  } catch (err) { console.error('Monitor event not recorded: ' + err.message); }
}
function say(message) { console.log(message); }
function die(message, code) { console.error(message); process.exit(code || 1); }

function readRequests() { return server.readRequests(); }

// A status change goes through the state machine (lifecycle.js). One it refuses stops the worker
// with the machine's reason. Returns the stored record.
function change(fn) {
  var record;
  try { record = fn(); } catch (err) { die(err.message, 3); }
  // The change is stored. A sync that fails (a broken hooks.json, for one) must not stop a build half way.
  try { server.syncAll(); } catch (err) { console.error('Stored, but the settings were not synced: ' + err.message); }
  return record;
}

// Changes fields that are not part of the lifecycle (model, usage, task plan).
function update(id, patch) {
  return change(function () { return LIFE.patch(id, patch, 'worker'); });
}

// The normalized result of a build attempt, the same shape for the serial and the parallel path.
// ctx: { strategy, startedAt, tasks, quality, workspace }.
function buildResult(request, executionId, status, artifact, error, ctx) {
  var c = ctx || {};
  return POLICY.executionResult({ requestId: request.id, executionId: executionId, strategy: c.strategy || 'serial',
    planId: request.plan && request.plan.planId, status: status, artifact: artifact, error: error, tasks: c.tasks,
    quality: c.quality, startedAt: c.startedAt || new Date().toISOString(), workspace: c.workspace });
}

function failRequest(request, executionId, message, fields, ctx) {
  var checkBlocked = Boolean(ctx && ctx.quality && ctx.quality.some(QUALITY.blocks));
  var error = POLICY.failure(message, checkBlocked ? 'QUALITY_FAILED' : undefined);
  var extra = fields || {};
  extra.executionResult = buildResult(request, executionId, 'failed', null, error, ctx);
  return change(function () { return LIFE.fail(request, executionId, error, extra); });
}

// The checks on the whole result, after the last task (V2 phase 05). cwd is where the result is:
// the project folder, or the staging worktree of a parallel build. Returns the check that blocks.
function finalChecks(request, cwd, depsFrom, changedFiles, ctx, skipProjectCheck) {
  var blocked = null;
  var auto = PROFILES.settings(STATE).autoProjectCheck === true;
  PROFILES.checks(cwd, request, changedFiles, { auto: auto, depsFrom: depsFrom }).forEach(function (item) {
    if (blocked || (skipProjectCheck && item.name === 'projectCheck')) { return; }
    var check = QUALITY.run({ check: item.check, files: item.files, cwd: cwd, depsFrom: depsFrom, name: item.name,
      logPath: path.join(STATE, 'runs', request.id + '-' + item.name + '.log') });
    monitorEvent(request.id, 'request', null, 'quality.' + check.status.toLowerCase(), item.name);
    ctx.quality.push(QUALITY.row(check));
    if (QUALITY.blocks(check)) { blocked = check; }
  });
  return blocked;
}

function changedFilesOf(cwd, from, to) {
  // -z gives the names as they are; without it git quotes a name that is not ASCII.
  return git(cwd, ['diff', '--name-only', '-z', from, to]).out.split('\0').filter(Boolean);
}

// Removes what a parallel build made in git: the task worktrees, the staging worktree, and their
// branches. The request branch agent/<id> is not touched. Never throws: problems are returned.
function cleanParallelWorkspace(folder, workspace, runId, tasks) {
  var WT = require('./isolated-worktree-manager.js');
  var warnings = [];
  var items = tasks.map(function (t) { return { dir: path.join(workspace, 'task-' + t.id), branch: 'agent009/' + runId + '-' + t.id }; })
    .concat([{ dir: path.join(workspace, 'staging'), branch: 'agent009/stage-' + runId }]);
  items.forEach(function (item) {
    // A worker that died while git was making a worktree leaves it locked, and a locked one is
    // not pruned even when its folder is gone. Unlocking one that is not locked changes nothing.
    git(folder, ['worktree', 'unlock', '--', item.dir]);
    if (fs.existsSync(item.dir)) {
      try { WT.remove(folder, item.dir, item.branch); } catch (err) {
        // A failed task leaves uncommitted work, which the manager refuses to remove. Its log is kept.
        var forced = git(folder, ['worktree', 'remove', '--force', '--force', '--', item.dir]);
        if (forced.code !== 0) {
          // git made only half of it before the worker died, so git does not know it. The folder
          // is the agent's own, inside its workspace, and is removed as a plain folder.
          try {
            if (path.resolve(item.dir).indexOf(path.resolve(workspace) + path.sep) !== 0) { throw new Error('outside the workspace'); }
            fs.rmSync(item.dir, { recursive: true, force: true });
          } catch (gone) { warnings.push('worktree not removed: ' + item.dir + ' (' + forced.err + ')'); }
        }
      }
    }
    if (git(folder, ['rev-parse', '--verify', '--quiet', 'refs/heads/' + item.branch]).code === 0 &&
        git(folder, ['branch', '-D', item.branch]).code !== 0) {
      warnings.push('branch not removed: ' + item.branch);
    }
  });
  git(folder, ['worktree', 'prune']);
  try { if (fs.existsSync(workspace)) { fs.rmdirSync(workspace); } } catch (err) { warnings.push('workspace folder not removed: ' + workspace); }
  var out = { ref: workspace, cleaned: warnings.length === 0 };
  if (warnings.length) { out.cleanupWarning = warnings.join('; '); }
  monitorEvent(runId, 'request', null, 'workspace.cleaned', out.cleanupWarning || 'Parallel workspace removed');
  return out;
}

// The parallel runner starts claude without a shell. CLAUDE_BIN_PREFIX (a JSON list) gives leading
// arguments, for a claude that is started as "node <script>".
function asyncClaudeOptions(options) {
  if (process.env.CLAUDE_BIN_PREFIX) { options.binArgsPrefix = JSON.parse(process.env.CLAUDE_BIN_PREFIX); }
  return options;
}

// What a build produced, as the state machine records it: the tree of the request branch's folder.
function treeArtifact(request, folder, executionId) {
  var tree = workTree(folder);
  var base = request.baseBranch || currentBranch(folder);
  return { executionId: executionId, strategy: 'serial', branch: request.branch || currentBranch(folder), baseBranch: base,
    baseCommit: git(folder, ['rev-parse', base]).out, identity: { kind: 'tree', sha: tree }, treeSha: tree };
}

function commitArtifact(request, executionId) {
  return { executionId: executionId, strategy: 'parallel', branch: request.branch, baseBranch: request.baseBranch,
    baseCommit: request.parallelBaseCommit, identity: { kind: 'commit', sha: request.parallelCommit }, commitSha: request.parallelCommit };
}

function findRequest(id) {
  var match = readRequests().filter(function (r) { return r.id === id; })[0];
  if (!match) { die('No request with id ' + id, 2); }
  return match;
}

// Appends one run's token use to the request, so the panel can show the real cost and cache share.
function recordUsage(id, phase, model, usage) {
  if (!usage) { return; }
  var list = findRequest(id).usage || [];
  list.push({
    phase: phase, model: model, input: usage.input, output: usage.output,
    cacheRead: usage.cacheRead, cacheWrite: usage.cacheWrite, costUsd: usage.costUsd,
    at: new Date().toISOString()
  });
  update(id, { usage: list });
}

// The message for a build: only what changes between runs. The rules live in BUILD_RULES_FILE.
function buildTask(request, folder) {
  var skill = path.join(folder, '.agent', 'skills', 'project-builder.md');
  if (!fs.existsSync(skill)) { skill = path.join(AGENT, '.agent', 'skills', 'project-builder.md'); }
  var isUpdate = request.kind === 'update';
  return [
    'Task: ' + (isUpdate
      ? 'apply an update to the existing project in this folder. Read the change plan, then the project, and keep what already works.'
      : 'build the project described in the plan.'),
    'Request: ' + request.id,
    'Plan file: ' + (isUpdate ? 'UPDATES/' + request.id + '.md' : 'PLAN.md'),
    'Procedure file: ' + skill,
    '',
    isUpdate ? 'The update the user asked for:' : 'The brief from the user:',
    request.text
  ].join('\n');
}

// Learning never blocks the workflow: a failure here is reported and the work goes on.
function learn(what, fn) {
  try { return fn(); } catch (err) { console.error('Memory not updated (' + what + '): ' + err.message); return 0; }
}

// Asks the cheapest model, with no tools, what a blocking review teaches. Returns the lesson count.
function distill(id, reviewText, diff) {
  return learn('review', function () {
    var request = findRequest(id);
    return DISTILL.afterReview(request, reviewText, diff, function (prompt) {
      var model = ROUTE.models().haiku;
      var run = runClaude(prompt, request.folder, path.join(STATE, 'runs', id + '-distill.log'), model, DISTILL.RULES_FILE, true);
      recordUsage(id, 'distill', model, run.usage);
      return run.code === 0 ? run.stdout : '';
    });
  });
}

function reviewFile(id) { return path.join(STATE, 'reviews', id + '.md'); }

// Draft generation is deliberately restricted to requests awaiting user approval.
// A draft is not approval, and this command never starts the build worker.
function planTasks(id) {
  var request = findRequest(id);
  if (request.status !== 'awaiting_approval' || (request.kind !== 'project' && request.kind !== 'update')) {
    die('Task planning requires a project/update awaiting approval.', 3);
  }
  var folder = request.folder;
  if (!folder || !fs.existsSync(folder)) { die('Project folder missing.', 3); }
  var planRel = request.kind === 'update' ? 'UPDATES/' + id + '.md' : 'PLAN.md';
  var planPath = path.join(folder, planRel);
  if (!fs.existsSync(planPath)) { die('Plan missing: ' + planRel, 3); }
  var text = fs.readFileSync(planPath, 'utf8');
  var prompt = DRAFT.prompt(request.text, text);
  var model = ROUTE.route({ kind: 'plan' }).model;
  var log = path.join(STATE, 'runs', id + '-task-plan.log');
  var run = runClaude(prompt, folder, log, model, DRAFT.RULES_FILE, true);
  recordUsage(id, 'task-plan', model, run.usage);
  if (run.code !== 0) { die('Task planner failed. Log: ' + log, 1); }
  var steps;
  try { steps = DRAFT.parse(run.stdout); }
  catch (err) { die('Invalid generated task plan: ' + err.message, 2); }
  // No overwrite of existing task plans: an operator must review before replacing.
  // The model call is long. A request that was decided meanwhile must not get a task plan that
  // nobody saw before the approval.
  if (findRequest(id).status !== 'awaiting_approval') { die('The request was decided while the draft was being written. The draft is discarded.', 3); }
  var relative = '.agent/plans/' + id + '.json';
  var target = path.join(folder, relative);
  if (fs.existsSync(target)) { die('Task plan already exists: ' + relative, 3); }
  ensureDir(path.dirname(target));
  fs.writeFileSync(target, JSON.stringify({ tasks: steps }, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  update(id, { taskPlanFile: relative, taskPlanStatus: 'draft', taskCount: steps.length, taskPlanHash: crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex') });
  say('Draft created: ' + target + '. Review it and approve the request in the control panel.');
}

// ---------- commands ----------

function previewSchedule(id) {
  var request = findRequest(id);
  if (!request.taskPlanFile || !request.folder) { die('Request has no DAG plan.', 3); }
  var rel = String(request.taskPlanFile).replace(/\\/g, '/');
  if (!/^[a-zA-Z0-9_./-]+\.json$/.test(rel) || rel.split('/').indexOf('..') !== -1) { die('Unsafe task plan path.', 3); }
  var base = fs.realpathSync(request.folder);
  var target = fs.realpathSync(path.resolve(base, rel));
  if (target.indexOf(base + path.sep) !== 0) { die('Plan outside project.', 3); }
  if (request.taskPlanHash && crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex') !== request.taskPlanHash) { die('Task plan changed after approval.', 3); }
  var result = SCHEDULER.preview(JSON.parse(fs.readFileSync(target, 'utf8')), 2);
  say(JSON.stringify(result, null, 2));
}

// ---------- recovery (V2 phase 03) ----------

var HALTED = ['paused', 'interrupted'];
var LEASE_MS = 2 * POLICY.LIMITS.runTimeoutMs;   // a build without a recorded worker, silent this long, is dead

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (err) { return err.code === 'EPERM'; }
}

// Marks builds whose worker is gone as interrupted. It never restarts anything: `resume` does,
// when the user asks. A record it cannot change is reported and left as it is.
function recover() {
  var found = 0;
  readRequests().forEach(function (r) {
    if (['queued', 'running', 'validating'].indexOf(r.executionStatus) === -1) { return; }
    var evidence = null;
    if (r.worker && r.worker.pid) {
      if (!alive(r.worker.pid)) { evidence = { reason: 'worker_dead', detail: 'worker process ' + r.worker.pid + ' is not running' }; }
    } else if (Date.now() - Date.parse(r.updatedAt || r.createdAt || '') > LEASE_MS) {
      evidence = { reason: 'lease_expired', detail: 'no worker recorded and no change for more than ' + (LEASE_MS / 3600000) + ' hours' };
    }
    if (!evidence) { return; }
    evidence.detectedAt = new Date().toISOString();
    try {
      LIFE.interrupt(r, evidence);
      found++;
      monitorEvent(r.id, 'request', null, 'request.interrupted', evidence.detail);
      say('Interrupted: ' + r.id + ' (' + evidence.detail + '). Continue it with: node .agent/tools/worker.js resume ' + r.id);
    } catch (err) { console.error('Could not mark ' + r.id + ' as interrupted: ' + err.message); }
  });
  if (found) { server.syncAll(); }
  return found;
}

function requestPause(id) {
  var request = findRequest(id);
  if (request.executionStatus !== 'running') { die('Request ' + id + ' is not being built (execution: ' + request.executionStatus + ')', 3); }
  if (request.parallelWorkspace) { die('A parallel build cannot be paused. Cancel it, or let it finish.', 3); }
  update(id, { pauseRequested: true });
  say('Pause requested. The worker stops after the task it is on. Continue with: node .agent/tools/worker.js resume ' + id);
}

function cancelRequest(id, reason) {
  var request = findRequest(id);
  change(function () { return LIFE.cancel(request, reason || 'cancelled by the user', 'cli'); });
  monitorEvent(id, 'request', null, 'request.cancelled', reason || '');
  say('Cancelled ' + id + '.' + (request.branch ? ' The branch ' + request.branch + ' is kept; delete it in git if you do not need it.' : ''));
}

// Sets how many model calls a request may make. 0 means no limit.
function setBudget(id, value) {
  var calls = Number(value);
  if (!/^\d+$/.test(String(value)) || calls > 100000) { die('Usage: node .agent/tools/worker.js budget <id> <model calls, 0 for no limit>', 1); }
  var request = findRequest(id);
  update(id, { budget: { maxModelCalls: calls } });
  say('Budget of ' + id + ': ' + (calls ? calls + ' model calls' : 'no limit') + '. Used so far: ' + (request.usage || []).length + '.');
}

function showStatus(id) {
  var r = findRequest(id);
  console.log(JSON.stringify({ id: r.id, status: r.status, workflowStatus: r.workflowStatus, executionStatus: r.executionStatus,
    reviewStatus: r.reviewStatus, integrationStatus: r.integrationStatus, branch: r.branch || null,
    completedTasks: r.completedTasks || [], worker: r.worker || null, workerAlive: r.worker && r.worker.pid ? alive(r.worker.pid) : null,
    interruptionEvidence: r.interruptionEvidence || null, pauseRequested: Boolean(r.pauseRequested), result: r.result || '' }, null, 2));
}

function resumeRequest(id) {
  recover();
  var request = findRequest(id);
  if (HALTED.indexOf(request.executionStatus) === -1) { die('Request ' + id + ' is not paused or interrupted (execution: ' + request.executionStatus + ')', 3); }
  if (request.parallelWorkspace) { die('A parallel build cannot be continued from the middle. Run it again: node .agent/tools/worker.js parallel-build ' + id, 3); }
  build(request, true);
}

// The files a request has before it is built: its plan, and its task plan.
function planFiles(request) {
  return [POLICY.planFileOf(request)].concat(request.taskPlanFile ? [String(request.taskPlanFile).replace(/\\/g, '/')] : []);
}

// Why a request cannot be built now, or '' when it can. Nothing is changed by asking.
function blockedBy(request, resuming) {
  var folder = request.folder;
  if (!folder || !fs.existsSync(folder) || !fs.existsSync(path.join(folder, '.git'))) { return ''; }
  // The worker commits only at finish, so the work of an unfinished request is still loose in
  // the folder. Switching branch now would carry it into this request's branch.
  var here = currentBranch(folder);
  var loose = ['status', '--porcelain', '--untracked-files=all', '--', '.']
    .concat(planFiles(request).map(function (file) { return ':(exclude,top)' + file; }));
  if (here.indexOf('agent/') === 0 && here !== 'agent/' + request.id && git(folder, loose).out) {
    return 'its folder holds the unfinished work of ' + here + '. Finish that request, or cancel it and clean the folder';
  }
  // A build that continues may have ticked its plan file, so only a first start is checked.
  if (!resuming && request.plan && request.plan.contentHash && LIFE.planHash(request) !== request.plan.contentHash) {
    return 'its plan file changed after the approval. Restore the plan, or cancel the request and submit the new plan';
  }
  return '';
}

function runOnce() {
  recover();
  // A paused or interrupted build waits for `resume`: it is never restarted on its own.
  var ready = readRequests().filter(function (r) {
    return (r.kind === 'project' || r.kind === 'update') && r.status === 'approved' && HALTED.indexOf(r.executionStatus) === -1;
  });
  // A request that cannot start is passed over, so it does not hold up the ones behind it.
  var request = ready.filter(function (r) {
    var reason = blockedBy(r);
    if (reason) { say('Skipped ' + r.id + ': ' + reason + '.'); }
    return !reason;
  })[0];
  if (!request) { say(ready.length ? 'Nothing can be built now.' : 'Nothing approved to build.'); return; }
  build(request, false);
}

// `resuming`: continue the same attempt after the tasks that are already completed.
function build(request, resuming) {
  var folder = request.folder;
  var executionId = resuming && request.activeExecutionId ? request.activeExecutionId : LIFE.newExecutionId();
  if (!folder || !fs.existsSync(folder)) {
    failRequest(request, executionId, 'project folder is missing: ' + folder);
    die('Folder missing for ' + request.id, 1);
  }

  var blocked = blockedBy(request, resuming);
  if (blocked) { die('Cannot build ' + request.id + ': ' + blocked + '.', 3); }
  ensureRepo(folder);
  var base = currentBranch(folder);
  var branch = 'agent/' + request.id;
  var exists = git(folder, ['rev-parse', '--verify', branch]).code === 0;
  var switched = git(folder, exists ? ['checkout', '-q', branch] : ['checkout', '-q', '-b', branch]);
  if (switched.code !== 0) {
    failRequest(request, executionId, 'could not switch to ' + branch + ': ' + switched.err);
    die('Branch switch failed: ' + switched.err, 1);
  }

  var lease = { activeExecutionId: executionId, worker: { pid: process.pid, startedAt: new Date().toISOString() }, pauseRequested: false };
  request = change(function () {
    if (resuming) { return LIFE.resume(request, executionId, lease); }
    lease.branch = branch;
    lease.baseBranch = base;
    lease.completedTasks = [];
    return LIFE.start(request, executionId, lease);
  });
  var ctx = { strategy: 'serial', startedAt: new Date().toISOString(), tasks: [], quality: [] };
  monitorEvent(request.id, 'request', null, 'request.started', branch);
  say('Building ' + request.id + ' on branch ' + branch + ' (base ' + base + ')');

  // Optional approved DAG. A request without taskPlanFile keeps the original single-build behavior.
  // Only a relative path within the project is accepted. The DAG must exist before execution.
  var steps = null;
  if (request.taskPlanFile) {
    var rel = String(request.taskPlanFile).replace(/\\/g, '/');
    if (!/^[a-zA-Z0-9_./-]+\.json$/.test(rel) || rel.split('/').indexOf('..') !== -1 || path.isAbsolute(rel)) {
      failRequest(request, executionId, 'invalid taskPlanFile path', null, ctx);
      die('Invalid taskPlanFile', 2);
    }
    var taskFile = path.resolve(folder, rel);
    if (taskFile.indexOf(path.resolve(folder) + path.sep) !== 0) {
      failRequest(request, executionId, 'taskPlanFile outside project', null, ctx);
      die('Invalid taskPlanFile', 2);
    }
    try {
      if (fs.realpathSync(taskFile).indexOf(fs.realpathSync(folder) + path.sep) !== 0) { throw Error('task plan resolves outside project'); }
      if (request.taskPlanHash && crypto.createHash('sha256').update(fs.readFileSync(taskFile)).digest('hex') !== request.taskPlanHash) { throw Error('task plan changed after draft; regenerate and reapprove'); }
      steps = TASKS.load(taskFile);
    }
    catch (err) {
      failRequest(request, executionId, 'invalid task plan: ' + err.message, null, ctx);
      die('Invalid task plan: ' + err.message, 2);
    }
  }
  var allSteps = steps || [{ id: 'build', text: request.text, affectedFiles: Array.isArray(request.affectedFiles) ? request.affectedFiles : [] }];
  var model = null;
  var choice = null;
  var log = '';
  var run = null;
  var completed = resuming ? (request.completedTasks || []).slice() : [];
  for (var si = 0; si < allSteps.length; si++) {
    var step = allSteps[si];
    choice = ROUTE.route({ kind: 'build', text: step.text, affectedFiles: step.affectedFiles });
    model = choice.model;
    if (completed.indexOf(step.id) !== -1) { continue; }
    // Between tasks: stop when the user asked for a pause, or cancelled the request.
    var now = findRequest(request.id);
    if (now.status === 'cancelled') { say('Stopped: ' + request.id + ' was cancelled.'); return; }
    if (now.pauseRequested) {
      change(function () { return LIFE.pause(now); });
      monitorEvent(request.id, 'request', null, 'request.paused', 'Paused before ' + step.id);
      say('Paused ' + request.id + ' before ' + step.id + '. Continue with: node .agent/tools/worker.js resume ' + request.id);
      return;
    }
    var budget = BUDGET.check(now, BUDGET.defaults(STATE));
    if (budget.state === 'exceeded') {
      change(function () { return LIFE.pause(now); });
      update(request.id, { budgetStop: budget.reason });
      monitorEvent(request.id, 'request', null, 'budget.exceeded', budget.reason);
      say('Paused ' + request.id + ' before ' + step.id + ': budget reached (' + budget.reason + '). Raise it with: node .agent/tools/worker.js budget ' +
        request.id + ' <calls>, then resume.');
      return;
    }
    if (budget.state === 'warning') { monitorEvent(request.id, 'request', null, 'budget.warning', budget.reason); }
    if (now.budgetStop) { update(request.id, { budgetStop: '' }); }
    var prompt = steps ? [
      'This is an approved subtask of request ' + request.id + '. Not a new request.',
      POLICY.planReference(request),
      'Subtask ' + (si + 1) + '/' + allSteps.length + ': ' + step.id,
      'Completed prerequisite tasks: ' + (step.dependsOn || []).join(', '),
      'Implement ONLY this subtask. Preserve previous completed changes. Do not commit, merge, or push.',
      'Task: ' + step.text
    ].join('\n') : buildTask(request, folder);
    prompt += POLICY.memoryBlock(request, folder, step);
    log = path.join(STATE, 'runs', request.id + (steps ? '-' + step.id : '') + '.log');
    monitorEvent(request.id, step.id, model, 'task.started', step.text);
    monitorEvent(request.id, step.id, model, 'execution.started', 'Sequential worker execution');
    run = runClaude(prompt, folder, log, model, BUILD_RULES_FILE);
    recordUsage(request.id, steps ? 'task:' + step.id : 'build', model, run.usage);
    var entry = { taskId: step.id, status: 'running', attempts: 1, model: model, usageRefs: [steps ? 'task:' + step.id : 'build'] };
    ctx.tasks.push(entry);
    var retry = run.code !== 0 ? POLICY.retryModel(model, entry.attempts) : null;
    if (retry) {
      say('Attempt with ' + model + ' failed. Retrying with ' + retry + '.');
      model = retry;
      entry.attempts++;
      entry.usageRefs.push(steps ? 'task-retry:' + step.id : 'build-retry');
      monitorEvent(request.id, step.id, model, 'task.retry', 'Build attempt failed; escalating');
      log = path.join(STATE, 'runs', request.id + (steps ? '-' + step.id : '') + '-retry.log');
      run = runClaude(prompt, folder, log, model, BUILD_RULES_FILE);
      recordUsage(request.id, steps ? 'task-retry:' + step.id : 'build-retry', model, run.usage);
    }
    if (run.code === 0 && steps && request.taskCheck) {
      var checkOptions = { check: request.taskCheck, cwd: folder, name: 'taskCheck:' + step.id,
        logPath: path.join(STATE, 'runs', request.id + '-' + step.id + '-check.log') };
      var check = QUALITY.run(checkOptions);
      if (QUALITY.blocks(check)) {
        monitorEvent(request.id, step.id, model, 'quality.failed', 'Quality check: ' + check.status);
        say('Quality gate failed for ' + step.id + '.');
        learn('check', DISTILL.checkFailed.bind(null, request, step, check.output));
        var repairModel = POLICY.repairModel(model, check);
        if (repairModel) {
          model = repairModel;
          var repairLog = path.join(STATE, 'runs', request.id + '-' + step.id + '-repair.log');
          run = runClaude(POLICY.repairPrompt(prompt, check.output), folder, repairLog, model, BUILD_RULES_FILE);
          recordUsage(request.id, 'task-repair:' + step.id, model, run.usage);
          entry.attempts++;
          entry.usageRefs.push('task-repair:' + step.id);
          if (run.code === 0) { check = QUALITY.run(checkOptions); }
        }
        if (run.code === 0 && QUALITY.blocks(check)) { run.code = check.exitCode || 1; }
      }
      ctx.quality.push(QUALITY.row(check));
    }
    entry.model = model;
    entry.status = run.code === 0 ? 'completed' : 'failed';
    if (run.code !== 0) {
      monitorEvent(request.id, step.id, model, 'task.failed', 'Exit code ' + run.code);
      monitorEvent(request.id, step.id, model, 'execution.failed', 'Exit code ' + run.code);
      failRequest(request, executionId, 'task ' + step.id + ' exited with code ' + run.code + '. Log: ' + log, { model: model, completedTasks: completed }, ctx);
      die('Build failed at ' + step.id + '. Log: ' + log, 1);
    }
    monitorEvent(request.id, step.id, model, 'task.completed', 'Task completed');
    monitorEvent(request.id, step.id, model, 'execution.completed', 'Sequential worker execution finished');
    completed.push(step.id);
    update(request.id, { model: model, completedTasks: completed.slice(), routing: choice.reason });
  }
  // With a task plan and a chosen check, the last task's check already ran on the whole folder.
  var blocked = finalChecks(request, folder, null, changedFilesOf(folder, request.baseBranch || base, workTree(folder)), ctx,
    Boolean(steps && request.taskCheck));
  if (blocked) {
    failRequest(request, executionId, blocked.name + ' ' + blocked.status + ' on the finished build. Log: ' + blocked.logPath,
      { model: model, completedTasks: completed }, ctx);
    die('Build failed its ' + blocked.name + '. Log: ' + blocked.logPath, 1);
  }
  monitorEvent(request.id, 'request', model, 'request.built', 'Build finished');
  change(function () {
    var artifact = treeArtifact(request, folder, executionId);
    return LIFE.built(request, artifact, { model: model, routing: choice.reason, qualityProfile: PROFILES.detect(folder), result: 'build finished with ' + model + '. Log: ' + log,
      executionResult: buildResult(request, executionId, 'built', artifact, null, ctx) });
  });
  say('Built ' + request.id + '. Next: node .agent/tools/worker.js review ' + request.id);
}

// Opt-in command: never invoked by run-once or the UI. Requires an approved request.
async function parallelBuild(id) {
  
  if (Number(process.versions.node.split('.')[0]) < 18) {
    throw Error('Parallel build needs Node 18 or newer (this is ' + process.version + '). Run it with node-agent009.cmd.');
  }
  var request = findRequest(id);
  if ((request.kind !== 'project' && request.kind !== 'update') || request.status !== 'approved') {
    throw Error('Parallel build requires an approved project/update request');
  }
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,48}$/.test(id)) throw Error('Unsafe request ID');
  if (!request.taskPlanFile || !request.taskPlanHash) throw Error('Approved hashed DAG required');
  if (!request.folder || !fs.existsSync(request.folder)) throw Error('Project missing');
  var folder = fs.realpathSync(request.folder);
  var rel = String(request.taskPlanFile).replace(/\\/g, '/');
  if (!/^[a-zA-Z0-9_./-]+\.json$/.test(rel) || rel.split('/').indexOf('..') !== -1) throw Error('Unsafe task plan path');
  var planPath = fs.realpathSync(path.resolve(folder, rel));
  if (!planPath.startsWith(folder + path.sep)) throw Error('Plan outside repository');
  var data = fs.readFileSync(planPath);
  if (crypto.createHash('sha256').update(data).digest('hex') !== request.taskPlanHash) throw Error('Plan hash mismatch');
  var plan = JSON.parse(data.toString('utf8'));
  var tasks = TASKS.validate(plan);
  if (tasks.some(function(t){return !t.affectedFiles.length || t.affectedFiles.some(function(f){return !SCHEDULER.normalizeFile(f);});})) throw Error('All tasks need safe affectedFiles');
  var branch = 'agent/' + id;
  if (git(folder, ['rev-parse','--verify',branch]).code === 0) throw Error('Request branch already exists');
  if (git(folder, ['status','--porcelain=v1','--untracked-files=all']).out) throw Error('Repository must be clean');
  var baseBranch = currentBranch(folder);
  if (!baseBranch || baseBranch === 'HEAD') throw Error('Detached HEAD not supported');
  var baseCommit = git(folder, ['rev-parse','HEAD']).out;
  var workspace = path.join(STATE, 'parallel-workspaces', id);
  var INTEGRATION = require('./staged-parallel-integration.js');
  var ASYNC = require('./async-claude-runner.js');
  var budget = BUDGET.check(request, BUDGET.defaults(STATE));
  if (budget.state === 'exceeded') throw Error('Budget reached (' + budget.reason + '). Raise it with: node .agent/tools/worker.js budget ' + id + ' <calls>');
  // A build whose worker died left its worktrees behind. A parallel build starts again from the beginning.
  var rerun = request.executionStatus === 'interrupted' && Boolean(request.parallelWorkspace);
  if (rerun) {
    if (request.plan && request.plan.contentHash && LIFE.planHash(request) !== request.plan.contentHash) {
      throw Error('The plan file changed after the approval. Restore it, or cancel the request and submit the new plan');
    }
    var old = cleanParallelWorkspace(folder, workspace, id, tasks);
    if (!old.cleaned) throw Error('The workspace of the interrupted build could not be removed: ' + old.cleanupWarning);
  }
  var executionId = LIFE.newExecutionId();
  var lease = {branch:branch, baseBranch:baseBranch, parallelWorkspace:workspace,
    activeExecutionId:executionId, worker:{pid:process.pid, startedAt:new Date().toISOString()}};
  request = change(function () { return rerun ? LIFE.resume(request, executionId, lease) : LIFE.start(request, executionId, lease); });
  var ctx = { strategy: 'parallel', startedAt: new Date().toISOString(), tasks: [], quality: [] };
  var result = null;
  var failure = null;
  var commit = '';
  var profile = '';
  var cancelled = false;
  try {
    result = await INTEGRATION.run(plan, {
      repository:folder, workspace:workspace, runId:id, maxParallel:POLICY.LIMITS.maxParallel,
      execute:async function(task, dir) {
        var model = ROUTE.route({kind:'build', text:task.text, affectedFiles:task.affectedFiles}).model;
        // The same plan line and approved rules as a serial subtask.
        var prompt = [
          'Approved subtask of request '+id+'.',
          POLICY.planReference(request),
          'Implement ONLY this task, changing ONLY the declared affected files.',
          'Do not commit, merge, push, or modify files outside this worktree.',
          'Affected files: '+task.affectedFiles.join(', '),
          'Task: '+task.text
        ].join('\n') + POLICY.memoryBlock(request, folder, task);
        var entry = { taskId: task.id, status: 'running', attempts: 0, model: model, usageRefs: [] };
        ctx.tasks.push(entry);
        var run = null;
        // One retry with the next stronger model, as in the serial build.
        while (model) {
          entry.attempts++;
          entry.model = model;
          var suffix = entry.attempts > 1 ? '-retry' : '';
          monitorEvent(id,task.id,model,suffix ? 'task.retry' : 'task.started','Parallel isolated worktree');
          try {
            run = await ASYNC.run(asyncClaudeOptions({cwd:dir, rulesFile:BUILD_RULES_FILE, model:model, prompt:prompt,
              logFile:path.join(STATE,'runs',id+'-'+task.id+'-parallel'+suffix+'.log'), timeoutMs:POLICY.LIMITS.runTimeoutMs}));
          } catch (err) { run = {code:1, stdout:'', stderr:err.message}; }
          var parsed = parseResult(run.stdout || '');
          recordUsage(id,'parallel'+suffix+':'+task.id,model,parsed.usage);
          entry.usageRefs.push('parallel'+suffix+':'+task.id);
          if (parsed.isError) run.code = 1;
          model = run.code === 0 ? null : POLICY.retryModel(model, entry.attempts);
        }
        // The same check as the serial build, run in this task's worktree before it is committed.
        // shortcut: the check runs synchronously, so the other task's output waits for it; make it
        // async when checks take minutes.
        if (run.code === 0 && request.taskCheck) {
          var checkOptions = { check: request.taskCheck, cwd: dir, depsFrom: folder, name: 'taskCheck:' + task.id,
            logPath: path.join(STATE, 'runs', id + '-' + task.id + '-check.log') };
          var check = QUALITY.run(checkOptions);
          if (QUALITY.blocks(check)) {
            monitorEvent(id, task.id, entry.model, 'quality.failed', 'Quality check: ' + check.status);
            learn('check', DISTILL.checkFailed.bind(null, request, task, check.output));
            var repairModel = POLICY.repairModel(entry.model, check);
            if (repairModel) {
              entry.attempts++;
              entry.model = repairModel;
              entry.usageRefs.push('parallel-repair:' + task.id);
              try {
                run = await ASYNC.run(asyncClaudeOptions({cwd:dir, rulesFile:BUILD_RULES_FILE, model:repairModel,
                  prompt:POLICY.repairPrompt(prompt, check.output),
                  logFile:path.join(STATE,'runs',id+'-'+task.id+'-parallel-repair.log'), timeoutMs:POLICY.LIMITS.runTimeoutMs}));
              } catch (err) { run = {code:1, stdout:'', stderr:err.message}; }
              var repaired = parseResult(run.stdout || '');
              recordUsage(id, 'parallel-repair:' + task.id, repairModel, repaired.usage);
              if (repaired.isError) run.code = 1;
              if (run.code === 0) { check = QUALITY.run(checkOptions); }
            }
            if (run.code === 0 && QUALITY.blocks(check)) { run.code = check.exitCode || 1; }
          }
          ctx.quality.push(QUALITY.row(check));
        }
        entry.status = run.code === 0 ? 'completed' : 'failed';
        monitorEvent(id,task.id,entry.model,run.code === 0 ? 'task.completed':'task.failed','Exit '+run.code);
        return run;
      }
    });
    commit = git(folder,['rev-parse','--verify',result.stagingBranch]).out;
    // Each task passed alone; the merged result is checked before the request branch exists.
    var staging = path.join(workspace, 'staging');
    profile = PROFILES.detect(staging);
    var blocked = finalChecks(request, staging, folder, changedFilesOf(staging, baseCommit, commit), ctx, false);
    if (blocked) throw Error(blocked.name + ' ' + blocked.status + ' on the merged result. Log: ' + blocked.logPath);
    cancelled = findRequest(id).status === 'cancelled';
    if (!cancelled && (!commit || git(folder,['branch',branch,commit]).code !== 0)) throw Error('Could not publish request branch');
  } catch(err) { failure = err; }

  // Success or failure, the worktrees and the staging branch are removed. agent/<id> stays.
  ctx.workspace = cleanParallelWorkspace(folder, workspace, id, tasks);
  // Cancelled while it ran: the state is already final, and no branch was made.
  if (cancelled || findRequest(id).status === 'cancelled') { say('Stopped: ' + id + ' was cancelled. No branch was made.'); return; }
  if (failure) {
    failRequest(request, executionId, 'Parallel build failed: '+failure.message, null, ctx);
    throw failure;
  }
  change(function () {
    var artifact = commitArtifact({branch:branch, baseBranch:baseBranch, parallelBaseCommit:baseCommit, parallelCommit:commit}, executionId);
    return LIFE.built(request, artifact,
      {parallelStaged:true, qualityProfile:profile, parallelCommit:commit, parallelBaseCommit:baseCommit, completedTasks:result.completed,
        result:'Parallel build staged on '+branch+'. Review required; not merged.',
        executionResult: buildResult(request, executionId, 'built', artifact, null, ctx)});
  });
  say('Staged '+id+' on '+branch+'. Next: review '+id);
}

function review(id) {
  var request = findRequest(id);
  if (request.status !== 'built' && request.status !== 'reviewed') {
    die('Request ' + id + ' is not built yet (status: ' + request.status + ')', 3);
  }
  var folder = request.folder;
  if (request.parallelStaged) {
    if (git(folder,['rev-parse',request.branch]).out !== request.parallelCommit) die('Parallel branch changed since build',3);
  }
  // A serial build's work is in the folder. On another branch the folder shows other work.
  if (!request.parallelStaged && request.branch && currentBranch(folder) !== request.branch) {
    die('Review refused: the project folder is on ' + currentBranch(folder) + ', not on ' + request.branch, 3);
  }
  // What is reviewed, so finish() can refuse to commit anything else.
  var reviewedTree = request.parallelStaged ? '' : workTree(folder);
  if (!request.parallelStaged && !reviewedTree) { die('Review refused: git could not read the files of the project', 3); }
  var diff = request.parallelStaged
    ? (function () {
    if (!/^[0-9a-f]{40,64}$/.test(String(request.parallelBaseCommit || '')) ||
        !/^[0-9a-f]{40,64}$/.test(String(request.parallelCommit || ''))) {
      die('Review refused: missing or invalid commit identity', 3);
    }
    var result = git(folder, ['diff', request.parallelBaseCommit, request.parallelCommit]);
    if (result.code !== 0) {
      die('Review refused: git diff failed: ' + result.err, 3);
    }
    if (!result.out) {
      die('Review refused: empty parallel diff', 3);
    }
    return result.out;
  })()
    : (function () {
    var result = git(folder, ['diff', request.baseBranch || 'HEAD', reviewedTree]);
    // An empty diff would get an OK for nothing, and finish would then commit the whole folder.
    if (result.code !== 0) { die('Review refused: git diff failed: ' + result.err, 3); }
    var plans = planFiles(request);
    if (!changedFilesOf(folder, request.baseBranch || 'HEAD', reviewedTree).some(function (file) { return plans.indexOf(file) === -1; })) {
      die('Review refused: the build changed nothing against ' + (request.baseBranch || 'HEAD'), 3);
    }
    return result.out;
  })();
  if (diff.length > REVIEW_LIMIT) { die('Review refused: diff exceeds REVIEW_LIMIT; split the changes into smaller tasks.', 3); }

  // The review rules live in REVIEW_RULES_FILE; the message is the plan to check against, the form
  // of the result with the approved acceptance criteria, and the diff.
  var prompt = 'Plan file: ' + POLICY.planFileOf(request) + '\n' + REVIEW.instructions(request.acceptanceCriteria) + '\n\n## Diff\n' + diff;

  var reviewModel = ROUTE.route({ kind: 'review' }).model;
  monitorEvent(id, 'review', reviewModel, 'review.started', 'Review started');
  var filesBefore = workTree(folder);
  var run = runClaude(prompt, folder, path.join(STATE, 'runs', id + '-review.log'), reviewModel, REVIEW_RULES_FILE);
  recordUsage(id, 'review', reviewModel, run.usage);
  if (run.code !== 0) { die('Review did not run (exit ' + run.code + ')', 1); }
  // A reviewer reads. One that changed files has reviewed something that no longer exists.
  if (workTree(folder) !== filesBefore) {
    var note = 'files in ' + folder + ' changed while the review ran. Check them with git status';
    // A parallel build is reviewed as commits, which the folder cannot change.
    if (!request.parallelStaged) { die('Review refused: ' + note + ', undo what the reviewer did, and review again.', 3); }
    say('Note: ' + note + '. They are not part of the reviewed commits.');
  }
  ensureDir(path.dirname(reviewFile(id)));
  fs.writeFileSync(reviewFile(id), run.stdout, 'utf8');
  var executionId = LIFE.executionOf(request);
  var artifact = request.parallelStaged ? commitArtifact(request, executionId) : treeArtifact(request, folder, executionId);
  // The artifact is the tree the reviewer was shown, not one changed while the review ran.
  if (!request.parallelStaged) { artifact.identity.sha = artifact.treeSha = reviewedTree; }
  var parsed = REVIEW.parse(run.stdout, artifact.identity);
  var verdict = parsed.verdict;
  monitorEvent(id, 'review', reviewModel, 'review.completed', verdict);
  // The saved result names what was reviewed, next to the text of the review.
  fs.writeFileSync(reviewFile(id).replace(/\.md$/, '.json'), JSON.stringify(REVIEW.record(request, executionId, artifact.identity, parsed), null, 2), 'utf8');
  change(function () { return LIFE.reviewed(request, artifact, parsed, { reviewedTree: reviewedTree, result: 'review verdict: ' + verdict + (parsed.error ? ' (' + parsed.error + ')' : '') }); });
  if (verdict === 'BLOCKER') { distill(id, run.stdout, diff); }
  say('Review of ' + id + ': ' + verdict);
}

function finish(id) {
  var request = findRequest(id);
  if (request.status !== 'reviewed') { die('Request ' + id + ' has not been reviewed (status: ' + request.status + ')', 3); }
  if (request.verdict !== 'OK') { die('The review did not pass (verdict: ' + request.verdict + '). Fix the findings first.', 3); }

  var folder = request.folder;
  var branch = request.branch || '';
  if (request.parallelStaged) {
    if (git(folder,['rev-parse',branch]).out !== request.parallelCommit) die('Parallel branch changed after review',3);
    change(function () { return LIFE.finish(request, null, {result:'Reviewed commits on '+branch+'. Not merged to base branch.'}); });
    learn('finish', DISTILL.afterFinish.bind(null, request));
    say('Finished '+id+' on '+branch+'. Branch not merged.');
    return;
  }
  if (branch.indexOf('agent/') !== 0 || currentBranch(folder) !== branch) {
    die('Refusing to commit: the folder is not on ' + branch + '.', 3);
  }

  git(folder, ['add', '-A']);
  if (!request.reviewedTree || git(folder, ['write-tree']).out !== request.reviewedTree) {
    die('Files changed after the review. Run: node .agent/tools/worker.js review ' + id, 3);
  }
  var staged = git(folder, ['diff', '--cached', '--quiet']).code !== 0;
  if (staged) {
    var commit = git(folder, IDENTITY.concat(['commit', '-q', '-m', 'agent ' + id + ': ' + (request.name || request.kind)]));
    if (commit.code !== 0) { die('Commit failed: ' + commit.err, 1); }
    // A commit hook of the project (a formatter, for one) may change what goes in.
    if (git(folder, ['rev-parse', 'HEAD^{tree}']).out !== request.reviewedTree) {
      die('The commit on ' + branch + ' differs from what was reviewed: a commit hook of the project changed files. Run: node .agent/tools/worker.js review ' + id, 3);
    }
  }
  // Nothing staged and HEAD past the base: an earlier finish made the commit, and was stopped after it.
  var head = git(folder, ['rev-parse', 'HEAD']).out;
  var commitSha = staged || (request.baseBranch && head !== git(folder, ['rev-parse', request.baseBranch]).out) ? head : null;
  // Return the project folder to its base branch, so it shows the released state by default.
  if (request.baseBranch) { git(folder, ['checkout', '-q', request.baseBranch]); }
  monitorEvent(id, 'request', null, 'request.done', 'Committed');
  change(function () { return LIFE.finish(request, commitSha, { result: 'committed on ' + branch + '. Review the branch, then merge it in git yourself.' }); });
  learn('finish', DISTILL.afterFinish.bind(null, request));
  say('Finished ' + id + ' on ' + branch + '. The branch is not merged.');
}

// ---------- entry ----------

module.exports = { buildTask: buildTask, parseResult: parseResult, distill: distill, STATE: STATE,BUILD_RULES_FILE: BUILD_RULES_FILE, REVIEW_RULES_FILE: REVIEW_RULES_FILE };

if (require.main === module) {
  var args = process.argv.slice(2);
  var command = args[0];
  if (command === 'preview-schedule' && args[1]) { previewSchedule(args[1]); }
  else if (command === 'plan-tasks' && args[1]) { planTasks(args[1]); }
  else if (command === 'parallel-status') {
    var integration = require('./staged-parallel-integration.js');
    var asyncRunner = require('./async-claude-runner.js');
    var guard = require('./worktree-file-guard.js');

    console.log(JSON.stringify({
      version: fs.readFileSync(path.join(AGENT, '.agent', 'VERSION'), 'utf8').trim(),
      parallelExecutionEnabled: Number(process.versions.node.split('.')[0]) >= 18,
      parallelCommandAvailable: true,
      nodeVersion: process.version,
      sharesPlanAndMemoryRules: true,
      retriesWithStrongerModel: POLICY.LIMITS.escalationRetries,
      cleansWorkspace: true,
      runsTaskCheckPerTask: true,
      stagedIntegrationAvailable: typeof integration.run === 'function',
      asyncClaudeAvailable: typeof asyncRunner.run === 'function',
      worktreeGuardAvailable: typeof guard.check === 'function',
      workerIntegrationComplete: true
    }, null, 2));
  }
  else if (command === 'parallel-build' && args[1]) {
    parallelBuild(args[1]).catch(function(err){console.error(err.stack || err.message);process.exitCode=1;});
  }
  else if (command === 'run-once') { runOnce(); }
  else if (command === 'review' && args[1]) { review(args[1]); }
  else if (command === 'recover') { if (!recover()) { say('No interrupted builds.'); } }
  else if (command === 'resume' && args[1]) { resumeRequest(args[1]); }
  else if (command === 'pause' && args[1]) { requestPause(args[1]); }
  else if (command === 'cancel' && args[1]) { cancelRequest(args[1], args[2]); }
  else if (command === 'status' && args[1]) { showStatus(args[1]); }
  else if (command === 'budget' && args[1]) { setBudget(args[1], args[2]); }
  else if (command === 'finish' && args[1]) { finish(args[1]); }
  else {
    console.error('Usage: node .agent/tools/worker.js preview-schedule <id> | plan-tasks <id> | run-once | parallel-status | parallel-build <id> | review <id> | finish <id> | recover | resume <id> | pause <id> | budget <id> <calls> | cancel <id> [reason] | status <id>');
    process.exit(1);
  }
}

