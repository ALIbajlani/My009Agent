'use strict';
var fs = require('fs');
var path = require('path');
function json(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return fallback; } }
function tailJsonl(file, maxBytes, limit) {
  try {
    var fd = fs.openSync(file, 'r');
    try {
      var stat = fs.fstatSync(fd); var len = Math.min(stat.size, maxBytes); var buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, stat.size - len);
      var lines = buf.toString('utf8').split(/\r?\n/);
      if (stat.size > len) { lines.shift(); }
      return lines.slice(-limit - 1).map(function (s) { try { return JSON.parse(s); } catch (_) { return null; } }).filter(Boolean).slice(-limit);
    } finally { fs.closeSync(fd); }
  } catch (_) { return []; }
}
function safeEvent(e) {
  return { timestamp: e.timestamp || null, type: String(e.type || '').slice(0, 90),
    state: String(e.state || '').slice(0, 60), activity: String(e.activity || '').slice(0, 100),
    taskId: String(e.taskId || '').slice(0, 100) };
}
function safePlan(folder, relative) {
  if (typeof folder !== 'string' || typeof relative !== 'string' || !/^[a-zA-Z0-9_./-]+\.json$/.test(relative) || relative.split('/').indexOf('..') !== -1) { return null; }
  try {
    var base = fs.realpathSync(folder), target = fs.realpathSync(path.resolve(base, relative));
    if (target.indexOf(base + path.sep) !== 0 || fs.statSync(target).size > 256 * 1024) { return null; }
    var plan = json(target, null);
    if (!plan || !Array.isArray(plan.tasks) || plan.tasks.length > 50) { return null; }
    var seen = {};
    var tasks = plan.tasks.map(function (t) {
      if (!t || typeof t.id !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(t.id) || seen[t.id] || !Array.isArray(t.dependsOn || [])) { throw Error('invalid task'); }
      seen[t.id] = true;
      return {id: t.id, title: String(t.text || t.id).slice(0, 180), dependsOn: (t.dependsOn || []).slice(0, 50)};
    });
    if (tasks.some(function (t) { return t.dependsOn.some(function (dep) { return !seen[dep] || dep === t.id; }); })) { return null; }
    return tasks;
  } catch (_) { return null; }
}
function intelligence(requests, workerEvents) {
  var byRequest = {};
  workerEvents.forEach(function (e) {
    var id = String(e.requestId || '');
    if (!id || !e.phase) { return; }
    if (!byRequest[id]) { byRequest[id] = []; }
    byRequest[id].push({taskId:String(e.taskId || '').slice(0,100), phase:String(e.phase).slice(0,60),
      model:String(e.model || '').slice(0,100), timestamp:e.timestamp || null, detail:String(e.detail || '').slice(0,300), runId:String(e.runId || '').slice(0,160)});
  });
  return requests.slice(-70).reverse().map(function (r) {
    var events = (byRequest[String(r.id)] || []).slice(-100);
    var plan = r.taskPlanFile ? safePlan(r.folder, r.taskPlanFile) : null;
    var completed = Array.isArray(r.completedTasks) ? r.completedTasks : [];
    var latest = {};
    events.forEach(function (e) {
      if (!latest[e.taskId]) { latest[e.taskId] = {started:null, ended:null, model:null, phase:null, retries:0}; }
      var t = latest[e.taskId];
      if (e.phase === 'task.started') { t.started = e.timestamp; t.ended = null; }
      if (e.phase === 'task.retry') { t.retries++; }
      if (e.phase === 'task.completed' || e.phase === 'task.failed') { t.ended = e.timestamp; }
      t.phase = e.phase; if (e.model) { t.model = e.model; }
    });
    var tasks = plan ? plan.map(function (t) {
      var x = latest[t.id] || {};
      var start = Date.parse(x.started), end = Date.parse(x.ended);
      return {id:t.id, title:t.title, dependsOn:t.dependsOn, status:completed.indexOf(t.id) !== -1 ? 'completed' : x.phase === 'task.failed' ? 'failed' : x.started && !x.ended ? 'unconfirmed' : 'pending',
        model:x.model || null, retries:x.retries || 0, started:x.started || null, ended:x.ended || null,
        durationMs:isFinite(start) && isFinite(end) && end >= start ? end-start : null};
    }) : [];
    var usage = Array.isArray(r.usage) ? r.usage : [];
    var models = {};
    usage.forEach(function (u) { var m = String(u.model || 'غير محدد').slice(0,100); if (!models[m]) { models[m] = {model:m,input:0,output:0,costUsd:0,calls:0}; }
      models[m].input += Number(u.input || 0); models[m].output += Number(u.output || 0); models[m].costUsd += Number(u.costUsd || 0); models[m].calls++; });
    return {requestId:String(r.id || ''), title:String(r.name || r.text || r.id || '').slice(0,180), status:r.status || '',
      hasPlan:!!plan, tasks:tasks, events:events.slice().reverse(), models:Object.keys(models).map(function (k) { return models[k]; })};
  });
}
function build(root) {
  var state = path.join(root, '.agent', 'state');
  var requests = json(path.join(state, 'requests.json'), []);
  if (!Array.isArray(requests)) { requests = []; }
  var events = tailJsonl(path.join(state, 'events.jsonl'), 512 * 1024, 90).map(safeEvent);
  var agent = json(path.join(state, 'agent.json'), {});
  var last = events.length ? events[events.length - 1] : null;
  var latestStatus = null;
  events.forEach(function (e) { if (e.type === 'agent.status' || e.type === 'task.started' || e.type === 'task.ended') { latestStatus = e; } });
  var fresh = latestStatus && latestStatus.timestamp && Date.now() - Number(latestStatus.timestamp) < 90000;
  var active = fresh && latestStatus.type !== 'task.ended' ? latestStatus : null;
  var summary = { total: requests.length, running: 0, awaiting: 0, done: 0, failed: 0, tokensIn: 0, tokensOut: 0, costUsd: 0 };
  var mapped = requests.slice(-70).reverse().map(function (r) {
    var usage = Array.isArray(r.usage) ? r.usage : [];
    usage.forEach(function (u) { summary.tokensIn += Number(u.input || 0); summary.tokensOut += Number(u.output || 0); summary.costUsd += Number(u.costUsd || 0); });
    if (r.status === 'running') { summary.running++; }
    if (r.status === 'awaiting_approval') { summary.awaiting++; }
    if (r.status === 'done') { summary.done++; }
    if (r.status === 'failed') { summary.failed++; }
    var completed = Array.isArray(r.completedTasks) ? r.completedTasks.length : 0;
    return { id: r.id, kind: r.kind, status: r.status, name: r.name || '',
      title: String(r.text || '').slice(0, 140), model: r.model || null, routing: r.routing || null,
      taskCount: Number(r.taskCount || 0), completedTasks: completed, taskPlanStatus: r.taskPlanStatus || null,
      usage: usage.map(function (u) { return { phase: u.phase, model: u.model, costUsd: Number(u.costUsd || 0), input: Number(u.input || 0), output: Number(u.output || 0) }; }),
      createdAt: r.createdAt || null, updatedAt: r.updatedAt || null };
  });
  var workerEvents = tailJsonl(path.join(state, 'worker-monitor.jsonl'), 1024 * 1024, 500).filter(function (e) {
    return e && typeof e === 'object' && typeof e.phase === 'string' && typeof e.runId === 'string';
  });
  var tasks = {};
  workerEvents.forEach(function (e) {
    if (e.phase === 'task.started' || e.phase === 'task.retry' || e.phase === 'task.completed' || e.phase === 'task.failed' || e.phase === 'quality.failed') {
      var key = String(e.runId).slice(0, 160);
      tasks[key] = {requestId: String(e.requestId || '').slice(0, 100), taskId: String(e.taskId || '').slice(0, 100),
        model: String(e.model || '').slice(0, 100), phase: e.phase, detail: String(e.detail || '').slice(0, 300), timestamp: e.timestamp};
    }
  });
  var monitored = Object.keys(tasks).map(function (k) { return tasks[k]; }).reverse().slice(0, 40);
  var activeTasks = monitored.filter(function (t) { return t.phase === 'task.started' || t.phase === 'task.retry' || t.phase === 'quality.failed'; });
  // A missing terminal event or a killed worker cannot prove that a task is still alive.
  // Display recent unclosed executions as unconfirmed, never as verified active agents.
  var recentUnclosed = activeTasks.filter(function (t) { var ms = Date.parse(t.timestamp); return isFinite(ms) && Date.now() - ms >= 0 && Date.now() - ms < 90000; });
  // Sequential worker execution records are NOT independent Claude subagents.
  // A start without a terminal event is unconfirmed, not proof of a live process.
  var executions = {};
  workerEvents.forEach(function (e) {
    if (e.phase !== 'execution.started' && e.phase !== 'execution.completed' && e.phase !== 'execution.failed') { return; }
    var key = String(e.runId || '').slice(0,160);
    if (!key) { return; }
    if (!executions[key]) { executions[key] = {id:key,requestId:String(e.requestId||'').slice(0,100),taskId:String(e.taskId||'').slice(0,100),model:null,startedAt:null,endedAt:null,status:'unconfirmed'}; }
    var x = executions[key];
    if (e.model) { x.model = String(e.model).slice(0,100); }
    if (e.phase === 'execution.started') { x.startedAt = e.timestamp; x.endedAt = null; x.status = 'unconfirmed'; }
    if (e.phase === 'execution.completed' || e.phase === 'execution.failed') { x.endedAt = e.timestamp; x.status = e.phase === 'execution.completed' ? 'completed' : 'failed'; }
  });
  var executionList = Object.keys(executions).map(function (key) {
    var x = executions[key], start = Date.parse(x.startedAt), end = Date.parse(x.endedAt);
    x.durationMs = x.endedAt && isFinite(start) && isFinite(end) && end >= start ? end - start : null;
    return x;
  }).reverse().slice(0,24);
  // Sub-agent count is deliberately null: hooks do not emit reliable per-worker lifecycle data.
  return { at: new Date().toISOString(), agent: { name: agent.name || '009', mode: agent.mode || '', model: agent.model || '' },
    summary: summary, activity: active, subagents: { count: null, tracked: false }, monitor: { tasks: monitored, recentUnclosed: recentUnclosed.length, eventCount: workerEvents.length, executions: executionList }, intelligence: intelligence(requests, workerEvents), requests: mapped, events: events.slice().reverse() };
}
module.exports = { build: build, tailJsonl: tailJsonl };
