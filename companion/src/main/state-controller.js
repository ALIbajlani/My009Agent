'use strict';
// CompanionStateController: the only place where agent events become a companion state.
//
// Rules it enforces:
//   - success is shown only for task.completed of a task that was seen running, once per run
//   - a turn that ends (task.ended) or a lost connection is never shown as success
//   - an event older than what is known for its task is ignored, and exact duplicates too
//   - with several tasks: needs input first, then the newest running task, then waiting ones
//   - success and error are short transient states, then the companion returns to the base state
const { normalizeEvent } = require('../shared/events');

const TYPING_TOOLS = /^(edit|write|multiedit|notebookedit)$/i;
const TIER = { needs_input: 0, thinking: 1, working: 1, waiting: 2 };
const LABELS = {
  IDLE: 'جاهز',
  THINKING: 'يفكّر',
  WORKING: 'يعمل',
  TYPING: 'يكتب الكود',
  WAITING: 'ينتظر',
  SUCCESS: 'تمّت المهمة',
  ERROR: 'حدثت مشكلة',
  NEEDS_INPUT: 'يحتاج تدخلك',
  SLEEPING: 'نائم'
};
const DEDUPE_LIMIT = 300;

class CompanionStateController {
  constructor(options) {
    const o = options || {};
    this.now = o.now || Date.now;
    this.successMs = o.successMs || 2500;
    this.errorMs = o.errorMs || 5000;
    this.sleepAfterMs = o.sleepAfterMs || 10 * 60 * 1000;
    this.tasks = new Map();      // id -> { id, state, activity, message, startedAt, updatedAt }
    this.ended = new Map();      // id -> timestamp when its last run ended
    this.celebrated = new Set(); // "<id>@<startedAt>" runs that already showed success
    this.seen = [];
    this.seenSet = new Set();
    this.transient = null;       // { anim, until, message, taskId }
    this.connected = false;
    this.lastActivityAt = this.now();
    this.listeners = [];
    this.lastKey = null;
  }

  onChange(listener) {
    this.listeners.push(listener);
    return () => { this.listeners = this.listeners.filter(l => l !== listener); };
  }

  setConnection(connected) {
    this.connected = !!connected;
    this.emitIfChanged();
  }

  setSleepAfter(ms) {
    this.sleepAfterMs = ms;
    this.emitIfChanged();
  }

  // Applies one event. Returns true if it changed what the controller knows.
  handle(raw) {
    const e = normalizeEvent(raw);
    if (!e) { return false; }

    const key = [e.type, e.taskId, e.state, e.activity, e.timestamp].join('|');
    if (this.seenSet.has(key)) { return false; }
    this.remember(key);

    const task = this.tasks.get(e.taskId);
    if (task && e.timestamp < task.updatedAt) { return false; }
    const endedAt = this.ended.get(e.taskId);
    if (!task && endedAt !== undefined && e.timestamp <= endedAt) { return false; }

    let accepted = true;
    switch (e.type) {
      case 'task.started':
        this.start(e);
        break;
      case 'agent.status':
        if (e.state === 'success') { accepted = this.complete(e); }
        else if (e.state === 'error') { this.fail(e); }
        else if (e.state === 'idle') { this.finish(e); }
        else { this.update(e, e.state || 'working'); }
        break;
      case 'task.progress':
        this.update(e, 'working');
        break;
      case 'task.waiting':
        this.update(e, 'waiting');
        break;
      case 'agent.needs_input':
        this.update(e, 'needs_input');
        break;
      case 'task.completed':
        accepted = this.complete(e);
        break;
      case 'task.failed':
        this.fail(e);
        break;
      case 'task.cancelled':
      case 'task.ended':
        this.finish(e);
        break;
      default:
        accepted = false;
    }
    if (accepted) {
      this.lastActivityAt = this.now();
      this.emitIfChanged();
    }
    return accepted;
  }

  remember(key) {
    this.seen.push(key);
    this.seenSet.add(key);
    if (this.seen.length > DEDUPE_LIMIT) { this.seenSet.delete(this.seen.shift()); }
  }

  start(e) {
    this.ended.delete(e.taskId);
    this.tasks.set(e.taskId, {
      id: e.taskId, state: 'thinking', activity: e.activity, message: e.message,
      startedAt: e.timestamp, updatedAt: e.timestamp
    });
  }

  update(e, state) {
    let task = this.tasks.get(e.taskId);
    if (!task) {
      // The companion may start in the middle of a task: begin tracking it from here.
      task = { id: e.taskId, state, activity: '', message: '', startedAt: e.timestamp, updatedAt: e.timestamp };
      this.tasks.set(e.taskId, task);
    }
    task.state = state;
    if (e.activity) { task.activity = e.activity; }
    if (e.message) { task.message = e.message; }
    task.updatedAt = e.timestamp;
  }

  finish(e) {
    this.tasks.delete(e.taskId);
    this.ended.set(e.taskId, e.timestamp);
  }

  complete(e) {
    const task = this.tasks.get(e.taskId);
    if (!task) { return false; } // never seen running: do not celebrate
    const run = task.id + '@' + task.startedAt;
    this.finish(e);
    if (!this.celebrated.has(run)) {
      this.celebrated.add(run);
      this.transient = { anim: 'SUCCESS', until: this.now() + this.successMs, message: e.message, taskId: e.taskId };
    }
    return true;
  }

  fail(e) {
    this.finish(e);
    this.transient = { anim: 'ERROR', until: this.now() + this.errorMs, message: e.message, taskId: e.taskId };
  }

  primaryTask() {
    let best = null;
    this.tasks.forEach(t => {
      if (!best) { best = t; return; }
      const a = TIER[t.state];
      const b = TIER[best.state];
      if (a < b || (a === b && t.startedAt > best.startedAt)) { best = t; }
    });
    return best;
  }

  // The state to show now. Pure apart from expiring a finished transient state.
  view() {
    const now = this.now();
    if (this.transient && now >= this.transient.until) { this.transient = null; }

    const primary = this.primaryTask();
    const others = Math.max(0, this.tasks.size - 1);
    let anim;
    let message = '';

    if (!this.connected) {
      anim = 'IDLE';
    } else if (primary && primary.state === 'needs_input') {
      anim = 'NEEDS_INPUT';
      message = primary.message;
    } else if (this.transient) {
      anim = this.transient.anim;
      message = this.transient.message;
    } else if (primary) {
      if (primary.state === 'thinking') { anim = 'THINKING'; }
      else if (primary.state === 'waiting') { anim = 'WAITING'; }
      else { anim = TYPING_TOOLS.test(primary.activity) ? 'TYPING' : 'WORKING'; }
      message = primary.message;
    } else {
      anim = now - this.lastActivityAt >= this.sleepAfterMs ? 'SLEEPING' : 'IDLE';
    }

    return {
      anim,
      label: this.connected ? LABELS[anim] : 'غير متصل بالوكيل',
      connected: this.connected,
      message,
      task: primary ? { id: primary.id, state: primary.state, activity: primary.activity, message: primary.message } : null,
      otherTasks: primary ? others : 0
    };
  }

  // Re-evaluates time-based changes (end of success or error, falling asleep).
  tick() {
    this.emitIfChanged();
    return this.view();
  }

  emitIfChanged() {
    const v = this.view();
    const key = JSON.stringify([v.anim, v.connected, v.message, v.task && v.task.id, v.task && v.task.activity, v.otherTasks]);
    if (key === this.lastKey) { return; }
    this.lastKey = key;
    this.listeners.forEach(l => l(v));
  }
}

module.exports = { CompanionStateController, LABELS };
