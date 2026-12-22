#!/usr/bin/env node
// Control panel for agent 009. Edit skills, modes, hooks and agent settings from a browser.
// Binds to 127.0.0.1 only and writes the same files you would edit by hand.
//
//   node .agent/ui/server.js           start the panel, then open http://127.0.0.1:4317
//   node .agent/ui/server.js --sync    regenerate managed settings and CLAUDE.md blocks, then exit
'use strict';

// The requests are stored in SQLite, which the system node may not have.
if (require.main === module) { require('../core/storage/runtime.js').ensure(); }

var fs = require('fs');
var path = require('path');
var http = require('http');
var childProcess = require('child_process');
var crypto = require('crypto');
var telemetry = require('./telemetry');
var MEMORY = require('../tools/memory.js');
var LIFE = require('../tools/lifecycle.js');

var ROOT = process.env.AGENT_ROOT ? path.resolve(process.env.AGENT_ROOT) : path.resolve(__dirname, '..', '..');
var PORT = Number(process.env.AGENT_UI_PORT) || 4317;
var HOST = '127.0.0.1';
var MAX_BODY = 256 * 1024;
var NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
var HOOK_EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Stop', 'SessionStart', 'UserPromptSubmit', 'Notification'];
var MODEL_CHOICES = ['', 'opus', 'sonnet', 'haiku', 'fable'];
var REQUEST_KINDS = ['project', 'update', 'hook', 'mode', 'skill', 'other'];
var CUSTOM_HOOK_COMMAND = /^node \.agent\/hooks\/custom\/([a-z0-9][a-z0-9-]{0,62})\.js$/;

var FILES = {
  agent: path.join(ROOT, '.agent', 'state', 'agent.json'),
  hooks: path.join(ROOT, '.agent', 'state', 'hooks.json'),
  requests: path.join(ROOT, '.agent', 'state', 'requests.json'),
  customHooksDir: path.join(ROOT, '.agent', 'hooks', 'custom'),
  settings: path.join(ROOT, '.claude', 'settings.json'),
  claudeMd: path.join(ROOT, 'CLAUDE.md'),
  skillsDir: path.join(ROOT, '.agent', 'skills'),
  modesDir: path.join(ROOT, '.agent', 'modes'),
  graph: path.join(ROOT, 'graphify-out', 'graph.json'),
  graphChecked: path.join(ROOT, '.agent', 'state', 'graph-checked'),
  checker: path.join(ROOT, '.agent', 'hooks', 'pre-commit-check.js')
};

var DEFAULT_AGENT = { name: '009', mode: 'plan-mode', model: '' };

var DEFAULT_HOOKS = [
  { id: 'graph-refresh', builtin: true, enabled: true, event: 'PostToolUse', matcher: 'Edit|Write|MultiEdit',
    condition: '', command: 'node .agent/hooks/post-file-edit.js', timeout: 300, statusMessage: 'Refreshing Graphify graph...' },
  { id: 'commit-check', builtin: true, enabled: true, event: 'PreToolUse', matcher: 'Bash|PowerShell',
    condition: '',command: 'node .agent/hooks/pre-commit-check.js', timeout: 120,
    statusMessage: 'Checking compatibility constraints...' },
  { id: 'inbox-prompt', builtin: true, enabled: true, event: 'UserPromptSubmit', matcher: '',
    condition: '', command: 'node .agent/hooks/requests-inbox.js UserPromptSubmit', timeout: 10, statusMessage: '' },
  { id: 'inbox-start', builtin: true, enabled: true, event: 'SessionStart', matcher: '',
    condition: '', command: 'node .agent/hooks/requests-inbox.js SessionStart', timeout: 10, statusMessage: '' },
  { id: 'companion-prompt', builtin: true, enabled: true, event: 'UserPromptSubmit', matcher: '',
    condition: '', command: 'node .agent/hooks/companion-events.js UserPromptSubmit', timeout: 5, statusMessage: '' },
  { id: 'companion-tool', builtin: true, enabled: true, event: 'PreToolUse', matcher: '',
    condition: '', command: 'node .agent/hooks/companion-events.js PreToolUse', timeout: 5, statusMessage: '' },
  { id: 'companion-notify', builtin: true, enabled: true, event: 'Notification', matcher: '',
    condition: '', command: 'node .agent/hooks/companion-events.js Notification', timeout: 5, statusMessage: '' },
  { id: 'companion-stop', builtin: true, enabled: true, event: 'Stop', matcher: '',
    condition: '', command: 'node .agent/hooks/companion-events.js Stop', timeout: 5, statusMessage: '' }
];

// ---------- small helpers ----------

function httpError(status, message) {
  var err = new Error(message);
  err.status = status;
  return err;
}

function ensureDir(dir) {
  if (fs.existsSync(dir)) { return; }
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
}

function readText(file) {
  return fs.readFileSync(file, 'utf8');
}

function readJson(file, fallback) {
  try { return JSON.parse(readText(file)); } catch (err) { return fallback; }
}

// Write to a temp file, then rename, so a crash never leaves a half-written file.
function writeText(file, text) {
  ensureDir(path.dirname(file));
  var tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

function writeJson(file, value) {
  writeText(file, JSON.stringify(value, null, 2) + '\n');
}

function isInsideRoot(file) {
  var rel = path.relative(ROOT, file);
  return rel !== '' && rel.indexOf('..') !== 0 && !path.isAbsolute(rel);
}

function checkName(name) {
  if (!NAME_RE.test(name || '')) {
    throw httpError(400, 'الاسم يجب أن يكون بأحرف إنجليزية صغيرة وأرقام وشرطات فقط');
  }
  return name;
}

function truncate(text, max) {
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

// ---------- markdown parsing (skills and modes) ----------

function firstHeading(text) {
  var m = text.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : '';
}

// Non-empty lines under a "## <heading>" section, up to the next heading.
function sectionLines(text, heading) {
  var lines = text.split(/\r?\n/);
  var out = [];
  var on = false;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (/^#{1,6}\s/.test(line)) {
      if (on) { break; }
      on = line.replace(/^#+\s*/, '').toLowerCase() === heading.toLowerCase();
      continue;
    }
    if (on && line) { out.push(line); }
  }
  return out;
}

// Short description for a skill: first line of "When to use", else the first paragraph.
function skillDescription(text) {
  var lines = sectionLines(text, 'When to use');
  return lines.length ? lines[0] : firstParagraph(text);
}

// First paragraph after the top-level heading (used for modes).
function firstParagraph(text) {
  var lines = text.split(/\r?\n/);
  var out = [];
  var seenHeading = false;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!seenHeading) {
      if (/^#\s/.test(line)) { seenHeading = true; }
      continue;
    }
    if (!line) { if (out.length) { break; } continue; }
    if (/^#/.test(line)) { break; }
    out.push(line);
  }
  return out.join(' ');
}

function listMarkdown(dir, describe) {
  if (!fs.existsSync(dir)) { return []; }
  return fs.readdirSync(dir)
    .filter(function (file) { return /\.md$/.test(file); })
    .sort()
    .map(function (file) {
      var name = file.replace(/\.md$/, '');
      var text = readText(path.join(dir, file));
      return describe(name, text);
    });
}

function listSkills() {
  return listMarkdown(FILES.skillsDir, function (name, text) {
    return {
      name: name,
      title: firstHeading(text).replace(/^Skill:\s*/i, ''),
      description: truncate(skillDescription(text), 220),
      path: '.agent/skills/' + name + '.md'
    };
  });
}

function listModes() {
  return listMarkdown(FILES.modesDir, function (name, text) {
    return {
      name: name,
      title: firstHeading(text).replace(/^Mode:\s*/i, ''),
      description: truncate(firstParagraph(text), 220),
      path: '.agent/modes/' + name + '.md'
    };
  });
}

function skillPath(name) { return path.join(FILES.skillsDir, checkName(name) + '.md'); }
function modePath(name) { return path.join(FILES.modesDir, checkName(name) + '.md'); }

function modeExists(name) {
  return NAME_RE.test(name) && fs.existsSync(modePath(name));
}

// ---------- state files ----------

function readAgent() {
  var stored = readJson(FILES.agent, {});
  var agent = {};
  Object.keys(DEFAULT_AGENT).forEach(function (key) {
    agent[key] = stored[key] !== undefined ? stored[key] : DEFAULT_AGENT[key];
  });
  return agent;
}

function readHooks() {
  // A missing file means the defaults. A broken one must fail: falling back to the defaults would
  // remove the user's own hooks from settings.json at the next sync.
  if (!fs.existsSync(FILES.hooks)) { return DEFAULT_HOOKS; }
  var stored = readJson(FILES.hooks, null);
  if (!Array.isArray(stored)) { throw httpError(500, 'hooks.json is not a valid JSON list. Fix it before continuing: ' + FILES.hooks); }
  return stored;
}

function ensureState() {
  if (!fs.existsSync(FILES.agent)) { writeJson(FILES.agent, DEFAULT_AGENT); }
  if (!fs.existsSync(FILES.hooks)) { writeJson(FILES.hooks, DEFAULT_HOOKS); }
}

// Requests are ideas the user writes in the panel. The agent builds them, then marks them done.
function readRequests() {
  // A missing file is an empty list. A broken one must fail, or the next write would erase it.
  if (!fs.existsSync(FILES.requests)) { return []; }
  var stored = readJson(FILES.requests, null);
  if (!Array.isArray(stored)) { throw httpError(500, 'requests.json is not a valid JSON list. Fix it before continuing: ' + FILES.requests); }
  return stored;
}

// Projects that were built and closed. Their folders are the only targets for update requests.
function finishedProjects() {
  return readRequests().filter(function (r) { return r.kind === 'project' && r.status === 'done' && r.folder; });
}

function createRequest(body) {
  var kind = String(body.kind || '');
  if (REQUEST_KINDS.indexOf(kind) === -1) { throw httpError(400, 'نوع الطلب غير معروف'); }
  var folder = '';
  if (kind === 'update') {
    folder = String(body.folder || '');
    var target = finishedProjects().filter(function (p) { return p.folder === folder; })[0];
    if (!target) { throw httpError(400, 'التحديث يخص مشروعاً منجزاً فقط، اختره من القائمة'); }
  }
  var text = String(body.text || '').trim();
  if (!text) { throw httpError(400, 'اكتب وصف الطلب'); }
  if (text.length > 4000) { throw httpError(400, 'الوصف طويل جداً (الحد 4000 حرف)'); }
  // A skill request carries the name the user chose. The agent may refine it when it writes the skill.
  var name = String(body.name || '').trim();
  if (name && !NAME_RE.test(name)) { throw httpError(400, 'اسم المهارة يجب أن يكون بأحرف إنجليزية صغيرة وأرقام وشرطات فقط'); }
  readRequests();   // a broken file stops here, before anything is written
  lifecycle(function () {
    LIFE.create({
      id: 'req-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000).toString(36),
      kind: kind,
      name: name,
      folder: folder,
      text: text,
      createdAt: new Date().toISOString(),
      result: ''
    }, 'server');
  });
}

// Every status change goes through the state machine (.agent/tools/lifecycle.js). A change it
// refuses becomes an HTTP error with the machine's reason.
function lifecycle(fn) {
  try { return fn(); } catch (err) { throw httpError(err.status || 500, err.message); }
}

// Only the control panel decides a plan. The agent cannot approve its own plan.
// planHash is the plan the user was shown. A plan that changed since then is not approved.
function decideRequest(id, decision, planHash) {
  if (decision !== 'approve' && decision !== 'reject') { throw httpError(400, 'القرار يجب أن يكون approve أو reject'); }
  var list = readRequests();
  var match = list.filter(function (r) { return r.id === id; })[0];
  if (!match) { throw httpError(404, 'الطلب غير موجود'); }
  if (match.status !== 'awaiting_approval') {
    throw httpError(409, 'the request is not awaiting approval (status: ' + match.status + ')');
  }
  if (decision === 'approve' && planHash !== undefined && planHash !== LIFE.planHash(match)) {
    throw httpError(409, 'الخطة تغيّرت بعد أن عرضتها. افتحها من جديد واقرأها قبل الموافقة.');
  }
  return lifecycle(function () { return LIFE.decide(match, decision, 'server'); });
}

// Pause, continue, or cancel a build from the panel. The worker's own commands do the work, so
// the panel and the command line follow the same rules.
function controlRequest(id, action, calls) {
  if (['pause', 'resume', 'cancel', 'budget'].indexOf(action) === -1) { throw httpError(400, 'الإجراء يجب أن يكون pause أو resume أو cancel أو budget'); }
  if (action === 'budget' && !/^\d{1,6}$/.test(String(calls))) { throw httpError(400, 'الميزانية عدد صحيح، و0 يعني بلا حد'); }
  var match = readRequests().filter(function (r) { return r.id === id; })[0];
  if (!match) { throw httpError(404, 'الطلب غير موجود'); }
  // Resume runs apart from the panel, so what the worker would refuse is refused here, where the user sees it.
  if (action === 'resume' && (match.parallelWorkspace || ['paused', 'interrupted'].indexOf(match.executionStatus) === -1)) {
    throw httpError(409, match.parallelWorkspace ? 'البناء المتوازي لا يُستكمل. ألغِ الطلب وأعد بناءه.' : 'هذا الطلب ليس متوقفاً ولا منقطعاً');
  }
  var worker = path.join(__dirname, '..', 'tools', 'worker.js');
  if (action === 'resume') {
    // A build runs for a long time: it is started on its own and the panel shows its progress.
    childProcess.spawn(process.execPath, [worker, 'resume', id], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    return;
  }
  var args = action === 'cancel' ? [worker, 'cancel', id, 'cancelled from the control panel']
    : action === 'budget' ? [worker, 'budget', id, String(calls)] : [worker, 'pause', id];
  var out = childProcess.spawnSync(process.execPath, args, { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (out.status !== 0) { throw httpError(409, String(out.stderr || out.stdout || 'the worker refused').trim().slice(0, 500)); }
}

// ---------- memory ----------
// The panel is the only writer of decisions.jsonl. Each line is signed with a key in the user's
// home folder, so a line written any other way is ignored by every reader.

var DEFAULT_DAYS = 90;
var MAX_DAYS = 3650;

function memoryKey() {
  var key = MEMORY.readKey();
  if (key) { return key; }
  key = crypto.randomBytes(32).toString('hex');
  ensureDir(path.dirname(MEMORY.keyFile()));
  fs.writeFileSync(MEMORY.keyFile(), key, { encoding: 'utf8', mode: 384 });   // 384 = 0600
  return key;
}

function appendDecision(decision) {
  decision.sig = MEMORY.sign(decision, memoryKey());
  ensureDir(path.dirname(MEMORY.file('decisions.jsonl')));
  fs.appendFileSync(MEMORY.file('decisions.jsonl'), JSON.stringify(decision) + '\n', 'utf8');
}

// Bad input from the form is a 400 with the reason, not a server error.
function clean(fn) {
  try { return fn(); } catch (err) { throw httpError(400, err.message); }
}

function addDecision(body, source) {
  var days = body.days === undefined || body.days === '' ? DEFAULT_DAYS : Number(body.days);
  if (!(days >= 1 && days <= MAX_DAYS)) { throw httpError(400, 'مدة الصلاحية بين 1 و ' + MAX_DAYS + ' يوماً'); }
  var now = Date.now();
  var decision = {
    id: 'dec-' + now.toString(36) + '-' + crypto.randomBytes(2).toString('hex'),
    scope: clean(function () { return MEMORY.cleanScope(body.scope); }),
    rule: clean(function () { return MEMORY.cleanRule(body.rule); }),
    rationale: MEMORY.oneLine(body.rationale, 500),
    source: source || 'user',
    approved_at: new Date(now).toISOString(),
    expires_at: new Date(now + days * 86400000).toISOString(),
    status: 'active'
  };
  appendDecision(decision);
  return decision;
}

// A revoke is a new signed line for the same id. Nothing is ever rewritten.
function revokeDecision(id) {
  var match = MEMORY.decisions().all.filter(function (d) { return d.id === id; })[0];
  if (!match) { throw httpError(404, 'القرار غير موجود'); }
  if (match.status !== 'active') { throw httpError(409, 'القرار ملغى من قبل'); }
  appendDecision({ id: match.id, scope: match.scope, rule: match.rule, rationale: match.rationale, source: match.source,
    approved_at: match.approved_at, expires_at: match.expires_at, status: 'revoked' });
}

// A renewal is a new signed line for the same id with a later end date. A rule that expired
// can be renewed; a revoked rule cannot, the user adds it again.
function renewDecision(id, body) {
  var days = !body || body.days === undefined || body.days === '' ? DEFAULT_DAYS : Number(body.days);
  if (!(days >= 1 && days <= MAX_DAYS)) { throw httpError(400, 'مدة الصلاحية بين 1 و ' + MAX_DAYS + ' يوماً'); }
  var match = MEMORY.decisions().all.filter(function (d) { return d.id === id; })[0];
  if (!match) { throw httpError(404, 'القرار غير موجود'); }
  if (match.status !== 'active') { throw httpError(409, 'القرار ملغى. أضفه من جديد.'); }
  appendDecision({ id: match.id, scope: match.scope, rule: match.rule, rationale: match.rationale, source: match.source,
    approved_at: match.approved_at, expires_at: new Date(Date.now() + days * 86400000).toISOString(), status: 'active' });
}

// The user may edit the rule, its scope, and its duration before approving.
function decideProposal(id, body) {
  if (body.decision !== 'approve' && body.decision !== 'reject') { throw httpError(400, 'القرار يجب أن يكون approve أو reject'); }
  var list = MEMORY.proposals();
  var match = list.filter(function (p) { return p.id === id; })[0];
  if (!match) { throw httpError(404, 'الاقتراح غير موجود'); }
  if (match.status !== 'pending') { throw httpError(409, 'الاقتراح حُسم من قبل'); }
  if (body.decision === 'approve') {
    match.decision_id = addDecision({ rule: body.rule === undefined ? match.rule : body.rule, scope: body.scope || match.scope,
      rationale: match.rationale, days: body.days }, 'proposal:' + id).id;
  }
  match.status = body.decision === 'approve' ? 'approved' : 'rejected';
  match.decided_at = new Date().toISOString();
  MEMORY.saveProposals(list);
}

function memoryState() {
  var decisions = MEMORY.decisions();
  var proposals = MEMORY.proposals();
  var lessons = MEMORY.lessons();
  var stats = MEMORY.stats();
  return {
    kinds: MEMORY.KINDS,
    invalid: decisions.invalid,
    // Ineffective: the lesson that led to this decision was seen again after the approval.
    decisions: decisions.all.map(function (d) {
      var proposal = proposals.filter(function (p) { return d.source === 'proposal:' + p.id; })[0];
      var signatures = proposal && proposal.evidence ? proposal.evidence.lessons : [];
      d.used = (stats[d.id] && Number(stats[d.id].used)) || 0;
      d.last_used = (stats[d.id] && stats[d.id].last_used) || null;
      d.ineffective = lessons.some(function (l) { return signatures.indexOf(l.signature) !== -1 && l.last_seen > d.approved_at; });
      return d;
    }).reverse(),
    proposals: proposals.filter(function (p) { return p.status === 'pending'; }),
    lessons: lessons.slice(-30).reverse()
  };
}

// The plan file of a project request, read from the folder the request recorded.
function readPlan(id) {
  var match = readRequests().filter(function (r) { return r.id === id; })[0];
  if (!match || !match.folder) { throw httpError(404, 'لا توجد خطة لهذا الطلب'); }
  var file = match.kind === 'update'
    ? path.join(match.folder, 'UPDATES', match.id + '.md')
    : path.join(match.folder, 'PLAN.md');
  if (!fs.existsSync(file)) { throw httpError(404, 'خطة الطلب غير موجودة'); }
  return { id: id, content: readText(file), hash: LIFE.planHash(match) };
}

var DIFF_LIMIT = 200000;

// What a build changed, for the user to read before the review or the finish. Read-only.
function readDiff(id) {
  var match = readRequests().filter(function (r) { return r.id === id; })[0];
  if (!match || !match.folder || !fs.existsSync(match.folder)) { throw httpError(404, 'لا يوجد مجلد مشروع لهذا الطلب'); }
  // Names come from the state file. A name is checked before git sees it, so it cannot act as an option.
  var names = match.parallelStaged ? [match.parallelBaseCommit, match.parallelCommit] : [match.baseBranch];
  if (!match.branch || names.some(function (n) { return !/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/.test(String(n || '')); })) {
    throw httpError(409, 'لم يُبنَ هذا الطلب بعد');
  }
  function git(args) {
    var out = childProcess.spawnSync('git', args, { cwd: match.folder, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
    if (out.status !== 0) { throw httpError(409, 'تعذّرت قراءة التغييرات: ' + String(out.stderr || '').trim().slice(0, 300)); }
    return out.stdout;
  }
  // A serial build leaves its work in the folder, some of it not yet in git. The tree of
  // the folder holds those files too, and it is what the review reads.
  // Two requests may share one project folder: the folder shows only the branch it is on.
  if (!match.parallelStaged && git(['rev-parse', '--abbrev-ref', 'HEAD']).trim() !== match.branch) {
    throw httpError(409, 'مجلد المشروع الآن على فرع آخر غير ' + match.branch + '، فلا يمكن عرض تغييرات هذا الطلب منه');
  }
  var tree = match.parallelStaged ? names[1] : require(path.join(__dirname, '..', 'core', 'git', 'git-service.js')).workTree(match.folder);
  if (!/^[0-9a-f]{40,64}$/.test(tree)) { throw httpError(409, 'تعذّرت قراءة ملفات المشروع'); }
  // The project's own git config must not start a program from the panel.
  var text = git(['diff', '--no-ext-diff', '--no-textconv', names[0], tree, '--']);
  return { id: id, title: 'Changes of ' + match.branch + ' against ' + (match.parallelStaged ? names[0].slice(0, 10) : names[0]),
    content: text.length > DIFF_LIMIT ? text.slice(0, DIFF_LIMIT) + '\n… (cut: the changes are longer than ' + DIFF_LIMIT + ' characters)' : text };
}

function deleteRequest(id) {
  var list = readRequests();
  if (!list.some(function (r) { return r.id === id; })) { throw httpError(404, 'الطلب غير موجود'); }
  // A request that is being planned, built, or reviewed cannot be deleted.
  lifecycle(function () { LIFE.remove(id, 'server'); });
}

// Validates a hook from the browser. Throws httpError on bad input.
function cleanHook(input) {
  var hook = {};
  if (HOOK_EVENTS.indexOf(input.event) === -1) { throw httpError(400, 'حدث الخطاف غير معروف'); }
  hook.event = input.event;

  hook.matcher = String(input.matcher || '').trim();
  hook.condition = String(input.condition || '').trim();
  if (hook.matcher.length > 200 || hook.condition.length > 200) { throw httpError(400, 'المطابق أو الشرط طويل جداً'); }
  if (/[\r\n]/.test(hook.matcher + hook.condition)) { throw httpError(400, 'لا تضع أسطراً جديدة في المطابق أو الشرط'); }

  hook.command = String(input.command || '').trim();
  if (!hook.command || hook.command.length > 500 || /[\r\n]/.test(hook.command)) {
    throw httpError(400, 'الأمر مطلوب، سطر واحد، لا يزيد عن 500 حرف');
  }

  var timeout = Number(input.timeout || 60);
  if (!(timeout >= 1 && timeout <= 600)) { throw httpError(400, 'المهلة بين 1 و 600 ثانية'); }
  hook.timeout = Math.round(timeout);

  hook.statusMessage = String(input.statusMessage || '').trim().slice(0, 120);
  hook.enabled = input.enabled !== false;
  return hook;
}

function cleanAgent(input) {
  var name = String(input.name || '').trim();
  if (!name || name.length > 40 || /[\r\n]/.test(name)) { throw httpError(400, 'اسم الوكيل مطلوب ولا يزيد عن 40 حرفاً'); }
  var mode = String(input.mode || '');
  if (!modeExists(mode)) { throw httpError(400, 'الوضع المختار غير موجود'); }
  var model = String(input.model || '');
  if (MODEL_CHOICES.indexOf(model) === -1) { throw httpError(400, 'النموذج غير مدعوم'); }
  return { name: name, mode: mode, model: model };
}

// ---------- generated outputs ----------

function buildHooksSection(registry) {
  var out = {};
  registry.forEach(function (hook) {
    if (!hook.enabled) { return; }
    var entry = { type: 'command', command: hook.command, timeout: hook.timeout };
    if (hook.statusMessage) { entry.statusMessage = hook.statusMessage; }
    if (hook.condition) { entry['if'] = hook.condition; }
    var group = { hooks: [entry] };
    if (hook.matcher) { group.matcher = hook.matcher; }
    out[hook.event] = out[hook.event] || [];
    out[hook.event].push(group);
  });
  return out;
}

// Only the hooks section and, when set, the model are written. Other settings are kept.
function syncSettings(registry, agent) {
  var settings = {};
  if (fs.existsSync(FILES.settings)) {
    settings = readJson(FILES.settings, null);
    if (settings === null) { throw httpError(500, '.claude/settings.json غير صالح كـ JSON، صححه قبل الحفظ'); }
  }
  settings.hooks = buildHooksSection(registry);
  if (agent.model) { settings.model = agent.model; }
  var next = JSON.stringify(settings, null, 2) + '\n';
  var current = fs.existsSync(FILES.settings) ? readText(FILES.settings) : null;
  if (next !== current) { writeText(FILES.settings, next); }
}

// Replaces the text between <!-- agent-ui:KEY:start --> and :end markers, or appends a new block.
function setBlock(text, key, body) {
  var start = '<!-- agent-ui:' + key + ':start -->';
  var end = '<!-- agent-ui:' + key + ':end -->';
  var block = start + '\n' + body.trim() + '\n' + end;
  var s = text.indexOf(start);
  var e = text.indexOf(end);
  if (s !== -1 && e > s) {
    return text.slice(0, s) + block + text.slice(e + end.length);
  }
  return text.replace(/\s*$/, '') + '\n\n' + block + '\n';
}

// Removes a managed block and the blank lines around it, if the block exists.
function removeBlock(text, key) {
  var start = '<!-- agent-ui:' + key + ':start -->';
  var end = '<!-- agent-ui:' + key + ':end -->';
  var s = text.indexOf(start);
  var e = text.indexOf(end);
  if (s === -1 || e < s) { return text; }
  return (text.slice(0, s).replace(/\s*$/, '\n') + text.slice(e + end.length).replace(/^\s*/, '\n')).replace(/\n{3,}/g, '\n\n');
}

// CLAUDE.md is part of the cached prompt prefix, so it holds only what rarely changes: the list of
// modes, skills, and hooks. The active mode and pending requests change often; the inbox hook
// (.agent/hooks/requests-inbox.js) gives them to the agent at the end of the context instead.
function syncClaudeMd(agent, registry) {
  var text = fs.existsSync(FILES.claudeMd) ? readText(FILES.claudeMd) : '# CLAUDE.md\n';

  var modes = listModes().map(function (m) {
    return '- [' + m.name + '](' + m.path + ') — ' + m.description;
  }).join('\n');
  text = setBlock(text, 'modes',
    'The active mode is given to you at session start and whenever it changes. If you have not been told, read the ' +
    '`mode` field of `.agent/state/agent.json`. Follow the matching mode file. Change the mode only when the user asks.\n\n' + modes);

  var skills = listSkills().map(function (s) {
    return '- [' + s.name + '](' + s.path + ') — ' + s.description;
  }).join('\n');
  text = setBlock(text, 'skills', skills || '_No skills yet._');

  var hooks = registry.filter(function (h) { return h.enabled; }).map(function (h) {
    return '- `' + h.event + '`' + (h.matcher ? ' `' + h.matcher + '`' : '') + ' → `' + h.command + '`';
  }).join('\n');
  text = setBlock(text, 'hooks', 'Registered in `.claude/settings.json` (managed by the control panel):\n\n' + (hooks || '_No hooks enabled._'));

  // Older versions kept pending requests in CLAUDE.md. Remove that block; the inbox hook covers it.
  text = removeBlock(text, 'requests');

  // Write only when something changed, so the file (and the cache built on it) stays untouched.
  var current = fs.existsSync(FILES.claudeMd) ? readText(FILES.claudeMd) : null;
  if (text !== current) { writeText(FILES.claudeMd, text); }
}

function syncAll() {
  ensureState();
  var agent = readAgent();
  var registry = readHooks();
  syncSettings(registry, agent);
  syncClaudeMd(agent, registry);
}

// ---------- process helpers ----------

function runFile(command, args, options, callback) {
  childProcess.execFile(command, args, {
    cwd: ROOT,
    timeout: options.timeout || 120000,
    maxBuffer: 8 * 1024 * 1024,
    env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: ROOT })
  }, function (err, stdout, stderr) {
    var output = String(stderr || stdout || (err && err.message) || '');
    var code = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
    callback({ exitCode: code, output: output.trim().split(/\r?\n/).slice(-40).join('\n') });
  });
}

function runHook(hook, payload, callback) {
  var child = childProcess.spawn(hook.command, [], {
    cwd: ROOT,
    shell: true,
    env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: ROOT })
  });
  var stdout = '';
  var stderr = '';
  var finished = false;
  var timer = setTimeout(function () {
    // On Windows kill() stops only the shell: the hook under it would live on and keep this request open.
    if (process.platform !== 'win32') { child.kill(); return; }
    childProcess.spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
      .on('error', function () { child.kill(); });
  }, 60000);

  child.stdout.on('data', function (d) { stdout += d; });
  child.stderr.on('data', function (d) { stderr += d; });
  child.on('error', function (err) {
    if (finished) { return; }
    finished = true;
    clearTimeout(timer);
    callback({ exitCode: 1, stdout: '', stderr: err.message });
  });
  child.on('close', function (code) {
    if (finished) { return; }
    finished = true;
    clearTimeout(timer);
    callback({ exitCode: code, stdout: stdout.trim(), stderr: stderr.trim() });
  });
  child.stdin.on('error', function () { /* hook may exit before reading stdin */ });
  child.stdin.end(JSON.stringify(payload || {}));
}

// ---------- state for the UI ----------

// ---------- code map (Graphify) freshness ----------

var CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|java|cs|go|rb|php|json)$/i;
var SKIP_DIRS = ['node_modules', 'graphify-out', '.agent', '.claude', '.git', 'lib', 'dist', 'temp', 'build', 'coverage'];
var MAX_SCAN = 20000;
var BEHIND_MAX = 5;   // 1 to 5 changed files: behind. More: stale.
var SAMPLE_SIZE = 5;

// Lists code files under the project; stops after MAX_SCAN files.
function codeFiles(dir, rel, out, skip) {
  if (out.length >= MAX_SCAN) { return out; }
  var entries;
  try { entries = fs.readdirSync(dir); } catch (err) { return out; }
  entries.forEach(function (name) {
    if (out.length >= MAX_SCAN) { return; }
    var full = path.join(dir, name);
    var relPath = rel ? rel + '/' + name : name;
    var stat;
    try { stat = fs.statSync(full); } catch (err) { return; }
    if (stat.isDirectory()) {
      if (skip.indexOf(name) === -1) { codeFiles(full, relPath, out, skip); }
    } else if (CODE_EXT.test(name)) {
      out.push({ path: relPath, mtime: stat.mtime.getTime() });
    }
  });
  return out;
}

// In a client project, .agent/ is the agent's tooling, not project code. In the agent's own
// project there is no code outside .agent/, so .agent/ is the code.
function projectCodeFiles() {
  var files = codeFiles(ROOT, '', [], SKIP_DIRS);
  if (files.length > 0) { return files; }
  return codeFiles(ROOT, '', [], SKIP_DIRS.filter(function (d) { return d !== '.agent'; }));
}

// Records that the map was checked against the code and is current. graphify does not rewrite
// graph.json when the structure did not change, so its date alone can look older than it is.
function markGraphChecked() {
  writeText(FILES.graphChecked, new Date().toISOString() + '\n');
}

// How far the map is behind the code: fresh (nothing changed), behind (a few files), stale (many),
// or missing (never built).
function graphStatus() {
  var files = projectCodeFiles();
  if (!fs.existsSync(FILES.graph)) {
    return { exists: false, freshness: 'missing', codeFiles: files.length, changedFiles: files.length, changedSample: [] };
  }
  var stat = fs.statSync(FILES.graph);
  var graph = readJson(FILES.graph, {});
  var builtAt = stat.mtime.getTime();
  if (fs.existsSync(FILES.graphChecked)) {
    builtAt = Math.max(builtAt, fs.statSync(FILES.graphChecked).mtime.getTime());
  }
  var changed = files.filter(function (f) { return f.mtime > builtAt; })
    .sort(function (a, b) { return b.mtime - a.mtime; });
  var freshness = changed.length === 0 ? 'fresh' : (changed.length <= BEHIND_MAX ? 'behind' : 'stale');
  return {
    exists: true,
    freshness: freshness,
    updatedAt: new Date(builtAt).toISOString(),
    sizeKb: Math.round(stat.size / 1024),
    nodes: Array.isArray(graph.nodes) ? graph.nodes.length : 0,
    links: Array.isArray(graph.links) ? graph.links.length : 0,
    codeFiles: files.length,
    changedFiles: changed.length,
    changedSample: changed.slice(0, SAMPLE_SIZE).map(function (f) { return f.path; })
  };
}

function buildState() {
  ensureState();
  var agent = readAgent();
  var hooks = readHooks();
  var launch = process.platform === 'win32' ? 'cd /d "' + ROOT + '" && claude' : 'cd "' + ROOT + '" && claude';
  // The line is copied into a shell by the user, so only a known model name is added to it.
  if (agent.model && MODEL_CHOICES.indexOf(agent.model) !== -1) { launch += ' --model ' + agent.model; }
  return {
    root: ROOT,
    agent: agent,
    modes: listModes(),
    skills: listSkills(),
    hooks: hooks,
    events: HOOK_EVENTS,
    models: MODEL_CHOICES,
    graph: graphStatus(),
    requests: readRequests(),
    projects: finishedProjects().map(function (p) { return { id: p.id, name: p.name, folder: p.folder }; }),
    requestKinds: REQUEST_KINDS,
    memory: memoryState(),
    launchCommand: launch
  };
}

// ---------- mutations ----------

function saveAgent(agent) {
  writeJson(FILES.agent, agent);
}

function skillTemplate(title, description) {
  return [
    '# Skill: ' + title, '',
    '## When to use', '', description, '',
    '## Inputs', '', '- ...', '',
    '## Procedure', '', '1. ...', '',
    '## Rules', '', '- ...', ''
  ].join('\n');
}

function requireContent(body) {
  var content = String(body.content || '');
  if (!content.trim()) { throw httpError(400, 'المحتوى فارغ'); }
  if (content.length > MAX_BODY) { throw httpError(413, 'المحتوى أكبر من الحد المسموح'); }
  return content;
}

function createSkill(body) {
  var name = checkName(String(body.name || '').trim());
  if (fs.existsSync(skillPath(name))) { throw httpError(409, 'توجد مهارة بهذا الاسم'); }
  var title = String(body.title || name).trim();
  var description = String(body.description || '').trim();
  if (!description) { throw httpError(400, 'اكتب متى تُستخدم المهارة'); }
  writeText(skillPath(name), body.content ? requireContent(body) : skillTemplate(title, description));
}

function readSkill(name) {
  var file = skillPath(name);
  if (!fs.existsSync(file)) { throw httpError(404, 'المهارة غير موجودة'); }
  return { name: name, content: readText(file) };
}

function deleteSkill(name) {
  var file = skillPath(name);
  if (!fs.existsSync(file)) { throw httpError(404, 'المهارة غير موجودة'); }
  fs.unlinkSync(file);
}

function readMode(name) {
  var file = modePath(name);
  if (!fs.existsSync(file)) { throw httpError(404, 'الوضع غير موجود'); }
  return { name: name, content: readText(file) };
}

function findHook(registry, id) {
  for (var i = 0; i < registry.length; i++) {
    if (registry[i].id === id) { return i; }
  }
  throw httpError(404, 'الخطاف غير موجود');
}

function createHook(body) {
  var registry = readHooks();
  var hook = cleanHook(body);
  hook.id = 'hook-' + Date.now().toString(36);
  hook.builtin = false;
  registry.push(hook);
  writeJson(FILES.hooks, registry);
}

function updateHook(id, body) {
  var registry = readHooks();
  var index = findHook(registry, id);
  var hook = cleanHook(body);
  hook.id = id;
  hook.builtin = registry[index].builtin === true;
  registry[index] = hook;
  writeJson(FILES.hooks, registry);
}

function deleteHook(id) {
  var registry = readHooks();
  var index = findHook(registry, id);
  var hook = registry[index];
  if (hook.builtin) { throw httpError(400, 'الخطافات المدمجة لا تُحذف، عطّلها فقط'); }
  registry.splice(index, 1);
  writeJson(FILES.hooks, registry);

  // Only scripts the panel created (inside custom/) are removed. A script shared with
  // another hook, or one the user wrote elsewhere, is left alone.
  var match = CUSTOM_HOOK_COMMAND.exec(hook.command || '');
  if (match) {
    var script = path.join(FILES.customHooksDir, match[1] + '.js');
    if (isInsideRoot(script) && fs.existsSync(script)) { fs.unlinkSync(script); }
  }
}

// ---------- HTTP ----------

function hostAllowed(req) {
  var host = req.headers.host || '';
  return host === HOST + ':' + PORT || host === 'localhost:' + PORT;
}

function send(res, status, body, type) {
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  });
  res.end(type ? body : JSON.stringify(body));
}

function fail(res, status, message) {
  send(res, status, { error: message });
}

function readBody(req, callback) {
  var size = 0;
  var chunks = [];
  req.on('data', function (chunk) {
    size += chunk.length;
    if (size > MAX_BODY) {
      callback(httpError(413, 'الطلب كبير جداً'));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', function () {
    var raw = Buffer.concat(chunks).toString('utf8');
    if (!raw) { callback(null, {}); return; }
    try { callback(null, JSON.parse(raw)); } catch (err) { callback(httpError(400, 'JSON غير صالح')); }
  });
  req.on('error', function (err) { callback(err); });
}

function mutate(res, fn) {
  try {
    fn();
    syncAll();
    send(res, 200, { ok: true, state: buildState() });
  } catch (err) {
    fail(res, err.status || 500, err.message);
  }
}

function dispatch(method, p, body, res) {
  var m;

  if (method === 'POST' && p === '/api/agent') {
    return mutate(res, function () { saveAgent(cleanAgent(body)); });
  }

  if (method === 'POST' && p === '/api/skills') {
    return mutate(res, function () { createSkill(body); });
  }
  if ((m = p.match(/^\/api\/skills\/([^/]+)$/))) {
    var skill = checkName(m[1]);
    if (method === 'GET') { return send(res, 200, readSkill(skill)); }
    if (method === 'PUT') {
      return mutate(res, function () {
        if (!fs.existsSync(skillPath(skill))) { throw httpError(404, 'المهارة غير موجودة'); }
        writeText(skillPath(skill), requireContent(body));
      });
    }
    if (method === 'DELETE') { return mutate(res, function () { deleteSkill(skill); }); }
  }

  // Modes are read and activated here. Changing a mode goes through a request (see below).
  if ((m = p.match(/^\/api\/modes\/([^/]+)$/)) && method === 'GET') {
    return send(res, 200, readMode(checkName(m[1])));
  }

  if (method === 'POST' && p === '/api/requests') {
    return mutate(res, function () { createRequest(body); });
  }
  if ((m = p.match(/^\/api\/requests\/([^/]+)$/)) && method === 'DELETE') {
    return mutate(res, function () { deleteRequest(m[1]); });
  }
  if ((m = p.match(/^\/api\/requests\/([^/]+)\/decision$/)) && method === 'POST') {
    return mutate(res, function () { decideRequest(m[1], body.decision, body.planHash); });
  }
  if ((m = p.match(/^\/api\/requests\/([^/]+)\/control$/)) && method === 'POST') {
    return mutate(res, function () { controlRequest(m[1], body.action, body.calls); });
  }
  if (method === 'POST' && p === '/api/memory/decisions') {
    return mutate(res, function () { addDecision(body); });
  }
  if ((m = p.match(/^\/api\/memory\/decisions\/([^/]+)\/renew$/)) && method === 'POST') {
    return mutate(res, function () { renewDecision(m[1], body); });
  }
  if ((m = p.match(/^\/api\/memory\/decisions\/([^/]+)\/revoke$/)) && method === 'POST') {
    return mutate(res, function () { revokeDecision(m[1]); });
  }
  if ((m = p.match(/^\/api\/memory\/proposals\/([^/]+)\/decision$/)) && method === 'POST') {
    return mutate(res, function () { decideProposal(m[1], body); });
  }
  if ((m = p.match(/^\/api\/requests\/([^/]+)\/diff$/)) && method === 'GET') {
    return send(res, 200, readDiff(m[1]));
  }
  if ((m = p.match(/^\/api\/requests\/([^/]+)\/plan$/)) && method === 'GET') {
    return send(res, 200, readPlan(m[1]));
  }

  if (method === 'POST' && p === '/api/hooks') {
    return mutate(res, function () { createHook(body); });
  }
  if ((m = p.match(/^\/api\/hooks\/([^/]+)$/))) {
    if (method === 'PUT') { return mutate(res, function () { updateHook(m[1], body); }); }
    if (method === 'DELETE') { return mutate(res, function () { deleteHook(m[1]); }); }
  }
  if ((m = p.match(/^\/api\/hooks\/([^/]+)\/test$/)) && method === 'POST') {
    var hook = readHooks()[findHook(readHooks(), m[1])];
    return runHook(hook, body.payload, function (result) { send(res, 200, result); });
  }

  if (method === 'POST' && p === '/api/graph/rebuild') {
    return runFile('graphify', ['update', '.'], { timeout: 240000 }, function (result) {
      if (result.exitCode === 0) { markGraphChecked(); }
      result.graph = graphStatus();
      send(res, 200, result);
    });
  }

  if (method === 'POST' && p === '/api/check') {
    var files = Array.isArray(body.files) ? body.files : [];
    var resolved = [];
    for (var i = 0; i < files.length; i++) {
      var abs = path.resolve(ROOT, String(files[i]));
      if (!isInsideRoot(abs) || !fs.existsSync(abs)) { return fail(res, 400, 'ملف غير موجود داخل المشروع: ' + files[i]); }
      resolved.push(abs);
    }
    if (resolved.length === 0) { return fail(res, 400, 'أدخل ملفاً واحداً على الأقل'); }
    return runFile('node', [FILES.checker].concat(resolved), { timeout: 60000 }, function (result) {
      send(res, 200, result);
    });
  }

  fail(res, 404, 'غير موجود');
}

// Every change needs the session key. It is given only by the link this server prints in its
// own console window, so a caller that has not seen that window (the agent's shell, another page)
// cannot approve a plan or a rule, or add a hook that runs a command.
// The page sends the key in a header. A cookie would also be sent to every other server on
// 127.0.0.1, whatever its port, and a project the agent built may be one of them.
// shortcut: a process of the same Windows user could still start its own panel or read the key,
// upgrade to a separate OS account or a password prompt if that risk matters.
var SESSION_TOKEN = crypto.randomBytes(16).toString('hex');
var SESSION_HEADER = 'x-agent-session';
var CHANGE_PATH = /^\/api\//;

function sameText(a, b) {
  var left = Buffer.from(String(a));
  var right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function hasSession(req) {
  return sameText(req.headers[SESSION_HEADER] || '', SESSION_TOKEN);
}

function handleRequest(req, res) {
  var pathname = req.url.split('?')[0];

  if (!hostAllowed(req)) { return fail(res, 403, 'المضيف غير مسموح'); }

  var key = req.method === 'GET' && pathname === '/' && (req.url.match(/[?&]k=([^&]*)/) || [])[1];
  if (key) {
    if (!sameText(key, SESSION_TOKEN)) { return fail(res, 403, 'رابط الجلسة غير صحيح. افتح الرابط الظاهر في نافذة الخادم.'); }
    // The part after # is never sent to a server. The page keeps the key and clears the address.
    res.writeHead(302, { 'Location': '/#k=' + SESSION_TOKEN, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    return res.end();
  }
  if (req.method !== 'GET' && CHANGE_PATH.test(pathname) && !hasSession(req)) {
    return fail(res, 403, 'التغيير يحتاج جلسة موثوقة. افتح اللوحة من الرابط الظاهر في نافذة الخادم.');
  }

  if (req.method === 'GET' && pathname === '/') {
    return send(res, 200, readText(path.join(__dirname, 'index.html')), 'text/html; charset=utf-8');
  }
  if (req.method === 'GET' && pathname === '/dashboard') {
    return send(res, 200, readText(path.join(__dirname, 'dashboard.html')), 'text/html; charset=utf-8');
  }
  if (req.method === 'GET' && pathname === '/dashboard.css') {
    return send(res, 200, readText(path.join(__dirname, 'dashboard.css')), 'text/css; charset=utf-8');
  }
  if (req.method === 'GET' && pathname === '/api/telemetry') {
    try { return send(res, 200, telemetry.build(ROOT)); } catch (err) { return fail(res, 500, err.message); }
  }
  if (req.method === 'GET' && pathname === '/panel.css') {
    return send(res, 200, readText(path.join(__dirname, 'panel.css')), 'text/css; charset=utf-8');
  }

  // A custom header forces a preflight from other sites, which blocks cross-site writes.
  if (req.method !== 'GET' && req.headers['x-agent-ui'] !== '1') {
    return fail(res, 403, 'الطلب يحتاج الترويسة X-Agent-UI');
  }

  if (req.method === 'GET' && pathname === '/api/state') {
    try { return send(res, 200, buildState()); } catch (err) { return fail(res, 500, err.message); }
  }

  readBody(req, function (err, body) {
    if (err) { return fail(res, err.status || 400, err.message); }
    try {
      dispatch(req.method, pathname, body, res);
    } catch (e) {
      fail(res, e.status || 500, e.message);
    }
  });
}

module.exports = {
  syncAll: syncAll,
  ensureState: ensureState,
  buildState: buildState,
  readHooks: readHooks,
  writeHooks: function (list) { writeJson(FILES.hooks, list); },
  readRequests: readRequests,
  createRequest: createRequest,
  decideRequest: decideRequest,
  deleteRequest: deleteRequest,
  controlRequest: controlRequest,
  readDiff: readDiff,
  addDecision: addDecision,
  revokeDecision: revokeDecision,
  renewDecision: renewDecision,
  decideProposal: decideProposal,
  graphStatus: graphStatus,
  markGraphChecked: markGraphChecked,
  readPlan: readPlan,
  ROOT: ROOT
};

if (require.main === module) {
  if (process.argv.indexOf('--sync') !== -1) {
    syncAll();
    console.log('Synced settings.json and CLAUDE.md managed blocks for ' + ROOT);
  } else {
    ensureState();
    syncAll();
    http.createServer(handleRequest).listen(PORT, HOST, function () {
      console.log('Agent control panel: http://' + HOST + ':' + PORT + '/?k=' + SESSION_TOKEN);
      console.log('Open this link to change anything in the panel. It changes each time the panel starts.');
      console.log('Project root: ' + ROOT);
      console.log('Press Ctrl+C to stop.');
    });
  }
}
