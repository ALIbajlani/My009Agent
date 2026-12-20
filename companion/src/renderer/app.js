// The character page. It draws the state that the main process sends, decides when the pointer is
// over the character (so clicks reach it), and sends drag and menu requests back. Nothing else.
import { CompanionScene } from './scene.js';
import { createDefaultCharacter, loadModelCharacter } from './character.js';
import { Animator } from './animator.js';
import { SoundPlayer } from './sounds.js';

const bridge = window.companion;
const canvas = document.getElementById('stage');
const bubble = document.getElementById('bubble');
const tooltip = document.getElementById('tooltip');
const offline = document.getElementById('offline');
const others = document.getElementById('others');

const BUBBLES = {
  THINKING: ['…', 'think'],
  NEEDS_INPUT: ['!', 'alert'],
  ERROR: ['!', 'error'],
  SUCCESS: ['✓', 'success'],
  SLEEPING: ['z z', 'sleep']
};
const HIT_PADDING = 8;

const scene = new CompanionScene(canvas);
let animator = null;
const sounds = new SoundPlayer();
let loadedModel = null; // url of the model in use; '' for the built-in character
let state = { view: null, walking: false, direction: 1, visible: true, amplitude: 1, modelUrl: '' };
let frameId = 0;
let lastDraw = 0;
let hover = false;
let rect = null;
let rectAge = 0;
let press = null;
let dragging = false;

function useCharacter(character) {
  scene.setCharacter(character);
  animator = new Animator(character);
  rect = null;
}

async function syncModel(url) {
  if (url === loadedModel) { return; }
  loadedModel = url;
  if (!url) { useCharacter(createDefaultCharacter()); return; }
  try {
    useCharacter(await loadModelCharacter(url));
  } catch (err) {
    bridge.reportModelError('could not load ' + url + ': ' + (err && err.message));
    loadedModel = '';
    useCharacter(createDefaultCharacter());
  }
}

function currentAnim() {
  const v = state.view;
  if (!v) { return 'IDLE'; }
  return v.anim === 'IDLE' && state.walking ? 'WALK' : v.anim;
}

// Frames per second by state: busy states are smooth, idle ones cheaper, still motion draws once.
function targetFps(anim) {
  if (state.amplitude === 0) { return 0; }
  if (anim === 'SLEEPING') { return 12; }
  if (anim === 'IDLE' || anim === 'WAITING') { return 30; }
  return 60;
}

function draw(now) {
  frameId = 0;
  if (!state.visible || !animator) { return; }
  const anim = currentAnim();
  const fps = targetFps(anim);
  if (fps === 0) {
    animator.update(anim, 0, state.direction, 0);
    scene.render();
    return; // nothing moves, so no loop until the next update
  }
  if (now - lastDraw >= 1000 / fps - 2) {
    lastDraw = now;
    animator.update(anim, now / 1000, state.direction, state.amplitude);
    scene.render();
    if (++rectAge > 6) { rect = null; }
  }
  frameId = requestAnimationFrame(draw);
}

function loop() {
  if (!frameId && state.visible) { frameId = requestAnimationFrame(draw); }
}

function updateOverlay() {
  const v = state.view || {};
  const anim = currentAnim();
  const b = BUBBLES[anim];
  bubble.className = b && v.connected !== false ? 'show ' + b[1] : '';
  bubble.textContent = b ? b[0] : '';
  offline.classList.toggle('show', v.connected === false);
  others.classList.toggle('show', !!v.otherTasks);
  others.textContent = v.otherTasks ? '+' + v.otherTasks : '';
  const task = v.task ? (v.task.activity || v.task.message) : '';
  tooltip.textContent = (v.label || '') + (task ? ' · ' + task : '') + (v.message && !task ? ' · ' + v.message : '');
}

// ---------- pointer: hover, click, drag ----------

function characterRect() {
  if (!rect) { rect = scene.characterRect(); rectAge = 0; }
  return rect;
}

function isOverCharacter(x, y) {
  const r = characterRect();
  if (!r) { return false; }
  const overBody = x >= r.left - HIT_PADDING && x <= r.right + HIT_PADDING && y >= r.top - HIT_PADDING && y <= r.bottom + HIT_PADDING;
  const b = bubble.classList.contains('show') ? bubble.getBoundingClientRect() : null;
  const overBubble = b && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
  return overBody || !!overBubble;
}

function setHover(on) {
  if (on === hover) { return; }
  hover = on;
  tooltip.classList.toggle('show', on);
  bridge.setInteractive(on);
}

window.addEventListener('mousemove', e => {
  if (dragging) { return; }
  if (press && Math.hypot(e.screenX - press.x, e.screenY - press.y) > 4) {
    dragging = true;
    tooltip.classList.remove('show');
    bridge.drag('start');
    return;
  }
  setHover(isOverCharacter(e.clientX, e.clientY));
});

window.addEventListener('mousedown', e => {
  if (e.button === 0 && hover) { press = { x: e.screenX, y: e.screenY }; }
});

window.addEventListener('mouseup', e => {
  if (e.button !== 0) { return; }
  if (dragging) {
    dragging = false;
    bridge.drag('end');
  } else if (press) {
    bridge.openMenu();
  }
  press = null;
});

window.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (hover) { bridge.openMenu(); }
});

document.addEventListener('mouseleave', () => { if (!dragging) { setHover(false); } });

window.addEventListener('resize', () => {
  scene.resize(window.innerWidth, window.innerHeight);
  rect = null;
  loop();
});

// ---------- updates from the main process ----------

bridge.onUpdate(async data => {
  state = data;
  sounds.configure(data.sound, data.soundVolume);
  sounds.play(currentAnim());
  await syncModel(data.modelUrl || '');
  updateOverlay();
  if (!state.visible) {
    if (frameId) { cancelAnimationFrame(frameId); frameId = 0; }
    setHover(false);
    return;
  }
  loop();
});

window.addEventListener('beforeunload', () => scene.dispose());

useCharacter(createDefaultCharacter());
loadedModel = '';
loop();
bridge.ready();
