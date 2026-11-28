// One API for the window whether it runs inside the desktop app (preload
// bridge) or in a browser against the hosted server (HTTP + Server-Sent Events).

function httpBridge() {
  const call = (channel) => async (...args) => {
    const res = await fetch(`api/call/${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ args }),
    });
    if (res.status === 401) {
      location.href = 'login.html';
      throw new Error('Signed out');
    }
    const data = await res.json();
    if (data && data.__error) throw new Error(data.__error);
    return data;
  };
  const listeners = { arrival: [], 'engine:event': [], 'engine:status': [] };
  let es = null;
  const ensure = () => {
    if (es) return;
    es = new EventSource('api/events');
    for (const name of Object.keys(listeners)) {
      es.addEventListener(name, (e) => listeners[name].forEach((fn) => fn(JSON.parse(e.data))));
    }
  };
  const on = (name) => (fn) => {
    ensure();
    listeners[name].push(fn);
    return () => (listeners[name] = listeners[name].filter((f) => f !== fn));
  };
  return {
    hosted: true,
    info: call('app:info'),
    ready: call('renderer:ready'),
    settings: { get: call('settings:get'), set: call('settings:set') },
    magnet: { parse: call('magnet:parse'), register: async () => ({ ok: false, isMagnetHandler: false, hosted: true }) },
    engine: { testQbt: call('engine:test-qbt'), restart: call('engine:restart') },
    ftp: { status: call('ftp:status'), set: call('ftp:set') },
    vpn: Object.fromEntries(['status', 'login-url', 'login-callback', 'login-token', 'logout', 'connect', 'disconnect', 'set', 'allowlist', 'countries', 'cities', 'groups', 'app-killswitch', 'allowlist-port', 'defaults', 'meshnet-peers'].map((k) => [k.replace(/-(.)/g, (_, c) => c.toUpperCase()), call(`vpn:${k}`)])),
    torrents: {
      list: call('torrents:list'),
      addMagnet: call('torrents:add-magnet'),
      addFile: async ({ file, savePath, paused }) => {
        const buf = await file.arrayBuffer();
        const res = await fetch(`api/upload?paused=${paused ? 1 : 0}&savePath=${encodeURIComponent(savePath || '')}`, { method: 'POST', body: buf, credentials: 'same-origin' });
        return res.json();
      },
      pickFile: async () => [],
      pickFolder: async () => null,
      pause: call('torrents:pause'),
      resume: call('torrents:resume'),
      remove: call('torrents:remove'),
      details: call('torrents:details'),
      openFolder: async () => null,
    },
    window: { control: async () => ({}) },
    pathForFile: () => null,
    onArrival: on('arrival'),
    onEngineEvent: on('engine:event'),
    onEngineStatus: on('engine:status'),
    onWindowState: () => () => {},
    call: (channel, ...args) => call(channel)(...args),
    createTorrent: async () => ({ ok: false, hostedPath: true }),
    saveFile: async ({ name, base64, text, mime }) => {
      const blob = base64 ? new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: mime || 'application/octet-stream' }) : new Blob([text ?? ''], { type: mime || 'text/plain' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name || 'export'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return { ok: true, path: name };
    },
    exportSettings: call('settings:export'),
    importSettings: call('settings:import'),
    logout: () => fetch('api/logout', { method: 'POST' }).then(() => (location.href = 'login.html')),
  };
}

export const api = window.mqb ? { hosted: false, ...window.mqb, ftp: { status: async () => null, set: async () => null }, vpn: null } : httpBridge();
