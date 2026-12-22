'use strict';
// AgentEventSource: reads what agent 009 is really doing, from two local sources.
//   1. .agent/state/events.jsonl   written by the companion-events hook during Claude Code turns
//   2. .agent/state/requests.json  the control panel requests, whose status the worker moves
// No network, no server: the companion only reads these files.
const fs = require('fs');
const path = require('path');
const { normalizeEvent } = require('../shared/events');

// Reads new complete lines appended to a JSON-lines file since the last read.
class EventFileReader {
  constructor(file) {
    this.file = file;
    this.offset = 0;
    this.partial = '';
  }

  startAtEnd() {
    try { this.offset = fs.statSync(this.file).size; } catch (err) { this.offset = 0; }
    this.partial = '';
  }

  readNew() {
    let size;
    try { size = fs.statSync(this.file).size; } catch (err) { return []; }
    if (size < this.offset) { this.offset = 0; this.partial = ''; } // the file was rotated
    if (size === this.offset) { return []; }

    const buffer = Buffer.alloc(size - this.offset);
    const fd = fs.openSync(this.file, 'r');
    try { fs.readSync(fd, buffer, 0, buffer.length, this.offset); } finally { fs.closeSync(fd); }
    this.offset = size;

    const lines = (this.partial + buffer.toString('utf8')).split('\n');
    this.partial = lines.pop(); // the last piece has no newline yet
    const events = [];
    lines.forEach(line => {
      if (!line.trim()) { return; }
      try {
        const e = normalizeEvent(JSON.parse(line));
        if (e) { events.push(e); }
      } catch (err) { /* not JSON: skip */ }
    });
    return events;
  }
}

// A build that stopped and waits for the user: paused (by the user or by its budget), or its
// worker died. The request's status alone does not show this.
const ENDED = ['done', 'failed', 'cancelled', 'rejected'];
function haltOf(r) {
  if (ENDED.indexOf(r.status) !== -1) { return ''; }
  return r.executionStatus === 'paused' || r.executionStatus === 'interrupted' ? r.executionStatus : '';
}

// Turns request status changes between two snapshots into lifecycle events.
function diffRequests(prev, next, now) {
  const before = new Map((prev || []).map(r => [r.id, r]));
  const events = [];
  (next || []).forEach(r => {
    const old = before.get(r.id);
    const halt = haltOf(r);
    if (old && old.status === r.status && old.verdict === r.verdict && haltOf(old) === halt) { return; }
    const taskId = 'req:' + r.id;
    const label = r.name || r.kind || r.id;
    const add = extra => events.push(Object.assign({ taskId, timestamp: now, source: 'requests' }, extra));
    if (halt) {
      add({ type: 'agent.needs_input', message: halt === 'interrupted' ? 'انقطع بناء ' + label + '. استكمله من لوحة التحكم'
        : r.budgetStop ? 'توقف بناء ' + label + ': بلغ الميزانية' : 'بناء ' + label + ' متوقف مؤقتاً' });
      return;
    }
    switch (r.status) {
      case 'running':
        add({ type: 'task.started', message: 'بناء ' + label });
        add({ type: 'agent.status', state: 'working', activity: 'build', message: 'بناء ' + label });
        break;
      case 'built':
        add({ type: 'agent.status', state: 'waiting', activity: 'review', message: 'بانتظار المراجعة' });
        break;
      case 'reviewed':
        if (r.verdict === 'OK') { add({ type: 'agent.status', state: 'waiting', activity: 'finish', message: 'المراجعة سليمة، بانتظار الإنهاء' }); }
        else { add({ type: 'task.failed', message: 'المراجعة وجدت مشكلات' }); }
        break;
      case 'done':
        add({ type: 'task.completed', message: 'اكتمل ' + label });
        break;
      case 'failed':
        add({ type: 'task.failed', message: String(r.result || 'فشل التنفيذ').slice(0, 160) });
        break;
      case 'awaiting_approval':
        add({ type: 'agent.needs_input', message: 'خطة بانتظار موافقتك في لوحة التحكم' });
        break;
      case 'approved':
        add({ type: 'agent.status', state: 'waiting', activity: 'queued', message: 'بانتظار المشغّل' });
        break;
      case 'rejected':
        add({ type: 'task.cancelled', message: 'رُفضت الخطة' });
        break;
      case 'cancelled':
        add({ type: 'task.cancelled', message: 'أُلغي ' + label });
        break;
      default:
        break; // pending: the chat session reports its own work
    }
  });
  return events;
}

function readRequests(file) {
  try {
    const list = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch (err) {
    return [];
  }
}

// Polls both sources. onEvent gets valid events; onConnection reports whether the agent's
// state folder can be read at all.
class AgentEventSource {
  constructor(options) {
    this.root = options.root;
    this.onEvent = options.onEvent;
    this.onConnection = options.onConnection;
    this.eventsMs = options.eventsMs || 400;
    this.requestsMs = options.requestsMs || 1500;
    this.stateDir = path.join(this.root, '.agent', 'state');
    this.reader = new EventFileReader(path.join(this.stateDir, 'events.jsonl'));
    this.requestsFile = path.join(this.stateDir, 'requests.json');
    this.timers = [];
    this.connected = null;
  }

  start() {
    this.reader.startAtEnd();
    this.snapshot = readRequests(this.requestsFile);
    this.checkConnection();
    this.timers.push(setInterval(() => this.pollEvents(), this.eventsMs));
    this.timers.push(setInterval(() => this.pollRequests(), this.requestsMs));
  }

  stop() {
    this.timers.forEach(clearInterval);
    this.timers = [];
  }

  checkConnection() {
    let ok = false;
    try { ok = fs.statSync(this.stateDir).isDirectory(); } catch (err) { ok = false; }
    if (ok !== this.connected) {
      this.connected = ok;
      this.onConnection(ok);
    }
    return ok;
  }

  pollEvents() {
    if (!this.checkConnection()) { return; }
    this.reader.readNew().forEach(e => this.onEvent(e));
  }

  pollRequests() {
    if (!this.connected) { return; }
    const next = readRequests(this.requestsFile);
    diffRequests(this.snapshot, next, Date.now()).forEach(e => this.onEvent(e));
    this.snapshot = next;
  }

  currentRequests() {
    return this.snapshot || [];
  }
}

module.exports = { EventFileReader, diffRequests, readRequests, AgentEventSource };
