const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('deployer', {
  source: () => ipcRenderer.invoke('source:info'),
  deploy: (o) => ipcRenderer.invoke('deploy', o),
  open: (u) => ipcRenderer.invoke('open', u),
  appliance: () => ipcRenderer.invoke('appliance:open'),
  window: (a) => ipcRenderer.invoke('window', a),
  onStep: (fn) => ipcRenderer.on('deploy:step', (_e, d) => fn(d)),
  onLog: (fn) => ipcRenderer.on('deploy:log', (_e, d) => fn(d)),
});
