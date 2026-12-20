'use strict';
// The only API the character page gets. It cannot read files, run commands, or reach the agent:
// it receives the state to show, and sends four kinds of small, validated messages back.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companion', {
  // Receives { view, walking, direction, visible, paused, motion, size, modelUrl }.
  onUpdate(callback) {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('companion:update', handler);
    return () => ipcRenderer.removeListener('companion:update', handler);
  },
  // True while the pointer is over the character, so clicks reach it; false lets clicks pass through.
  setInteractive(on) {
    ipcRenderer.send('companion:interactive', on === true);
  },
  drag(phase) {
    ipcRenderer.send('companion:drag', phase === 'start' ? 'start' : 'end');
  },
  openMenu() {
    ipcRenderer.send('companion:menu');
  },
  ready() {
    ipcRenderer.send('companion:ready');
  },
  reportModelError(message) {
    ipcRenderer.send('companion:model-error', String(message || '').slice(0, 300));
  }
});
