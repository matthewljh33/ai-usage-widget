'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (cb) => {
    const handler = (_e, state) => cb(state);
    ipcRenderer.on('state', handler);
    return () => ipcRenderer.removeListener('state', handler);
  },
  onNotice: (cb) => {
    const handler = (_e, text) => cb(text);
    ipcRenderer.on('notice', handler);
    return () => ipcRenderer.removeListener('notice', handler);
  },
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  addAccount: (payload) => ipcRenderer.invoke('accounts:add', payload),
  updateAccount: (payload) => ipcRenderer.invoke('accounts:update', payload),
  removeAccount: (id) => ipcRenderer.invoke('accounts:remove', id),
  loginAccount: (id) => ipcRenderer.invoke('accounts:login', id),
  moveAccount: (payload) => ipcRenderer.invoke('accounts:move', payload),
  refresh: () => ipcRenderer.invoke('usage:refresh'),
  openSettings: () => ipcRenderer.invoke('settings:open'),
  openLogs: () => ipcRenderer.invoke('logs:open'),
  openUpdate: () => ipcRenderer.invoke('update:open'),
  resize: (size) => ipcRenderer.send('widget:resize', size),
  showMenu: () => ipcRenderer.send('widget:menu'),
  setExpanded: (v) => ipcRenderer.send('ui:expanded', v),
  onPlacement: (cb) => {
    const handler = (_e, p) => cb(p);
    ipcRenderer.on('widget:placement', handler);
    return () => ipcRenderer.removeListener('widget:placement', handler);
  }
});
