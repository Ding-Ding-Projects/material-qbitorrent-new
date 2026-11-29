// Narrow, typed bridge between the window and the main process.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const on = (channel) => (fn) => {
  const listener = (_e, payload) => fn(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('mqb', {
  info: invoke('app:info'),
  ready: invoke('renderer:ready'),
  settings: { get: invoke('settings:get'), set: invoke('settings:set') },
  magnet: { parse: invoke('magnet:parse'), register: invoke('magnet:register') },
  engine: { testQbt: invoke('engine:test-qbt'), restart: invoke('engine:restart') },
  torrents: {
    list: invoke('torrents:list'),
    addMagnet: invoke('torrents:add-magnet'),
    addFile: invoke('torrents:add-file'),
    pickFile: invoke('torrents:pick-file'),
    pickFolder: invoke('torrents:pick-folder'),
    pause: invoke('torrents:pause'),
    resume: invoke('torrents:resume'),
    remove: invoke('torrents:remove'),
    move: invoke('torrents:move'),
    details: invoke('torrents:details'),
    openFolder: invoke('torrents:open-folder'),
  },
  window: { control: invoke('window:control') },
  machines: Object.fromEntries(['list', 'tools', 'install', 'create', 'destroy', 'power', 'set-options', 'set-vpn', 'use', 'vpn-signin', 'vpn-callback', 'vpn-file', 'set-login', 'sign-in'].map((k) => [k.replace(/-(.)/g, (_, c) => c.toUpperCase()), invoke(`machines:${k}`)])),
  images: { list: invoke('images:list'), download: invoke('images:download'), remove: invoke('images:remove'), prefetch: invoke('images:prefetch'), addIso: invoke('images:add-iso') },
  feature: (id, action, ...args) => ipcRenderer.invoke('feature', id, action, args),
  share: (channel, args) => ipcRenderer.invoke('share', channel, args),
  call: (channel, ...args) => ipcRenderer.invoke('core', channel, args),
  createTorrent: invoke('torrents:create'),
  saveFile: invoke('file:save'),
  exportSettings: invoke('settings:export'),
  importSettings: invoke('settings:import'),
  pathForFile: (file) => webUtils.getPathForFile(file),
  onArrival: on('arrival'),
  onEngineEvent: on('engine:event'),
  onEngineStatus: on('engine:status'),
  onWindowState: on('window:state'),
});
