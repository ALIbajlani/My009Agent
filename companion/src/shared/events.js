'use strict';
// The event contract between agent 009 and the companion.
//
// Every event is one JSON object:
//   { type, taskId, timestamp, state?, activity?, message?, source? }
//
// type       what happened (see EVENT_TYPES)
// taskId     the task it belongs to: a Claude Code session id, or "req:<id>" for a panel request
// timestamp  milliseconds since 1970, from the producer's clock
// state      for agent.status: thinking | working | waiting | needs_input | success | error | idle
// activity   short name of what is running, for example a tool name ("Edit", "Bash")
// message    short human text, for the tooltip or bubble
//
// task.ended means a Claude Code turn ended. It is NOT a success: only task.completed is.

const EVENT_TYPES = [
  'task.started',
  'task.progress',
  'task.waiting',
  'task.completed',
  'task.failed',
  'task.cancelled',
  'task.ended',
  'agent.status',
  'agent.needs_input'
];

const AGENT_STATES = ['idle', 'thinking', 'working', 'waiting', 'success', 'error', 'needs_input'];

const ANIM_STATES = ['IDLE', 'WALK', 'THINKING', 'WORKING', 'TYPING', 'WAITING', 'SUCCESS', 'ERROR', 'NEEDS_INPUT', 'SLEEPING'];

function shortText(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

// Returns a clean copy of a valid event, or null. Unknown fields are dropped.
function normalizeEvent(raw) {
  if (!raw || typeof raw !== 'object') { return null; }
  if (EVENT_TYPES.indexOf(raw.type) === -1) { return null; }
  if (typeof raw.taskId !== 'string' || !raw.taskId || raw.taskId.length > 200) { return null; }
  if (typeof raw.timestamp !== 'number' || !isFinite(raw.timestamp)) { return null; }
  // An empty state means "none", as a cleaned event carries it; cleaning must be repeatable.
  if (raw.state !== undefined && raw.state !== '' && AGENT_STATES.indexOf(raw.state) === -1) { return null; }
  return {
    type: raw.type,
    taskId: raw.taskId,
    timestamp: raw.timestamp,
    state: raw.state || '',
    activity: shortText(raw.activity, 60),
    message: shortText(raw.message, 200),
    source: shortText(raw.source, 40)
  };
}

module.exports = { EVENT_TYPES, AGENT_STATES, ANIM_STATES, normalizeEvent };
