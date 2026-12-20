'use strict';
// Electron main process for the agent 009 desktop companion.
//
// It owns everything with system access: the window, the tray, settings, the agent event source,
// and the state controller. The character page only draws what it is told (see preload/bridge.js).
//
// Arguments:
//   --agent-root=<folder>  the agent project to follow (default: the folder above companion/)
//   --demo                 cycle through every state with sample events, to preview the character
//   --log-state            print every state change to the console
const { app, BrowserWindow, ipcMain, screen, Menu, Tray, shell, nativeImage, Notification } = require('electron');
const fs = require('fs');
const path = require('path');
const { CompanionStateController } = require('./state-controller');
const { AgentEventSource } = require('./agent-events');
const { loadSettings, saveSettings, validateSettings } = require('./settings');
const { taskbarEdge, restingY, Walker } = require('./movement');
const { iconPng } = require('./icon');

const ARG_ROOT = process.argv.filter(a => a.indexOf('--agent-root=') === 0)[0];
const AGENT_ROOT = ARG_ROOT ? path.resolve(ARG_ROOT.split('=')[1]) : path.resolve(__dirname, '..', '..', '..');
const DEMO = process.argv.indexOf('--demo') !== -1;
const DEBUG = process.argv.indexOf('--log-state') !== -1;
const PANEL_URL = 'http://127.0.0.1:4317';
const CHARACTERS_DIR = path.join(__dirname, '..', '..', 'assets', 'characters');
const BASE_WIDTH = 260; // wide enough for the droid, which is wider than it is tall
const BASE_HEIGHT = 250;
const WALK_TICK_MS = 33;

let win = null;
let tray = null;
let settings = null;
let settingsFile = '';
let controller = null;
let source = null;
let walker = null;
let walkTimer = null;
let tickTimer = null;
let dragTimer = null;
let dragOffset = null;
let interactive = false;
let clickThroughUntil = 0;
let paused = false;
let lastView = null;
let lastWalking = false;
let lastDirection = 1;
let modelError = '';

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

// ---------- helpers ----------

function windowSize() {
  return { width: Math.round(BASE_WIDTH * settings.size), height: Math.round(BASE_HEIGHT * settings.size) };
}

function currentDisplay() {
  return win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
}

function modelUrl() {
  if (!settings.model) { return ''; }
  const file = path.join(CHARACTERS_DIR, settings.model);
  return fs.existsSync(file) ? '../../assets/characters/' + encodeURIComponent(settings.model) : '';
}

function availableModels() {
  try {
    return fs.readdirSync(CHARACTERS_DIR).filter(f => /\.(glb|gltf)$/i.test(f));
  } catch (err) {
    return [];
  }
}

function amplitude() {
  if (paused || settings.motion === 'off') { return 0; }
  return settings.motion === 'reduced' ? 0.35 : 1;
}

function send() {
  if (!win || win.isDestroyed()) { return; }
  win.webContents.send('companion:update', {
    view: lastView,
    walking: lastWalking,
    direction: lastDirection,
    visible: win.isVisible(),
    paused,
    amplitude: amplitude(),
    size: settings.size,
    modelUrl: modelUrl(),
    sound: settings.sound,
    soundVolume: settings.soundVolume
  });
}

function updateSettings(patch) {
  settings = saveSettings(settingsFile, Object.assign({}, settings, patch));
  applySettings();
}

function applySettings() {
  controller.setSleepAfter(settings.sleepWhenIdle ? settings.sleepAfterMinutes * 60000 : Number.MAX_SAFE_INTEGER);
  if (win) {
    const { width, height } = windowSize();
    const area = currentDisplay().workArea;
    walker.setArea(area);
    walker.setWidth(width);
    walker.speed = settings.walkSpeed;
    walker.pinned = settings.pinned;
    if (settings.pinned && settings.pinnedX !== null) { walker.x = walker.clamp(settings.pinnedX); }
    win.setBounds({ x: Math.round(walker.x), y: restingY(area, height), width, height });
  }
  refreshTray();
  send();
}

// ---------- window ----------

function createWindow() {
  const { width, height } = windowSize();
  const area = screen.getPrimaryDisplay().workArea;
  const startX = settings.pinned && settings.pinnedX !== null ? settings.pinnedX : area.x + area.width - width - 60;

  walker = new Walker({ area, width, speed: settings.walkSpeed, x: startX, pinned: settings.pinned });

  win = new BrowserWindow({
    width,
    height,
    x: Math.round(walker.x),
    y: restingY(area, height),
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    title: 'Agent 009',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'bridge.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  // 'screen-saver' is the highest level Electron offers. Windows may still draw the taskbar
  // above it at times, for example while the start menu or a taskbar flyout is open.
  win.setAlwaysOnTop(true, 'screen-saver');
  // Start click-through; the page asks for clicks only while the pointer is over the character.
  setInteractive(false);

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('console-message', details => {
    console.log('[page] ' + details.message);
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    if (settings.visible) { win.showInactive(); }
    send();
  });
  win.on('closed', () => { win = null; });
}

// Click-through with forwarding: while ignoring, the page still gets mouse moves, so it can ask
// for clicks again the moment the pointer is over the character.
function setInteractive(on) {
  if (!win) { return; }
  const allowed = on && Date.now() >= clickThroughUntil;
  interactive = allowed;
  win.setIgnoreMouseEvents(!allowed, { forward: true });
  if (DEBUG) { console.log('[pointer] ' + (allowed ? 'clicks go to the character' : 'clicks pass through')); }
}

// ---------- walking ----------

function startWalkLoop() {
  walkTimer = setInterval(() => {
    if (!win || !win.isVisible() || dragOffset) { return; }
    const idle = lastView && lastView.anim === 'IDLE';
    walker.wander = settings.wander && idle && !paused && settings.motion !== 'off';
    const before = walker.x;
    walker.step(WALK_TICK_MS);
    const walking = walker.walking;
    if (walker.x !== before) {
      const { height } = windowSize();
      win.setPosition(Math.round(walker.x), restingY(walker.area, height));
    }
    if (walking !== lastWalking || walker.direction !== lastDirection) {
      lastWalking = walking;
      lastDirection = walker.direction;
      send();
    }
  }, WALK_TICK_MS);
}

function onDisplayChange() {
  if (!win) { return; }
  const area = currentDisplay().workArea;
  walker.setArea(area);
  const { height } = windowSize();
  win.setPosition(Math.round(walker.x), restingY(area, height));
}

// ---------- dragging ----------

function startDrag() {
  if (!win || dragOffset) { return; }
  const cursor = screen.getCursorScreenPoint();
  const bounds = win.getBounds();
  dragOffset = { x: cursor.x - bounds.x, y: cursor.y - bounds.y };
  walker.dragging = true;
  lastWalking = false;
  send();
  dragTimer = setInterval(() => {
    const p = screen.getCursorScreenPoint();
    win.setPosition(Math.round(p.x - dragOffset.x), Math.round(p.y - dragOffset.y));
  }, 16);
}

function endDrag() {
  if (!dragOffset) { return; }
  clearInterval(dragTimer);
  dragTimer = null;
  dragOffset = null;
  walker.dragging = false;
  // Land on the bottom of the work area of the screen it was dropped on.
  const area = screen.getDisplayMatching(win.getBounds()).workArea;
  walker.setArea(area);
  walker.x = walker.clamp(win.getBounds().x);
  const { height } = windowSize();
  win.setPosition(Math.round(walker.x), restingY(area, height));
  if (settings.pinned) { updateSettings({ pinnedX: Math.round(walker.x) }); }
}

// ---------- menu and tray ----------

function show() {
  if (!win) { return; }
  win.showInactive();
  if (!settings.visible) { updateSettings({ visible: true }); } else { send(); }
}

function hide() {
  if (!win) { return; }
  win.hide();
  if (settings.visible) { updateSettings({ visible: false }); } else { send(); }
}

function statusLines() {
  const v = lastView || {};
  const task = v.task ? (v.task.activity || v.task.message || v.task.id) : '';
  return [
    { label: '009 · ' + (v.label || ''), enabled: false },
    { label: task ? 'المهمة: ' + task : 'لا توجد مهمة الآن', enabled: false },
    v.otherTasks ? { label: 'مهام أخرى: ' + v.otherTasks, enabled: false } : null,
    { label: 'الاتصال بالوكيل: ' + (v.connected ? 'متصل' : 'غير متصل'), enabled: false }
  ].filter(Boolean);
}

function radio(label, checked, click) {
  return { label, type: 'radio', checked, click };
}

function buildMenu() {
  const models = availableModels();
  return Menu.buildFromTemplate([
    ...statusLines(),
    { type: 'separator' },
    { label: 'فتح لوحة التحكم', click: () => shell.openExternal(PANEL_URL) },
    { type: 'separator' },
    { label: settings.wander ? 'إيقاف التجوّل' : 'استئناف التجوّل', click: () => updateSettings({ wander: !settings.wander }) },
    { label: paused ? 'استئناف الشخصية' : 'إيقاف الشخصية مؤقتاً', click: () => { paused = !paused; send(); } },
    {
      label: settings.pinned ? 'إلغاء التثبيت' : 'تثبيت في هذا المكان',
      click: () => updateSettings(settings.pinned ? { pinned: false } : { pinned: true, pinnedX: Math.round(walker.x) })
    },
    {
      label: 'الإعدادات',
      submenu: [
        {
          label: 'الحجم',
          submenu: [
            radio('صغير', settings.size === 0.8, () => updateSettings({ size: 0.8 })),
            radio('متوسط', settings.size === 1, () => updateSettings({ size: 1 })),
            radio('كبير', settings.size === 1.4, () => updateSettings({ size: 1.4 }))
          ]
        },
        {
          label: 'سرعة المشي',
          submenu: [
            radio('بطيئة', settings.walkSpeed === 20, () => updateSettings({ walkSpeed: 20 })),
            radio('عادية', settings.walkSpeed === 40, () => updateSettings({ walkSpeed: 40 })),
            radio('سريعة', settings.walkSpeed === 80, () => updateSettings({ walkSpeed: 80 }))
          ]
        },
        {
          label: 'الحركة',
          submenu: [
            radio('كاملة', settings.motion === 'full', () => updateSettings({ motion: 'full' })),
            radio('مخففة', settings.motion === 'reduced', () => updateSettings({ motion: 'reduced' })),
            radio('متوقفة', settings.motion === 'off', () => updateSettings({ motion: 'off' }))
          ]
        },
        {
          label: 'الشخصية',
          submenu: models.map(m => radio(m, settings.model === m, () => updateSettings({ model: m }))).concat(
            [{ type: 'separator' }, { label: 'فتح مجلد الشخصيات', click: () => shell.openPath(CHARACTERS_DIR) }]
          )
        },
        { label: 'النوم عند الخمول', type: 'checkbox', checked: settings.sleepWhenIdle, click: () => updateSettings({ sleepWhenIdle: !settings.sleepWhenIdle }) },
        { label: 'إشعار عند نجاح مهمة', type: 'checkbox', checked: settings.notifySuccess, click: () => updateSettings({ notifySuccess: !settings.notifySuccess }) },
        { label: 'أصوات الحالات', type: 'checkbox', checked: settings.sound, click: () => updateSettings({ sound: !settings.sound }) },
        {
          label: 'مستوى الصوت',
          submenu: [
            radio('هادئ', settings.soundVolume === 0.25, () => updateSettings({ soundVolume: 0.25 })),
            radio('متوسط', settings.soundVolume === 0.5, () => updateSettings({ soundVolume: 0.5 })),
            radio('عالٍ', settings.soundVolume === 1, () => updateSettings({ soundVolume: 1 }))
          ]
        }
      ]
    },
    {
      label: 'تعطيل النقر على الشخصية 5 دقائق',
      click: () => { clickThroughUntil = Date.now() + 5 * 60000; setInteractive(false); }
    },
    { label: 'إخفاء الشخصية', click: hide },
    { type: 'separator' },
    { label: 'خروج', click: () => app.quit() }
  ]);
}

function openMenu() {
  if (!win) { return; }
  buildMenu().popup({ window: win });
}

function refreshTray() {
  if (!tray) { return; }
  const v = lastView || {};
  tray.setToolTip('Agent 009 · ' + (v.label || ''));
  tray.setContextMenu(Menu.buildFromTemplate([
    ...statusLines(),
    { type: 'separator' },
    { label: 'إظهار الشخصية', click: show, enabled: !!win && !win.isVisible() },
    { label: 'إخفاء الشخصية', click: hide, enabled: !!win && win.isVisible() },
    { label: 'تفعيل النقر على الشخصية', click: () => { clickThroughUntil = 0; }, enabled: Date.now() < clickThroughUntil },
    { label: 'فتح لوحة التحكم', click: () => shell.openExternal(PANEL_URL) },
    { type: 'separator' },
    { label: 'خروج', click: () => app.quit() }
  ]));
}

function createTray() {
  tray = new Tray(nativeImage.createFromBuffer(iconPng(32)));
  tray.on('double-click', () => { if (win && win.isVisible()) { hide(); } else { show(); } });
  refreshTray();
}

// ---------- agent state ----------

function onView(view) {
  const wasSuccess = lastView && lastView.anim === 'SUCCESS';
  lastView = view;
  if (DEBUG) {
    console.log('[state] ' + JSON.stringify({ anim: view.anim, connected: view.connected, task: view.task && view.task.id, activity: view.task && view.task.activity, others: view.otherTasks }));
  }
  if (view.anim === 'SUCCESS' && !wasSuccess && settings.notifySuccess && Notification.isSupported()) {
    new Notification({ title: 'Agent 009', body: view.message || 'تمّت المهمة بنجاح' }).show();
  }
  refreshTray();
  send();
}

function startAgent() {
  controller = new CompanionStateController({ successMs: 2600, errorMs: 5000 });
  controller.onChange(onView);
  lastView = controller.view();

  if (DEMO) {
    controller.setConnection(true);
    runDemo();
  } else {
    source = new AgentEventSource({
      root: AGENT_ROOT,
      onEvent: e => controller.handle(e),
      onConnection: ok => controller.setConnection(ok)
    });
    source.start();
  }
  tickTimer = setInterval(() => controller.tick(), 1000);
}

// A scripted tour of the states, for previewing the character. Never used with real agent data.
function runDemo() {
  const steps = [
    [1500, { type: 'task.started', taskId: 'demo' }],
    [4000, { type: 'agent.status', taskId: 'demo', state: 'working', activity: 'Bash' }],
    [4000, { type: 'agent.status', taskId: 'demo', state: 'working', activity: 'Edit' }],
    [4000, { type: 'task.waiting', taskId: 'demo', message: 'بانتظار نتيجة أداة' }],
    [4000, { type: 'agent.needs_input', taskId: 'demo', message: 'يحتاج موافقتك' }],
    [4000, { type: 'agent.status', taskId: 'demo', state: 'working', activity: 'Write' }],
    [3000, { type: 'task.completed', taskId: 'demo', message: 'تمّت المهمة التجريبية' }],
    [5000, { type: 'task.started', taskId: 'demo2' }],
    [2500, { type: 'task.failed', taskId: 'demo2', message: 'فشل تجريبي' }]
  ];
  let delay = 0;
  steps.forEach(([wait, e]) => {
    delay += wait;
    setTimeout(() => controller.handle(Object.assign({ timestamp: Date.now() }, e)), delay);
  });
  // Finally, a short idle: the character walks, then falls asleep, so every state gets shown.
  setTimeout(() => controller.setSleepAfter(4000), delay + 500);
}

// ---------- IPC (every message is checked: sender and value) ----------

function fromOurWindow(event) {
  return win && event.sender === win.webContents;
}

ipcMain.on('companion:interactive', (event, on) => {
  if (!fromOurWindow(event) || typeof on !== 'boolean') { return; }
  if (on !== interactive) { setInteractive(on); }
});

ipcMain.on('companion:drag', (event, phase) => {
  if (!fromOurWindow(event)) { return; }
  if (phase === 'start') { startDrag(); } else if (phase === 'end') { endDrag(); }
});

ipcMain.on('companion:menu', event => {
  if (fromOurWindow(event)) { openMenu(); }
});

ipcMain.on('companion:ready', event => {
  if (fromOurWindow(event)) { send(); }
});

ipcMain.on('companion:model-error', (event, message) => {
  if (!fromOurWindow(event) || typeof message !== 'string') { return; }
  modelError = message;
  console.log('[model] ' + message + ' (using the built-in character)');
});

// ---------- lifecycle ----------

app.on('second-instance', show);

// Lets the tones play without a click first: the companion is a local app that only plays its own tones.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

app.whenReady().then(() => {
  app.setAppUserModelId('agent-009-companion');
  settingsFile = path.join(app.getPath('userData'), 'companion-settings.json');
  settings = loadSettings(settingsFile);
  startAgent();
  createWindow();
  createTray();
  applySettings();
  startWalkLoop();
  screen.on('display-metrics-changed', onDisplayChange);
  screen.on('display-added', onDisplayChange);
  screen.on('display-removed', onDisplayChange);
  const edge = taskbarEdge(screen.getPrimaryDisplay().bounds, screen.getPrimaryDisplay().workArea);
  console.log('Agent 009 companion started. Agent root: ' + AGENT_ROOT + '. Taskbar edge: ' + edge + (DEMO ? '. Demo mode.' : '.'));
});

app.on('before-quit', () => {
  clearInterval(walkTimer);
  clearInterval(tickTimer);
  clearInterval(dragTimer);
  if (source) { source.stop(); }
});

app.on('window-all-closed', () => app.quit());

module.exports = { validateSettings };
