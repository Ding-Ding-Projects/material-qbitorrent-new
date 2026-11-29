// In-browser demo of Material qBittorrent.
//
// The desktop window talks to its back end only through window.mqb (see
// desktop/src/main/preload.cjs). This file installs a simulated window.mqb
// before the real, unchanged window code loads, so every page works with no
// install and no network. Nothing is downloaded or uploaded: torrents, download
// machines, share links, Ollama, Minecraft and updates are all simulated here.
//
// Demo state is kept in localStorage under "mqb.demo.*". "Reset demo" in the
// banner clears it, together with the window's own "mqb.*" preferences.
(function () {
  'use strict';

  const D = window.__MQB_DEMO_DATA;
  const me = document.currentScript;
  const VERSION = (me && me.dataset.version) || '0.0.0';
  const BUILT = (me && me.dataset.built) || null;
  const KB = 1024; const MB = 1048576; const GB = 1073741824;
  const PREFIX = 'mqb.demo.';
  const SAVE_PATH = 'C:\\Users\\you\\Downloads\\Material qBittorrent';
  const DATA_DIR = 'C:\\Users\\you\\AppData\\Roaming\\Material qBittorrent';

  // ---------- small helpers ----------
  const now = () => Date.now();
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = (a, b) => Math.floor(rnd(a, b + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const enc = encodeURIComponent;
  const latency = () => sleep(rint(12, 45));
  const isId = (x) => typeof x === 'string' && /^[a-f0-9]{40,64}$/i.test(x);
  const ids = (x) => (Array.isArray(x) ? x : [x]).filter(isId);
  const kbText = (v) => (v > 0 ? `${Math.round(v / KB)} KB/s` : 'unlimited');
  const randHex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(Math.ceil(n / 2))), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, n);

  /** A stable 40-character hex "info hash" for a name. */
  function hashOf(text) {
    let out = ''; let h = 0x811c9dc5;
    for (let r = 0; r < 5; r++) {
      for (const c of `${text}#${r}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
      out += h.toString(16).padStart(8, '0');
    }
    return out;
  }
  const magnetFor = (name, hash, size) => `magnet:?xt=urn:btih:${hash}&dn=${enc(name)}${size ? `&xl=${Math.round(size)}` : ''}${D.trackers.map((t) => `&tr=${enc(t)}`).join('')}`;

  function base32Hex(text) {
    let bits = '';
    for (const ch of text.toUpperCase()) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch).toString(2).padStart(5, '0');
    let hex = '';
    for (let i = 0; i + 4 <= bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  }
  function parseMagnetLite(raw) {
    const text = String(raw || '').trim();
    if (/^[a-f0-9]{40}$/i.test(text)) return parseMagnetLite(`magnet:?xt=urn:btih:${text}`);
    if (!/^magnet:\?/i.test(text)) return { ok: false, error: 'A magnet link starts with "magnet:?".' };
    const out = { ok: true, uri: text, infoHash: null, name: null, length: null, trackers: [], webSeeds: [] };
    for (const part of text.slice(text.indexOf('?') + 1).split('&')) {
      const i = part.indexOf('='); if (i < 0) continue;
      const k = part.slice(0, i).toLowerCase().replace(/\.\d+$/, '');
      let v = part.slice(i + 1); try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch { /* keep raw */ }
      if (k === 'xt') { const m = /^urn:btih:([a-f0-9]{40}|[a-z2-7]{32})$/i.exec(v); if (m) out.infoHash = m[1].length === 40 ? m[1].toLowerCase() : base32Hex(m[1]); }
      else if (k === 'dn') out.name = v;
      else if (k === 'xl' && +v > 0) out.length = +v;
      else if (k === 'tr' && v) out.trackers.push(v);
      else if ((k === 'ws' || k === 'as') && v) out.webSeeds.push(v);
    }
    if (!out.infoHash) return { ok: false, error: 'The magnet link has no info hash (xt=urn:btih:…).' };
    return out;
  }

  // ---------- persistence ----------
  const store = {
    get(k, def) { try { const v = localStorage.getItem(PREFIX + k); return v == null ? def : JSON.parse(v); } catch { return def; } },
    set(k, v) { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch { /* storage full or off: the demo still runs */ } },
  };
  let resetting = false;
  let dirty = false;
  const touch = () => { dirty = true; };
  function save() { if (resetting || !dirty) return; dirty = false; store.set('state', S); }
  setInterval(save, 2000);
  addEventListener('pagehide', () => { dirty = true; save(); });

  // ---------- events to the window ----------
  const listeners = { arrival: [], 'engine:event': [], 'engine:status': [], 'window:state': [] };
  const on = (ch) => (fn) => { listeners[ch].push(fn); return () => { listeners[ch] = listeners[ch].filter((f) => f !== fn); }; };
  const send = (ch, payload) => setTimeout(() => { for (const fn of [...listeners[ch]]) { try { fn(clone(payload)); } catch (e) { console.warn('demo listener', e); } } }, 0);
  const event = (payload) => send('engine:event', payload);

  /** Short demo notes in the banner, for things a browser cannot do (open folders, windows…). */
  let noteTimer = null;
  function demoNote(text) {
    const el = document.getElementById('mqb-demo-note');
    if (!el) return;
    el.textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { el.textContent = ''; }, 7000);
  }
  function download(name, bytesOrText, mime) {
    const blob = new Blob([bytesOrText], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name || 'export'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- fresh demo state ----------
  const SETTINGS_DEFAULTS = () => ({
    firstRunDone: true, onboarded: true,
    engine: 'qbittorrent', savePath: SAVE_PATH,
    qbt: { url: 'http://127.0.0.1:8080', username: 'admin', hasPassword: true },
    limits: { dl: -1, up: -1 },
    appearance: { accent: '#7C5CFF', theme: 'dark', motion: 'system', density: 'comfortable' },
    addPaused: false, confirmDelete: true, notifications: true, magnetHandler: true, preventSleep: true,
    startWithSystem: false, startMode: 'normal', minimizeToTray: true, confirmQuit: true, crashRecovery: true, trayHintShown: true,
    machines: { mode: 'per-download', os: 'ubuntu', provider: 'virtualbox', disposable: true, nordvpn: false, prefetch: true },
    machineVpn: { country: '', hasToken: false, hasService: false },
  });
  const AUTO_DEFAULTS = () => ({
    maxRatio: 0, maxSeedMinutes: 0, limitAction: 'pause', maxActiveDownloads: 0,
    altLimits: { dl: 512 * KB, up: 128 * KB }, altEnabled: false,
    schedule: { enabled: false, from: '08:00', to: '23:00', days: [1, 2, 3, 4, 5] }, watchDir: '',
    rss: { refreshMinutes: 30, autoDownload: true, feeds: D.rssFeeds.map((f) => ({ url: f.url, name: f.name, enabled: true })), rules: clone(D.rssRules) },
    goals: {}, seeding: false, stoppedBySeedOff: [],
    vpnRotation: { enabled: false, everyGb: 2, everyMinutes: 0, sameCountry: true },
    speedRules: [
      { name: 'Big downloads', enabled: true, when: { type: 'size', minGb: 4 }, dlKb: 8000, upKb: 1000 },
      { name: 'Evenings', enabled: false, when: { type: 'schedule', from: '18:00', to: '23:00', days: [0, 1, 2, 3, 4, 5, 6] }, dlKb: 3000, upKb: 500 },
      { name: 'Gaming time', enabled: true, when: { type: 'process', names: 'starfall.exe', steam: true }, dlKb: 500, upKb: 100 },
    ],
    homeAssistant: { url: '', connected: false },
    defaultGoal: null,
  });

  function filesFor(name, size) {
    const base = name.replace(/[\\/:*?"<>|]/g, '').trim() || 'download';
    if (/\biso\b|linux|\bos\b|netinstall|server|desktop/i.test(name)) return [[`${base.toLowerCase().replace(/\s+/g, '-')}.iso`, size - 1300], ['SHA256SUMS', 420], ['SHA256SUMS.sig', 880]];
    if (/flac|mp3|album|\bcc\b|creative commons|cc0/i.test(name)) {
      const ext = /flac/i.test(name) ? 'flac' : 'mp3';
      const n = 6; const cover = Math.round(1.8 * MB); const each = Math.max(1, Math.round((size - cover) / n));
      return [...Array.from({ length: n }, (_, i) => [`${base}/${String(i + 1).padStart(2, '0')} - Track ${i + 1}.${ext}`, each]), [`${base}/cover.jpg`, cover]];
    }
    if (/\(19\d\d\)|\d{3,4}p|film|movie/i.test(name)) return [[`${base}/${base}.mkv`, size - 90 * KB], [`${base}/English subtitles.srt`, 60 * KB], [`${base}/About this film.txt`, 30 * KB]];
    return [[`${base}/${base}.zip`, size - 4 * KB], [`${base}/README.txt`, 4 * KB]];
  }
  const sizeGuess = (name) => (/\biso\b|linux|netinstall/i.test(name) ? rnd(1.2, 4.6) * GB : /flac/i.test(name) ? rnd(180, 420) * MB : /mp3/i.test(name) ? rnd(60, 140) * MB : /\(19\d\d\)|\d{3,4}p/i.test(name) ? rnd(0.9, 3.4) * GB : rnd(0.2, 1.8) * GB);

  function makeTorrent({ name, size, files, state = 'metadata', progress = 0, speed, category = '', tags = [], peers = 20, seeds = 50, addedOn = now(), error = null, comment = '', ratio = 0, hash, savePath = SAVE_PATH, trackers = D.trackers, limits = { dl: -1, up: -1 } }) {
    const id = hash || hashOf(name);
    const list = (files || filesFor(name, size || sizeGuess(name))).map(([fname, fsize], index) => ({ index, name: fname, size: Math.round(fsize), done: 0, priority: 1 }));
    const total = list.reduce((a, f) => a + f.size, 0);
    let left = total * progress;
    for (const f of list) { const take = Math.min(f.size, left); f.done = take; left -= take; }
    const downloaded = total * progress;
    return {
      id, name, files: state === 'metadata' ? [] : list, pendingFiles: state === 'metadata' ? list : null,
      state, progress, dl: 0, up: 0, downloaded, uploaded: downloaded * ratio, peers: state === 'downloading' ? peers : 0, peerBase: peers, seeds,
      addedOn, savePath, category, tags: [...tags], magnet: magnetFor(name, id, total), sequential: false, limits: { ...limits }, error, comment,
      pieceLength: total > 2 * GB ? 4 * MB : total > 256 * MB ? 1 * MB : 256 * KB, baseSpeed: speed || rnd(2, 7) * MB, wob: 1,
      trackers: trackers.map((url) => ({ url, status: state === 'error' ? 'Not contacted yet' : 'Working' })),
      metaUntil: state === 'metadata' ? now() + rint(2500, 4500) : 0, checkUntil: 0, machine: null, waiting: false, created: false,
    };
  }

  function rssItem(title, size, ageMin) {
    const id = hashOf(title);
    return { id, title, link: magnetFor(title, id, size), date: new Date(now() - ageMin * 60000).toUTCString(), size: Math.round(size) };
  }

  function fresh() {
    const t0 = now();
    const torrents = D.torrents.map((x) => makeTorrent({ ...x, size: undefined, addedOn: t0 - x.ageHours * 3600000, speed: x.speed }));
    const auto = AUTO_DEFAULTS();
    const pine = torrents.find((t) => /^Pinebrook/.test(t.name));
    if (pine) auto.goals[pine.id] = { type: 'percent', value: 80 };
    const rssState = {};
    D.rssFeeds.forEach((f, i) => { rssState[f.url] = { title: f.name, items: f.items.map(([title, size], j) => rssItem(title, size, 90 + i * 37 + j * 211)), at: t0 - 6 * 60000, error: null }; });
    const log = [
      ['info', 'Automation started', 9], ['info', 'Speed limits now ↓ 7813 KB/s ↑ 977 KB/s because of: Big downloads', 8.8],
      ['info', `${D.torrents[2].name}: finished, seeding is off so it stopped`, 8.5], ['info', `RSS ${D.rssFeeds[0].name}: 6 items`, 6],
      ['info', `${D.torrents[5].name}: waiting in the queue`, 5.5], ['error', `${D.torrents[7].name}: ${D.torrents[7].error}`, 4],
      ['warn', `${D.torrents[6].name}: no peers found yet, still looking`, 2],
    ].map(([level, message, min]) => ({ at: new Date(t0 - min * 60000).toISOString(), level, message }));
    return {
      v: 1, createdAt: t0, settings: SETTINGS_DEFAULTS(), auto, torrents, rss: { state: rssState, seen: Object.values(rssState).flatMap((s) => s.items.map((i) => i.id)), bonusAdded: false }, log,
      machines: [], images: { [`${BOXES.ubuntu}@virtualbox`]: { at: new Date(t0 - 3 * 86400000).toISOString() } },
      tools: { multipass: false, vagrant: true, virtualbox: true, vmware: false, hyperv: false, sandbox: false, autoInstall: 'winget' },
      cloudflared: false, shares: [],
      authenticator: [{ id: 'sample-account', issuer: D.authenticator.issuer, label: D.authenticator.label, secret: D.authenticator.secret, digits: 6, period: 30, algorithm: 'SHA1', internal: false }],
      ollama: clone(D.ollamaModels), minecraft: [], extensions: {}, disks: [{ number: 3, name: 'Msft Virtual Disk', path: 'D:\\Disks\\media-cache.vhdx', size: 64 * GB }],
      plugins: [{ name: 'archive_demo', fullName: 'Open Archive (demo)', enabled: true, url: 'https://archive.example.org' }, { name: 'commons_demo', fullName: 'Commons Music (demo)', enabled: true, url: 'https://music.example.com' }],
      dht: 342, stoppedNotes: true,
    };
  }

  const BOXES = { ubuntu: 'bento/ubuntu-24.04', windows: 'gusztavvargadr/windows-11' };
  const UBUNTU_IMG = { id: 'ubuntu-24.04-cloud', name: 'Ubuntu 24.04 LTS cloud image', size: 597 * MB };
  const UBUNTU_ISO = { id: 'ubuntu-24.04-server-iso', name: 'Ubuntu 24.04 LTS server installer (ISO)', size: 3.8 * GB };

  let S = store.get('state', null);
  if (!S || S.v !== 1 || !Array.isArray(S.torrents)) { S = fresh(); dirty = true; }
  // Work that cannot survive a reload (timers, open jobs) restarts in a calm state.
  for (const m of S.machines) if (m.state === 'working') { m.state = 'failed'; m.message = 'The demo page was reloaded while this download machine was being set up. Delete it and create a new one.'; }
  for (const t of S.torrents) { t.dl = 0; t.up = 0; if (t.state === 'checking') { t.state = t.progress >= 1 ? 'completed' : 'paused'; } }
  // A queued sample waits for a free slot for a while after the page opens, then starts from the queue.
  for (const t of S.torrents) if (t.state === 'queued' && !t.waiting) t.holdUntil = now() + 75000;
  S.shares = (S.shares || []).filter((s) => !s.expiresAt || s.expiresAt > now());

  // ---------- engine (simulated torrents) ----------
  const engineKind = () => S.settings.engine;
  const engineInfo = () => ({ ok: true, kind: engineKind(), name: engineKind() === 'machines' ? 'Download machines' : engineKind() === 'builtin' ? 'Built-in engine (demo)' : 'qBittorrent (demo)', version: engineKind() === 'machines' ? `${S.machines.length} machine(s)` : engineKind() === 'builtin' ? 'webtorrent (simulated)' : 'v5.0.2 (simulated)' });
  const findT = (id) => S.torrents.find((t) => t.id === id);
  const wanted = (t) => t.files.filter((f) => f.priority > 0);
  function progressOf(t) {
    if (!t.files.length) return t.progress || 0;
    const w = wanted(t); const size = w.reduce((a, f) => a + f.size, 0);
    return size ? Math.min(1, w.reduce((a, f) => a + f.done, 0) / size) : 1;
  }
  const sizeOf = (t) => (t.files.length ? wanted(t).reduce((a, f) => a + f.size, 0) : (t.pendingFiles || []).reduce((a, f) => a + f.size, 0) * 0);
  let applied = { dl: -1, up: -1 };

  function publicTorrent(t) {
    const size = sizeOf(t); const p = t.progress;
    const remaining = Math.max(0, size * (1 - p));
    return {
      id: t.id, name: t.name, size, progress: p, state: t.state, dlspeed: Math.round(t.dl), upspeed: Math.round(t.up),
      eta: t.state === 'downloading' && t.dl > 0 ? Math.round(remaining / t.dl) : null, ratio: t.downloaded ? t.uploaded / t.downloaded : 0,
      peers: t.peers, downloaded: Math.round(t.downloaded), uploaded: Math.round(t.uploaded), savePath: t.savePath, addedOn: t.addedOn,
      category: t.category || '', tags: t.tags || [], magnet: t.magnet, error: t.error || null, sequential: !!t.sequential,
      dlLimit: t.limits?.dl > 0 ? t.limits.dl : -1, upLimit: t.limits?.up > 0 ? t.limits.up : -1, machine: t.machine || undefined,
    };
  }
  function stats() {
    const dl = S.torrents.reduce((a, t) => a + t.dl, 0); const up = S.torrents.reduce((a, t) => a + t.up, 0);
    return { dl: Math.round(dl), up: Math.round(up), dhtNodes: Math.round(S.dht), limits: { ...applied } };
  }

  function setPaused(t) {
    if (t.state === 'error' && t.progress < 1) { t.state = 'paused'; return; }
    t.state = t.progress >= 1 ? 'completed' : 'paused'; t.dl = 0; t.up = 0; t.peers = 0;
  }
  function setRunning(t) {
    if (t.waiting) { t.state = 'queued'; return; }
    if (t.error) { t.error = null; }
    if (!t.files.length && t.pendingFiles) { t.state = 'metadata'; t.metaUntil = now() + rint(2000, 4000); return; }
    t.state = t.progress >= 1 ? 'seeding' : (t.seeds > 0 ? 'downloading' : 'stalled');
  }

  function addTorrentRecord(t, { paused = false } = {}) {
    if (S.torrents.some((x) => x.id === t.id)) throw new Error('This torrent is already in your list.');
    if (paused) t.state = 'paused';
    S.torrents.push(t); touch();
    if (engineKind() === 'machines') attachToMachine(t);
    note('info', `Added: ${t.name}`);
    event({ type: 'added', id: t.id, name: t.name, size: sizeOf(t) || undefined });
    return { id: t.id };
  }

  function addFromMagnet(uri, opts = {}) {
    const m = parseMagnetLite(uri);
    if (!m.ok) throw new Error(m.error);
    const name = m.name || `Torrent ${m.infoHash.slice(0, 8)}`;
    const t = makeTorrent({ name, size: m.length || sizeGuess(name), hash: m.infoHash, category: opts.category || '', savePath: opts.savePath || S.settings.savePath, limits: opts.limits || { dl: -1, up: -1 }, trackers: m.trackers.length ? m.trackers : D.trackers, peers: rint(12, 60), seeds: rint(20, 400) });
    if (!m.name) t.unnamed = true;
    t.magnet = uri;
    return addTorrentRecord(t, { paused: opts.paused ?? S.settings.addPaused });
  }
  function addFromFileName(fileName, opts = {}) {
    const base = String(fileName || 'download.torrent').split(/[\\/]/).pop().replace(/\.torrent$/i, '').replace(/[._]+/g, ' ').trim() || 'Download';
    const name = base.replace(/\b\w/g, (c) => c.toUpperCase());
    const hash = hashOf(`${name}:${now()}`);
    const t = makeTorrent({ name, size: sizeGuess(name), hash, savePath: opts.savePath || S.settings.savePath, peers: rint(12, 50), seeds: rint(20, 300) });
    t.metaUntil = now() + 800; // a .torrent file already holds the metadata
    return addTorrentRecord(t, { paused: opts.paused ?? S.settings.addPaused });
  }
  function addFromLink(link, opts = {}) {
    if (/^magnet:/i.test(link)) return addFromMagnet(link, opts);
    if (!/^https?:\/\//i.test(link)) throw new Error('Use a magnet link or an http(s) link to a .torrent file.');
    let file = 'download.torrent'; try { file = decodeURIComponent(new URL(link).pathname.split('/').pop() || file); } catch { /* keep default */ }
    return addFromFileName(file, opts);
  }

  // One simulated second of BitTorrent.
  let lastTick = now();
  function engineTick() {
    const t1 = now(); const dt = clamp((t1 - lastTick) / 1000, 0.2, 3); lastTick = t1;
    // Metadata, checking and queued-for-machine states.
    for (const t of S.torrents) {
      if (t.state === 'metadata' && t1 >= t.metaUntil) {
        if (t.pendingFiles) { t.files = t.pendingFiles; t.pendingFiles = null; }
        if (t.unnamed) { t.unnamed = false; }
        t.state = 'downloading'; t.peers = t.peerBase; touch();
        event({ type: 'metadata', id: t.id, name: t.name });
        event({ type: 'started', id: t.id, name: t.name, size: sizeOf(t) });
      }
      if (t.state === 'checking' && t1 >= t.checkUntil) {
        t.error = null; touch();
        if (t.resumeAfterCheck) { t.resumeAfterCheck = false; setRunning(t); } else setPaused(t);
        note('info', `${t.name}: recheck finished, ${Math.floor(t.progress * 1000) / 10}% verified`);
      }
    }
    // Raw speeds.
    for (const t of S.torrents) {
      t.wob = clamp(t.wob * 0.7 + rnd(0.55, 1.45) * 0.3, 0.5, 1.6);
      if (t.state === 'downloading') {
        let dl = t.baseSpeed * t.wob;
        if (t.limits.dl > 0) dl = Math.min(dl, t.limits.dl);
        t.dl = dl; t.up = Math.min(dl * rnd(0.08, 0.22), t.limits.up > 0 ? t.limits.up : Infinity);
        if (Math.random() < 0.3) t.peers = clamp(t.peers + rint(-2, 2), 3, t.peerBase + 12);
      } else if (t.state === 'seeding') {
        t.dl = 0; t.up = Math.min(rnd(0.3, 1.6) * MB * t.wob, t.limits.up > 0 ? t.limits.up : Infinity);
        if (Math.random() < 0.3) t.peers = clamp(t.peers + rint(-1, 1), 1, 18);
      } else if (t.state === 'stalled') { t.dl = 0; t.up = 0; t.peers = 0; }
      else { t.dl = 0; t.up = 0; if (t.state !== 'metadata') t.peers = 0; }
    }
    // Global caps: smart speed limits, alternative limits and the overall limit. The lowest cap wins.
    const sumDl = S.torrents.reduce((a, t) => a + t.dl, 0); const sumUp = S.torrents.reduce((a, t) => a + t.up, 0);
    if (applied.dl > 0 && sumDl > applied.dl) for (const t of S.torrents) t.dl *= applied.dl / sumDl;
    if (applied.up > 0 && sumUp > applied.up) for (const t of S.torrents) t.up *= applied.up / sumUp;
    // Move bytes.
    for (const t of S.torrents) {
      if (t.up > 0) t.uploaded += t.up * dt;
      if (t.state !== 'downloading' || t.dl <= 0) continue;
      let bytes = t.dl * dt;
      const open = wanted(t).filter((f) => f.done < f.size);
      if (t.sequential) {
        for (const f of open) { const take = Math.min(bytes, f.size - f.done); f.done += take; bytes -= take; if (bytes <= 0) break; }
      } else {
        const rest = open.reduce((a, f) => a + (f.size - f.done), 0) || 1;
        for (const f of open) f.done = Math.min(f.size, f.done + (bytes * (f.size - f.done)) / rest);
      }
      t.downloaded += t.dl * dt;
      t.progress = progressOf(t); touch();
      if (t.progress >= 1) finished(t);
    }
    for (const t of S.torrents) if (t.state !== 'downloading') t.progress = progressOf(t);
    const busy = S.torrents.some((t) => t.state === 'downloading' || t.state === 'seeding');
    S.dht = clamp(S.dht + (busy ? rnd(-6, 7) : rnd(-3, 1)), 180, 520);
  }

  function finished(t) {
    t.progress = 1; t.state = 'seeding'; t.dl = 0; t.peers = rint(1, 6); touch();
    for (const f of wanted(t)) f.done = f.size;
    note('info', `${t.name}: download finished`);
    event({ type: 'finished', id: t.id, name: t.name });
    if (t.machine) machineCopyOut(t);
  }

  // ---------- automation (mirrors desktop/src/core/automation.mjs) ----------
  const DEMO_PROCESSES = ['C:\\Windows\\explorer.exe', 'C:\\Program Files\\Mozilla Firefox\\firefox.exe', 'C:\\Program Files (x86)\\Steam\\steam.exe', 'C:\\Program Files\\Material qBittorrent\\Material qBittorrent.exe'];
  const HA_ENTITIES = { 'person.alex': ['home', 'Alex'], 'person.brother': ['home', 'Brother'], 'person.sam': ['not_home', 'Sam'], 'switch.gaming_pc': ['on', 'Gaming PC'], 'input_boolean.movie_night': ['off', 'Movie night'], 'media_player.living_room': ['playing', 'Living room TV'] };
  const minutesOf = (hhmm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? +m[1] * 60 + +m[2] : null; };
  function scheduleActive(s, d = new Date()) {
    if (!s?.enabled || !s.days?.includes(d.getDay())) return false;
    const from = minutesOf(s.from); const to = minutesOf(s.to); if (from == null || to == null) return false;
    const cur = d.getHours() * 60 + d.getMinutes();
    return from <= to ? cur >= from && cur < to : cur >= from || cur < to;
  }
  function vpnOn() { return S.machines.some((m) => m.nordvpn && m.vpnState === 'connected'); }
  function ruleActive(rule, list) {
    if (!rule?.enabled) return false;
    const w = rule.when || {};
    switch (w.type) {
      case 'schedule': return scheduleActive({ enabled: true, from: w.from, to: w.to, days: w.days || [0, 1, 2, 3, 4, 5, 6] });
      case 'size': { const min = (+w.minGb || 0) * GB; return list.some((t) => t.progress < 1 && !['paused', 'completed', 'error', 'queued'].includes(t.state) && sizeOf(t) >= min); }
      case 'process': {
        const names = String(w.names || '').split(/[,\n]/).map((x) => x.trim().toLowerCase()).filter(Boolean);
        return DEMO_PROCESSES.some((p) => { const lp = p.toLowerCase(); if (w.steam && /steamapps[\\/]common[\\/]/i.test(p)) return true; return names.some((n) => lp.endsWith(n) || lp.includes(`\\${n}`) || lp === n); });
      }
      case 'vpn': return w.state === 'on' ? vpnOn() : !vpnOn();
      case 'homeassistant': {
        if (!S.auto.homeAssistant.connected) return false;
        const st = HA_ENTITIES[w.entity]; if (!st) return false;
        const want = String(w.value ?? '').trim().toLowerCase(); const got = st[0].toLowerCase();
        return w.op === 'not' ? got !== want : got === want;
      }
      default: return false;
    }
  }
  function combineLimits(base, caps) {
    const pickMin = (k) => { const vals = [base?.[k], ...caps.map((c) => c?.[k])].map((v) => +v).filter((v) => v > 0); return vals.length ? Math.min(...vals) : -1; };
    return { dl: pickMin('dl'), up: pickMin('up') };
  }
  let appliedKey = null; let altApplied = null; let activeRules = [];
  const seedStart = new Map();
  const queuedByApp = new Set();

  function note(level, message) {
    const entry = { at: new Date().toISOString(), level, message };
    S.log.push(entry); if (S.log.length > 1000) S.log.shift(); touch();
    event({ type: 'log', ...entry });
  }

  function autoTick() {
    const c = S.auto;
    const list = S.torrents;
    const alt = c.altEnabled || scheduleActive(c.schedule);
    const active = (c.speedRules || []).filter((r) => ruleActive(r, list));
    const base = S.settings.limits || { dl: -1, up: -1 };
    const caps = [...(alt ? [c.altLimits] : []), ...active.map((r) => ({ dl: (+r.dlKb || 0) * KB, up: (+r.upKb || 0) * KB }))];
    const want = combineLimits(base, caps);
    const key = JSON.stringify(want);
    const names = active.map((r) => r.name).join(', ');
    if (key !== appliedKey) {
      applied = want; appliedKey = key;
      note('info', `Speed limits now ↓ ${kbText(want.dl)} ↑ ${kbText(want.up)}${alt ? ' (alternative limits)' : ''}${names ? ` because of: ${names}` : ''}`);
      event({ type: 'speed-limits', limits: want, rules: active.map((r) => r.name), alt });
    }
    if (alt !== altApplied) { altApplied = alt; event({ type: 'alt-limits', on: alt }); }
    activeRules = active.map((r) => r.name);

    // Seeding off: finished torrents stop instead of uploading.
    if (!c.seeding) {
      const done = list.filter((t) => t.progress >= 1 && t.state === 'seeding' && !t.created);
      for (const t of done) { setPaused(t); note('info', `${t.name}: finished, seeding is off so it stopped`); }
      if (done.length) { c.stoppedBySeedOff = [...new Set([...c.stoppedBySeedOff, ...done.map((t) => t.id)])]; touch(); }
    }

    // Download goals: pause at the goal, keep the data, finish later on Resume.
    for (const [id, g] of Object.entries(c.goals || {})) {
      const t = findT(id);
      if (!t) continue;
      if (t.progress >= 1) { delete c.goals[id]; touch(); continue; }
      if (g.reached) {
        if (!['paused', 'error'].includes(t.state)) { delete c.goals[id]; touch(); note('info', `${t.name}: resumed after its goal, finishing the rest`); }
        continue;
      }
      const reached = g.type === 'percent' ? t.progress * 100 >= g.value : t.progress * sizeOf(t) >= g.value;
      if (reached && t.files.length) {
        setPaused(t); g.reached = true; g.at = new Date().toISOString(); touch();
        const what = g.type === 'percent' ? `${g.value}%` : `${(g.value / GB).toFixed(g.value % GB ? 1 : 0)} GB`;
        note('info', `${t.name}: reached its goal of ${what}, paused. Resume to finish the rest.`);
        event({ type: 'goal-reached', id, name: t.name, goal: what });
      }
    }

    // Share limits.
    for (const t of list) {
      if (t.progress < 1 || t.state !== 'seeding') { seedStart.delete(t.id); continue; }
      if (!seedStart.has(t.id)) seedStart.set(t.id, now());
      const ratio = t.downloaded ? t.uploaded / t.downloaded : 0;
      const ratioHit = c.maxRatio > 0 && ratio >= c.maxRatio;
      const timeHit = c.maxSeedMinutes > 0 && now() - seedStart.get(t.id) >= c.maxSeedMinutes * 60000;
      if (ratioHit || timeHit) {
        if (c.limitAction === 'remove') S.torrents = S.torrents.filter((x) => x !== t); else setPaused(t);
        seedStart.delete(t.id); touch();
        note('info', `${t.name}: share limit reached (${ratioHit ? `ratio ${ratio.toFixed(2)}` : `${c.maxSeedMinutes} min seeding`}), ${c.limitAction === 'remove' ? 'removed' : 'paused'}`);
        event({ type: 'share-limit', id: t.id, name: t.name });
      }
    }

    // Download queue.
    const max = c.maxActiveDownloads;
    const running = S.torrents.filter((t) => t.progress < 1 && ['downloading', 'stalled', 'metadata', 'checking'].includes(t.state) && !t.machine);
    const queued = S.torrents.filter((t) => t.state === 'queued' && !t.waiting && !(t.holdUntil > now())).sort((a, b) => a.addedOn - b.addedOn);
    if (max > 0 && running.length > max) {
      const extra = [...running].sort((a, b) => b.addedOn - a.addedOn).slice(0, running.length - max);
      for (const t of extra) { t.state = 'queued'; t.dl = 0; t.up = 0; t.peers = 0; queuedByApp.add(t.id); }
      note('info', `Queued ${extra.length} torrent(s): at most ${max} download at once`); touch();
    } else if (queued.length) {
      const free = max > 0 ? max - running.length : Infinity;
      for (const t of queued.slice(0, Math.max(0, free))) { queuedByApp.delete(t.id); setRunning(t); note('info', `${t.name}: started from the queue`); touch(); }
    }

    // NordVPN rotation inside download machines.
    const r = c.vpnRotation;
    if (r.enabled) {
      for (const m of S.machines.filter((x) => x.nordvpn && x.vpnState === 'connected' && x.state === 'ready')) {
        const st = rot.get(m.id) || { bytes: 0, since: now(), last: new Map(), busy: false };
        for (const t of S.torrents.filter((x) => x.machine === m.id)) { const prev = st.last.get(t.id); if (prev != null && t.downloaded > prev) st.bytes += t.downloaded - prev; st.last.set(t.id, t.downloaded); }
        rot.set(m.id, st);
        const byBytes = r.everyGb > 0 && st.bytes >= r.everyGb * GB;
        const byTime = r.everyMinutes > 0 && now() - st.since >= r.everyMinutes * 60000;
        if ((byBytes || byTime) && !st.busy) {
          st.busy = true; event({ type: 'vpn-rotating', key: m.id });
          rotateVpn(m).then((res) => { st.bytes = 0; st.since = now(); st.busy = false; note('info', `NordVPN changed server in ${m.id}: ${res.server} (${res.ip})`); event({ type: 'vpn-rotated', key: m.id, ...res }); });
        }
      }
    }
  }
  const rot = new Map();
  const SERVERS = ['Netherlands #1047', 'Canada #1872', 'Switzerland #318', 'Sweden #562', 'Germany #1123', 'Japan #614', 'Norway #205', 'Belgium #331'];
  async function rotateVpn(m) {
    await sleep(2200);
    const previous = m.vpnServer || pick(SERVERS);
    let server = pick(SERVERS); while (server === previous) server = pick(SERVERS);
    m.vpnServer = server; touch();
    return { ok: true, server: `${server} (demo)`, ip: `203.0.113.${rint(10, 250)}`, previous };
  }

  // ---------- RSS and search ----------
  function rssRefreshAll(force) {
    const c = S.auto.rss;
    for (const f of c.feeds.filter((x) => x.enabled !== false)) {
      const st = S.rss.state[f.url];
      if (!force && st && now() - st.at < c.refreshMinutes * 60000) continue;
      rssRefreshFeed(f);
    }
  }
  function rssRefreshFeed(feed) {
    let st = S.rss.state[feed.url];
    if (!st) {
      let host = 'example.org'; try { host = new URL(feed.url).hostname; } catch { /* keep */ }
      const items = [...D.searchCatalog].sort(() => Math.random() - 0.5).slice(0, 6).map(([title, size], j) => rssItem(title, size, 30 + j * 95));
      st = S.rss.state[feed.url] = { title: `Feed from ${host}`, items, at: now(), error: null };
    }
    if (feed.url === D.rssFeeds[0].url && !S.rss.bonusAdded) {
      S.rss.bonusAdded = true;
      st.items.unshift(rssItem('Arcadia Linux 24.10.1 Desktop amd64', 5.7 * GB, 1));
    }
    st.at = now();
    const c = S.auto.rss;
    for (const item of st.items) {
      if (S.rss.seen.includes(item.id)) continue;
      if (c.autoDownload) {
        const rule = c.rules.find((r) => ruleMatches(r, item.title) && (!r.feeds?.length || r.feeds.includes(feed.url)));
        if (rule) {
          try {
            addFromLink(item.link, { savePath: rule.savePath || S.settings.savePath, category: rule.category });
            note('info', `RSS rule "${rule.name}" downloaded: ${item.title}`);
            event({ type: 'rss-download', title: item.title, rule: rule.name });
          } catch (e) { note('error', `RSS rule "${rule.name}": ${item.title}: ${e.message}`); }
        }
      }
      S.rss.seen.push(item.id);
    }
    touch();
    return st;
  }
  function ruleMatches(rule, title) {
    if (!rule.enabled) return false;
    const re = (p) => { try { return p ? new RegExp(p, 'i') : null; } catch { return null; } };
    const must = re(rule.mustContain); const not = re(rule.mustNotContain);
    if (rule.mustContain && !must) return false;
    if (must && !must.test(title)) return false;
    return !(not && not.test(title));
  }
  const searches = new Map(); let searchSeq = 1;
  function searchResultsFor(pattern, category) {
    const words = String(pattern || '').toLowerCase().split(/\s+/).filter(Boolean);
    const cat = { movies: /\(19\d\d\)|\d{3,4}p/i, music: /flac|mp3|wav/i, software: /linux|os\b|iso/i, books: /pdf|atlas/i }[category];
    let hits = D.searchCatalog.filter(([n]) => words.every((w) => n.toLowerCase().includes(w)) && (!cat || cat.test(n)));
    if (!hits.length && words.length) {
      const t = pattern.trim().replace(/\b\w/g, (ch) => ch.toUpperCase());
      hits = [[`${t} (CC BY 4.0) collection`, rnd(0.2, 3) * GB, rint(4, 90), rint(0, 12)], [`${t} sampler (CC0)`, rnd(40, 400) * MB, rint(2, 40), rint(0, 8)], [`${t} public domain archive`, rnd(1, 6) * GB, rint(1, 25), rint(0, 5)]];
    }
    return hits.map(([fileName, size, seeds, leech]) => ({ fileName, fileSize: Math.round(size), nbSeeders: seeds, nbLeechers: leech, siteUrl: /flac|mp3|wav|\(cc/i.test(fileName) ? 'https://music.example.com' : 'https://archive.example.org', fileUrl: magnetFor(fileName, hashOf(fileName), size), descrLink: '' }));
  }

  // ---------- .torrent export ----------
  const te = new TextEncoder();
  function bencode(v) {
    if (typeof v === 'number') return `i${Math.floor(v)}e`;
    if (typeof v === 'string') return `${te.encode(v).length}:${v}`;
    if (Array.isArray(v)) return `l${v.map(bencode).join('')}e`;
    return `d${Object.keys(v).sort().map((k) => bencode(k) + bencode(v[k])).join('')}e`;
  }
  function torrentFileFor(t) {
    const files = t.files.length ? t.files : [{ name: t.name, size: 0 }];
    const single = files.length === 1 && !files[0].name.includes('/');
    const info = single ? { name: files[0].name, length: files[0].size } : { name: t.name, files: files.map((f) => ({ length: f.size, path: f.name.split('/').slice(f.name.includes('/') ? 1 : 0) })) };
    info['piece length'] = t.pieceLength;
    info.pieces = 'DEMO-NOT-A-REAL-HASH'.repeat(4); // the demo has no real data, so there are no real piece hashes
    return bencode({ announce: D.trackers[0], 'announce-list': D.trackers.map((x) => [x]), comment: 'Exported from the Material qBittorrent browser demo. This is a sample file, not a real torrent.', 'created by': `Material qBittorrent ${VERSION} (demo)`, 'creation date': Math.floor(t.addedOn / 1000), info });
  }
  const toBase64 = (text) => { const b = te.encode(text); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };

  // ---------- core automation channels: mqb.call(channel, args) ----------
  const E = () => S.torrents;
  const needQbt = (what) => (engineKind() === 'builtin' ? { ok: false, error: what } : null);
  const CORE = {
    'auto:get': () => ({ ...S.auto, homeAssistant: { url: S.auto.homeAssistant.url }, scheduleActive: scheduleActive(S.auto.schedule), altActive: !!altApplied, queued: [...queuedByApp] }),
    'auto:set': (patch = {}) => {
      for (const k of ['maxRatio', 'maxSeedMinutes', 'limitAction', 'maxActiveDownloads', 'altLimits', 'altEnabled', 'schedule', 'watchDir']) if (k in patch) S.auto[k] = clone(patch[k]);
      if ('watchDir' in patch && patch.watchDir) note('info', `Watching ${patch.watchDir} for .torrent files (demo: no folder is really watched)`);
      touch(); autoTick();
      return CORE['auto:get']();
    },
    'log:get': () => S.log.slice(-500),
    'seeding:get': () => ({ seeding: !!S.auto.seeding, stopped: (S.auto.stoppedBySeedOff || []).length }),
    'seeding:set': (on) => {
      const c = S.auto; c.seeding = !!on;
      if (c.seeding && c.stoppedBySeedOff?.length) {
        const back = c.stoppedBySeedOff.map(findT).filter(Boolean);
        for (const t of back) if (t.state === 'completed') { t.state = 'seeding'; t.peers = rint(1, 6); }
        note('info', `Seeding on: ${back.length} finished torrent(s) seeding again`);
        c.stoppedBySeedOff = [];
      }
      touch(); autoTick();
      return { ok: true, seeding: c.seeding };
    },
    'rotation:get': () => {
      const r = S.auto.vpnRotation;
      const status = [...rot.entries()].map(([key, st]) => ({ key, bytes: st.bytes, since: st.since, busy: st.busy, nextInBytes: r.everyGb > 0 ? Math.max(0, r.everyGb * GB - st.bytes) : null, nextInSeconds: r.everyMinutes > 0 ? Math.max(0, Math.round((st.since + r.everyMinutes * 60000 - now()) / 1000)) : null }));
      return { ...r, status };
    },
    'rotation:set': (patch = {}) => {
      const r = S.auto.vpnRotation;
      if (typeof patch.enabled === 'boolean') r.enabled = patch.enabled;
      if (patch.everyGb != null) r.everyGb = clamp(+patch.everyGb || 0, 0, 10000);
      if (patch.everyMinutes != null) r.everyMinutes = clamp(Math.round(+patch.everyMinutes || 0), 0, 10080);
      if (typeof patch.sameCountry === 'boolean') r.sameCountry = patch.sameCountry;
      if (r.enabled && !r.everyGb && !r.everyMinutes) return { ok: false, error: 'Choose gigabytes, minutes, or both.' };
      touch();
      return { ok: true, ...r };
    },
    'rotation:now': async ({ key = 'local' } = {}) => {
      const m = S.machines.find((x) => x.id === key);
      if (!m || !m.nordvpn) return { ok: false, error: 'NordVPN is not running here.' };
      if (m.vpnState !== 'connected') return { ok: false, error: 'NordVPN is not connected in this download machine yet.' };
      const res = await rotateVpn(m);
      const st = rot.get(key); if (st) { st.bytes = 0; st.since = now(); }
      note('info', `NordVPN changed server: ${res.server}`);
      return res;
    },
    'speed:get': () => ({ rules: S.auto.speedRules || [], active: activeRules, ha: { url: S.auto.homeAssistant.url || '', connected: !!S.auto.homeAssistant.connected }, processesAvailable: true, vpnAvailable: true }),
    'speed:save-rule': (rule = {}) => {
      const types = ['schedule', 'size', 'process', 'vpn', 'homeassistant'];
      const w = rule.when || {};
      if (!rule.name) return { ok: false, error: 'Give the rule a name.' };
      if (!types.includes(w.type)) return { ok: false, error: 'Pick when the rule applies.' };
      const dl = Math.max(0, +rule.dlKb || 0); const up = Math.max(0, +rule.upKb || 0);
      if (!dl && !up) return { ok: false, error: 'Set a download cap, an upload cap, or both.' };
      const when = { type: w.type };
      if (w.type === 'schedule') Object.assign(when, { from: String(w.from || '00:00'), to: String(w.to || '23:59'), days: (w.days || []).map(Number).filter((d) => d >= 0 && d <= 6) });
      if (w.type === 'size') when.minGb = Math.max(0, +w.minGb || 0);
      if (w.type === 'process') Object.assign(when, { names: String(w.names || '').slice(0, 2000), steam: !!w.steam });
      if (w.type === 'vpn') when.state = w.state === 'off' ? 'off' : 'on';
      if (w.type === 'homeassistant') { if (!/^[a-z_]+\.[a-z0-9_]+$/i.test(w.entity || '')) return { ok: false, error: 'Use an entity id like person.alex.' }; Object.assign(when, { entity: w.entity, op: w.op === 'not' ? 'not' : 'is', value: String(w.value ?? '').slice(0, 100) }); }
      const clean = { name: String(rule.name).slice(0, 60), enabled: rule.enabled !== false, when, dlKb: dl, upKb: up };
      const list = S.auto.speedRules;
      const i = list.findIndex((r) => r.name === clean.name);
      if (i >= 0) list[i] = clean; else list.push(clean);
      touch(); appliedKey = null; autoTick();
      return { ok: true };
    },
    'speed:remove-rule': ({ name } = {}) => { S.auto.speedRules = S.auto.speedRules.filter((r) => r.name !== name); touch(); appliedKey = null; autoTick(); return { ok: true }; },
    'speed:toggle-rule': ({ name, enabled } = {}) => { const r = S.auto.speedRules.find((x) => x.name === name); if (r) r.enabled = !!enabled; touch(); appliedKey = null; autoTick(); return { ok: true }; },
    'ha:connect': async ({ url, token } = {}) => {
      if (!/^https?:\/\/[^\s/]+/i.test(url || '')) return { ok: false, error: 'Use the Home Assistant address, like http://homeassistant.local:8123' };
      const ha = S.auto.homeAssistant; ha.url = url.trim();
      await sleep(700);
      if (!token && !ha.connected) { touch(); return { ok: false, error: 'Home Assistant refused the token. (Demo: type any text as the token.)' }; }
      ha.connected = true; touch(); // the token itself is never stored by the demo
      note('info', `Home Assistant connected at ${ha.url} (simulated: try person.alex, person.sam or switch.gaming_pc)`);
      appliedKey = null; autoTick();
      return { ok: true };
    },
    'ha:state': async ({ entity } = {}) => {
      await sleep(300);
      if (!S.auto.homeAssistant.connected) return { ok: false, error: 'Connect Home Assistant first.' };
      if (!/^[a-z_]+\.[a-z0-9_]+$/i.test(entity || '')) return { ok: false, error: 'Use an entity id like person.alex.' };
      const st = HA_ENTITIES[entity];
      if (!st) return { ok: false, error: `Home Assistant has no entity ${entity}. (Demo entities: ${Object.keys(HA_ENTITIES).join(', ')}.)` };
      return { ok: true, state: st[0], name: st[1] };
    },
    'goals:get': () => ({ goals: S.auto.goals || {}, defaultGoal: S.auto.defaultGoal || null }),
    'goals:set': ({ ids: list, type, value } = {}) => {
      const g = S.auto.goals; const clean = ids(list);
      if (type === 'none' || !type) { for (const id of clean) delete g[id]; touch(); return { ok: true }; }
      const v = +value;
      if (type === 'percent' && !(v > 0 && v < 100)) return { ok: false, error: 'Use a percentage between 1 and 99.' };
      if (type === 'bytes' && !(v > 0)) return { ok: false, error: 'Use a size above 0.' };
      if (!['percent', 'bytes'].includes(type)) return { ok: false, error: 'Unknown goal.' };
      for (const id of clean) g[id] = { type, value: v };
      touch(); autoTick();
      return { ok: true };
    },
    'goals:set-default': (goal = null) => { S.auto.defaultGoal = goal && ['percent', 'bytes'].includes(goal.type) && +goal.value > 0 ? { type: goal.type, value: +goal.value } : null; touch(); return { ok: true, defaultGoal: S.auto.defaultGoal }; },
    'rss:get': () => ({ config: S.auto.rss, state: S.rss.state }),
    'rss:add-feed': async ({ url, name } = {}) => {
      if (!/^https?:\/\//i.test(url || '')) return { ok: false, error: 'Use an http(s) feed address.' };
      const c = S.auto.rss;
      if (c.feeds.some((f) => f.url === url)) return { ok: false, error: 'That feed is already added.' };
      c.feeds.push({ url, name: name || '', enabled: true });
      await sleep(600);
      const st = rssRefreshFeed(c.feeds.at(-1));
      if (!name) c.feeds.at(-1).name = st.title;
      touch();
      return { ok: true, title: st.title, items: st.items.length };
    },
    'rss:remove-feed': ({ url } = {}) => { const c = S.auto.rss; c.feeds = c.feeds.filter((f) => f.url !== url); delete S.rss.state[url]; touch(); return { ok: true }; },
    'rss:refresh': async () => { await sleep(900); rssRefreshAll(true); return { ok: true }; },
    'rss:set': (patch = {}) => { const c = S.auto.rss; for (const k of ['refreshMinutes', 'autoDownload']) if (k in patch) c[k] = patch[k]; touch(); return c; },
    'rss:save-rule': (rule = {}) => {
      if (!rule.name) return { ok: false, error: 'Give the rule a name.' };
      for (const p of [rule.mustContain, rule.mustNotContain]) { if (p) { try { new RegExp(p); } catch { return { ok: false, error: `Not a valid pattern: ${p}` }; } } }
      const c = S.auto.rss;
      const clean = { name: String(rule.name), mustContain: String(rule.mustContain || ''), mustNotContain: String(rule.mustNotContain || ''), category: String(rule.category || ''), savePath: String(rule.savePath || ''), enabled: rule.enabled !== false, feeds: Array.isArray(rule.feeds) ? rule.feeds : [] };
      const i = c.rules.findIndex((r) => r.name === clean.name);
      if (i >= 0) c.rules[i] = clean; else c.rules.push(clean);
      touch(); return { ok: true };
    },
    'rss:remove-rule': ({ name } = {}) => { const c = S.auto.rss; c.rules = c.rules.filter((r) => r.name !== name); touch(); return { ok: true }; },
    'rss:download': ({ link } = {}) => { try { addFromLink(link, { savePath: S.settings.savePath }); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } },
    'torrents:add-url': ({ url, savePath, paused, limits } = {}) => {
      try {
        const lim = limits && (+limits.dl > 0 || +limits.up > 0) ? { dl: +limits.dl > 0 ? Math.round(+limits.dl) : -1, up: +limits.up > 0 ? Math.round(+limits.up) : -1 } : undefined;
        const r = addFromLink(String(url || '').trim(), { savePath, paused, limits: lim });
        return { ok: true, id: r.id };
      } catch (e) { return { ok: false, error: e.message }; }
    },
    'torrents:file-priority': ({ id, index, priority } = {}) => {
      const t = findT(ids(id)[0]); const f = t?.files[+index];
      if (!f) throw new Error('That file is not available yet.');
      f.priority = +priority; t.progress = progressOf(t); touch();
      if (t.progress >= 1 && t.state === 'downloading') finished(t);
      else if (t.progress < 1 && ['seeding', 'completed'].includes(t.state)) setRunning(t);
      return { ok: true };
    },
    'torrents:set-category': ({ ids: list, category } = {}) => { for (const id of ids(list)) { const t = findT(id); if (t) t.category = String(category || ''); } touch(); return { ok: true }; },
    'torrents:set-tags': ({ ids: list, tags } = {}) => { for (const id of ids(list)) { const t = findT(id); if (t) t.tags = [...new Set((Array.isArray(tags) ? tags : []).map(String).filter(Boolean))]; } touch(); return { ok: true }; },
    'torrents:limits': ({ ids: list, dl = -1, up = -1 } = {}) => { const n = (v) => (+v > 0 ? Math.round(+v) : -1); for (const id of ids(list)) { const t = findT(id); if (t) t.limits = { dl: n(dl), up: n(up) }; } touch(); return { ok: true }; },
    'torrents:sequential': ({ ids: list, on } = {}) => { for (const id of ids(list)) { const t = findT(id); if (t) t.sequential = !!on; } touch(); return { ok: true }; },
    'torrents:recheck': ({ ids: list } = {}) => {
      if (engineKind() === 'builtin') throw new Error('Force recheck needs the qBittorrent engine. The built-in engine verifies pieces as they arrive.');
      for (const id of ids(list)) {
        const t = findT(id); if (!t || !t.files.length) continue;
        t.resumeAfterCheck = !['paused', 'completed'].includes(t.state) || t.state === 'error';
        t.state = 'checking'; t.checkUntil = now() + rint(2500, 4000); t.dl = 0; t.up = 0;
        note('info', `${t.name}: checking every piece on disk`);
      }
      touch(); return { ok: true };
    },
    'torrents:reannounce': ({ ids: list } = {}) => {
      for (const id of ids(list)) {
        const t = findT(id); if (!t) continue;
        t.trackers.forEach((tr) => { tr.status = 'Updating…'; });
        setTimeout(() => {
          t.trackers.forEach((tr) => { tr.status = 'Working'; });
          if (t.state === 'stalled') { t.seeds = Math.max(t.seeds, 3); t.peerBase = Math.max(t.peerBase, 3); t.state = 'downloading'; t.peers = 3; note('info', `${t.name}: trackers answered with 3 peers, downloading again`); }
          touch();
        }, 1500);
      }
      return { ok: true };
    },
    'torrents:add-trackers': ({ id, urls } = {}) => {
      if (engineKind() === 'builtin') throw new Error('Adding trackers to a running torrent needs the qBittorrent engine. Add them to the magnet link (tr=) instead.');
      const t = findT(ids(id)[0]); if (!t) throw new Error('That torrent is no longer in the list.');
      const list = (Array.isArray(urls) ? urls : String(urls || '').split(/\s+/)).filter((u) => /^(udp|https?|wss?):\/\//i.test(u));
      for (const url of list) if (!t.trackers.some((x) => x.url === url)) t.trackers.push({ url, status: 'Not contacted yet' });
      setTimeout(() => { for (const tr of t.trackers) if (tr.status === 'Not contacted yet') tr.status = 'Working'; }, 2500);
      touch(); return { ok: true };
    },
    'torrents:export': ({ id } = {}) => { const t = findT(ids(id)[0]); if (!t || !t.files.length) return { ok: false, error: 'The .torrent file is not available until the metadata has arrived.' }; return { ok: true, base64: toBase64(torrentFileFor(t)) }; },
    'torrents:list-export': ({ format = 'json' } = {}) => {
      const list = E().map(publicTorrent);
      if (format === 'csv') {
        const cols = ['name', 'id', 'size', 'progress', 'state', 'ratio', 'uploaded', 'downloaded', 'category', 'tags', 'savePath', 'addedOn', 'magnet'];
        const q = (v) => `"${String(Array.isArray(v) ? v.join(';') : v ?? '').replace(/"/g, '""')}"`;
        return { ok: true, text: [cols.join(','), ...list.map((t) => cols.map((c) => q(t[c])).join(','))].join('\n'), mime: 'text/csv', ext: 'csv' };
      }
      if (format === 'magnets') return { ok: true, text: list.map((t) => t.magnet).filter(Boolean).join('\n'), mime: 'text/plain', ext: 'txt' };
      return { ok: true, text: JSON.stringify(list, null, 2), mime: 'application/json', ext: 'json' };
    },
    'search:plugins': () => needQbt('Search uses qBittorrent search plugins. Switch the engine to qBittorrent Web API in Settings > Engine to use it.') || { ok: true, plugins: S.plugins },
    'search:start': ({ pattern, category } = {}) => {
      const off = needQbt('Search needs the qBittorrent engine.'); if (off) return off;
      if (!String(pattern || '').trim()) return { ok: false, error: 'Type something to search for.' };
      const id = searchSeq++;
      searches.set(id, { all: searchResultsFor(pattern, category), shown: 0, started: now(), stopped: false });
      return { ok: true, id };
    },
    'search:results': ({ id } = {}) => {
      const s = searches.get(+id); if (!s) return { ok: false, status: 'Stopped', results: [] };
      if (!s.stopped) s.shown = Math.min(s.all.length, Math.ceil(s.all.length * Math.min(1, (now() - s.started) / 3500)) || 1);
      const running = !s.stopped && s.shown < s.all.length;
      return { ok: true, status: running ? 'Running' : 'Stopped', results: s.all.slice(0, s.shown), total: s.shown };
    },
    'search:stop': ({ id } = {}) => { const s = searches.get(+id); if (s) s.stopped = true; return { ok: true }; },
    'search:install-plugin': ({ url } = {}) => {
      const off = needQbt('Search needs the qBittorrent engine.'); if (off) return off;
      if (!/^https?:\/\/\S+\.py$/i.test(String(url || ''))) return { ok: false, error: 'Use the address of a .py search plugin.' };
      const name = String(url).split('/').pop().replace(/\.py$/i, '');
      setTimeout(() => { if (!S.plugins.some((p) => p.name === name)) { S.plugins.push({ name, fullName: `${name} (demo)`, enabled: true, url }); touch(); } }, 1500);
      return { ok: true };
    },
  };

  // ---------- download machines and the image cache (mirrors desktop/src/main/vm.mjs) ----------
  const jobs = new Map(); // image id -> job
  const imageIdFor = (os, provider) => (provider === 'multipass' ? UBUNTU_IMG.id : provider === 'sandbox' ? null : `${BOXES[os]}@${{ virtualbox: 'virtualbox', vmware: 'vmware_desktop', hyperv: 'hyperv' }[provider]}`);
  function imageList() {
    const out = [{ id: UBUNTU_IMG.id, name: UBUNTU_IMG.name, kind: 'file', cached: !!S.images[UBUNTU_IMG.id], size: S.images[UBUNTU_IMG.id] ? UBUNTU_IMG.size : 0, at: S.images[UBUNTU_IMG.id]?.at || null, job: jobs.get(UBUNTU_IMG.id) || null }];
    for (const prov of ['virtualbox', 'vmware_desktop', 'hyperv']) {
      for (const [os, box] of Object.entries(BOXES)) {
        const id = `${box}@${prov}`;
        out.push({ id, name: `${os === 'windows' ? 'Windows 11' : 'Ubuntu 24.04'} box for ${prov === 'vmware_desktop' ? 'VMware' : prov === 'hyperv' ? 'Hyper-V' : 'VirtualBox'}`, kind: 'box', os, provider: prov, cached: !!S.images[id], at: S.images[id]?.at || null, job: jobs.get(id) || null, available: true });
      }
    }
    out.push({ id: UBUNTU_ISO.id, name: UBUNTU_ISO.name, kind: 'iso', custom: false, os: 'ubuntu', cached: !!S.images[UBUNTU_ISO.id], size: S.images[UBUNTU_ISO.id] ? UBUNTU_ISO.size : 0, at: S.images[UBUNTU_ISO.id]?.at || null, job: jobs.get(UBUNTU_ISO.id) || null });
    return out;
  }
  function imageJob(id) {
    if (S.images[id]) return Promise.resolve({ ok: true, cached: true });
    const running = jobs.get(id);
    if (running && running.promise && ['downloading', 'verifying'].includes(running.state)) return running.promise;
    const isFile = id === UBUNTU_IMG.id || id === UBUNTU_ISO.id;
    const total = isFile ? (id === UBUNTU_ISO.id ? UBUNTU_ISO.size : UBUNTU_IMG.size) : id.includes('windows') ? 6.4 * GB : 1.3 * GB;
    const job = { state: 'downloading', pct: 0, error: null, bytes: 0, total: Math.round(total), startedAt: new Date().toISOString(), source: id === UBUNTU_ISO.id ? 'releases.ubuntu.com' : isFile ? 'cloud-images.ubuntu.com' : 'Vagrant Cloud' };
    jobs.set(id, job);
    const push = (patch) => { Object.assign(job, patch); event({ type: 'image', id, ...clone(job) }); };
    job.promise = (async () => {
      push({});
      const started = now(); const window = [];
      while (job.bytes < job.total) {
        await sleep(500);
        if (!jobs.has(id)) return { ok: false, error: 'Stopped.' };
        const speed = rnd(55, 120) * MB;
        job.bytes = Math.min(job.total, job.bytes + speed / 2);
        const t1 = now(); window.push([t1, job.bytes]); while (window.length > 10) window.shift();
        const [w0, b0] = window[0]; const sp = t1 > w0 ? ((job.bytes - b0) / (t1 - w0)) * 1000 : speed;
        const avg = ((job.bytes) / Math.max(1, t1 - started)) * 1000;
        const eta = sp > 0 ? Math.round((job.total - job.bytes) / sp) : null;
        const pct = Math.floor((job.bytes / job.total) * 100);
        if (isFile) push({ state: 'downloading', pct, speed: sp, avgSpeed: avg, eta, elapsed: Math.round((t1 - started) / 1000) });
        else push({ state: 'downloading', pct, rateText: `${(sp / MB).toFixed(1)}M/s`, etaText: eta == null ? '' : `0:${String(Math.floor(eta / 60)).padStart(2, '0')}:${String(eta % 60).padStart(2, '0')}`, detail: `Downloading: https://vagrantcloud.com/${id.split('@')[0]}/boxes (simulated)` });
      }
      push({ state: 'verifying', pct: 100, speed: 0, eta: null, detail: isFile ? 'Checking SHA-256 against Canonical SHA256SUMS' : 'Box added and checked by Vagrant' });
      await sleep(1600);
      const sha = randHex(64);
      S.images[id] = { at: new Date().toISOString(), sha256: isFile ? sha : undefined }; touch();
      push({ state: 'done', pct: 100, detail: isFile ? `Verified SHA-256 ${sha.slice(0, 16)}…` : 'Box added and checked by Vagrant', sha256: isFile ? sha : undefined });
      delete job.promise;
      return { ok: true };
    })();
    return job.promise;
  }
  const ensureImage = (os, provider) => { const id = imageIdFor(os, provider); return id ? imageJob(id) : Promise.resolve({ ok: true }); };

  function publicMachine(m) { const { log, ...rest } = m; return { ...clone(rest), log: (log || []).slice(-8), steps: clone(m.steps || []) }; }
  const getM = (id) => S.machines.find((m) => m.id === id) || null;
  function step(m, message, state = 'working') {
    const t = now();
    m.steps ||= [];
    const prev = m.steps[m.steps.length - 1];
    if (prev && !prev.end) prev.end = t;
    if (!prev || prev.label !== message) m.steps.push({ label: message, start: t, end: ['ready', 'failed', 'stopped'].includes(state) ? t : null, failed: state === 'failed' });
    m.steps = m.steps.slice(-20);
    m.state = state; m.message = message;
    (m.log ||= []).push(`${new Date().toISOString()} ${message}`); m.log = m.log.slice(-60);
    touch();
    event({ type: 'machine', id: m.id, state, message });
  }
  function machineCreate({ os = 'ubuntu', provider = 'virtualbox', disposable = true, nordvpn = false, cpus = 2, memoryGb, diskGb = 40, purpose = 'shared', name = '' } = {}) {
    if (provider === 'multipass' && os !== 'ubuntu') return { ok: false, error: 'Multipass makes Ubuntu download machines. Choose VirtualBox, VMware, Hyper-V or Windows Sandbox for Windows.' };
    if (provider === 'sandbox' && os !== 'windows') return { ok: false, error: 'Windows Sandbox makes Windows download machines only.' };
    const id = `mqb-${os}-${randHex(6)}`;
    const m = { id, name: name || `${os === 'windows' ? 'Windows' : 'Ubuntu'} ${provider}`, os, provider, disposable: provider === 'sandbox' ? true : !!disposable, nordvpn: !!nordvpn, purpose, outbox: `${DATA_DIR}\\outbox\\${id}`, url: null, state: 'working', message: 'Starting', createdAt: new Date().toISOString(), copied: 0, cpus: clamp(+cpus || 2, 1, 16), memoryGb: clamp(+memoryGb || (os === 'windows' ? 4 : 2), 1, 64), diskGb: clamp(+diskGb || 40, 20, 2000), steps: [], log: [] };
    S.machines.push(m); touch();
    build(m).catch((e) => { if (getM(m.id)) step(m, e.message, 'failed'); });
    return { ok: true, id };
  }
  async function build(m) {
    const alive = () => !!getM(m.id);
    const wait = async (ms) => { await sleep(ms); if (!alive()) throw new Error('Deleted while it was being set up.'); };
    const need = m.provider === 'multipass' ? ['multipass'] : m.provider === 'sandbox' ? [] : ['vagrant', ...(m.provider === 'virtualbox' ? ['virtualbox'] : [])];
    if (m.provider === 'sandbox' && !S.tools.sandbox) throw new Error('Windows Sandbox is not turned on. Turn on the Windows feature "Windows Sandbox", restart, then try again.');
    if (m.provider === 'vmware' && !S.tools.vmware) throw new Error('VMware Workstation (Windows/Linux) or VMware Fusion (Mac) is needed for this provider. Install it, then try again.');
    if (m.provider === 'hyperv' && !S.tools.hyperv) throw new Error('Hyper-V is not turned on. Turn on the Windows feature "Hyper-V", restart, then try again.');
    for (const tool of need) {
      if (S.tools[tool]) continue;
      step(m, `Installing ${tool} automatically`);
      await wait(4000);
      S.tools[tool] = true; touch();
    }
    if (m.provider !== 'sandbox') {
      step(m, 'Getting the system image (downloaded once, then reused from the cache)');
      await wait(900);
      const r = await ensureImage(m.os, m.provider);
      if (!r.ok) throw new Error(`Could not get the system image: ${r.error}`);
      if (!alive()) return;
    }
    if (m.provider === 'multipass') {
      step(m, 'Creating the Ubuntu download machine from the cached image'); await wait(5000);
      step(m, 'Sharing the outbox folder'); await wait(1600);
      step(m, 'Waiting for qBittorrent'); await wait(4200);
    } else if (m.provider === 'sandbox') {
      step(m, 'Opening Windows Sandbox and installing qBittorrent'); await wait(8000);
    } else {
      const label = `Creating the ${m.os === 'windows' ? 'Windows 11' : 'Ubuntu'} download machine with ${m.provider} (the first one downloads the image, which can take a while)`;
      step(m, label);
      const box = BOXES[m.os];
      const lines = [`Importing base box '${box}'...`, 'Matching MAC address for NAT networking...', 'Setting the name of the VM...', 'Preparing network interfaces based on configuration...', 'Forwarding ports... 8080 (guest) => 18342 (host)', 'Booting VM...', 'Waiting for machine to boot. This may take a few minutes...', 'Machine booted and ready!', 'Mounting shared folders... /outbox', `Running provisioner: shell (installing ${m.os === 'windows' ? 'qBittorrent' : 'qbittorrent-nox'})...`, 'Provisioning finished'];
      for (const line of lines) { await wait(m.os === 'windows' ? 1100 : 750); m.message = line; touch(); event({ type: 'machine', id: m.id, state: 'working', message: line }); }
    }
    m.url = m.provider === 'multipass' ? `http://192.0.2.${rint(20, 200)}:8080` : `http://127.0.0.1:${18000 + rint(0, 1999)}`;
    step(m, 'Checking the download machine answers'); await wait(1800);
    if (m.nordvpn) {
      step(m, 'Checking NordVPN'); await wait(2200);
      const hasCreds = m.os === 'ubuntu' ? S.settings.machineVpn.hasToken : (S.settings.machineVpn.hasService || S.settings.machineVpn.hasToken);
      if (hasCreds || m.os === 'windows') { m.vpnState = 'connected'; m.vpnServer = pick(SERVERS); step(m, 'Ready, NordVPN connected with the kill switch on', 'ready'); }
      else { m.vpnState = 'needs-sign-in'; step(m, 'Ready. Sign in to NordVPN to start downloading (torrents wait until the VPN is on)', 'ready'); event({ type: 'machine-vpn-signin', id: m.id }); }
    } else step(m, 'Ready', 'ready');
    event({ type: 'machine-ready', id: m.id });
    if (engineKind() === 'machines') sendStatus();
  }
  function machineDestroy(id) {
    const m = getM(id);
    if (!m) return Promise.resolve({ ok: false, error: 'No such download machine.' });
    step(m, 'Deleting the download machine');
    return sleep(1400).then(() => {
      S.machines = S.machines.filter((x) => x.id !== id); rot.delete(id); touch();
      for (const t of S.torrents) if (t.machine === id) { t.machine = null; if (t.waiting) { t.waiting = false; t.state = 'error'; t.error = 'Its download machine was deleted before the download started.'; } }
      event({ type: 'machine-deleted', id });
      if (engineKind() === 'machines') sendStatus();
      return { ok: true, note: m.provider === 'sandbox' ? 'Close the Windows Sandbox window to wipe it.' : undefined };
    });
  }
  function attachToMachine(t) {
    const o = S.settings.machines;
    let m = o.mode !== 'per-download' ? S.machines.find((x) => x.purpose === 'shared' && x.state !== 'failed') : null;
    if (!m) {
      const r = machineCreate({ os: o.os, provider: o.provider, disposable: o.disposable, nordvpn: o.nordvpn, purpose: o.mode === 'per-download' ? 'per-download' : 'shared', name: o.mode === 'per-download' ? `For ${t.name}` : '' });
      if (!r.ok) { t.state = 'error'; t.error = r.error; return; }
      m = getM(r.id);
    }
    t.machine = m.id; t.waiting = true; t.state = 'queued';
  }
  function machinesTick() {
    for (const t of S.torrents.filter((x) => x.waiting)) {
      const m = getM(t.machine);
      if (!m || m.state === 'failed') { t.waiting = false; t.state = 'error'; t.error = m ? `Its download machine failed: ${m.message}` : 'Its download machine is gone.'; t.machine = null; touch(); continue; }
      if (m.state !== 'ready' || (m.nordvpn && m.vpnState !== 'connected')) continue;
      t.waiting = false; touch();
      if (t.files.length) setRunning(t); else { t.state = 'metadata'; t.metaUntil = now() + rint(2000, 3500); }
      event({ type: 'machine-added', id: m.id, name: t.name });
    }
  }
  function machineCopyOut(t) {
    const m = getM(t.machine); if (!m) return;
    setTimeout(() => {
      if (!getM(m.id)) return;
      m.copied = (m.copied || 0) + 1; touch();
      event({ type: 'machine-copied', id: m.id, name: t.name, to: t.savePath });
      note('info', `Copied "${t.name}" from ${m.id} to ${t.savePath}`);
      if (m.purpose === 'per-download' && m.disposable) {
        setTimeout(() => {
          if (!getM(m.id)) return;
          event({ type: 'machine-finished', id: m.id, name: t.name });
          t.machine = null; touch();
          machineDestroy(m.id);
        }, 2000);
      }
    }, 2200);
  }

  // ---------- share links (mirrors desktop/src/main/share/index.mjs) ----------
  const WORDS = ['quiet', 'harbor', 'maple', 'lantern', 'copper', 'meadow', 'orbit', 'velvet', 'pebble', 'cedar', 'tidal', 'amber'];
  function presentShare(r) {
    const origin = r.url;
    const ws = `${origin}/files/`;
    return {
      shareId: r.shareId, mode: r.mode, name: r.name, torrentId: r.torrentId, state: 'ready', url: origin, pageUrl: `${origin}/`, torrentUrl: `${origin}/torrent`,
      webSeed: ws, magnet: `${r.magnet}&ws=${enc(ws)}`, downloads: r.downloads || 0, maxDownloads: r.maxDownloads || 0, expiresAt: r.expiresAt || 0, startedAt: r.startedAt || 0,
    };
  }
  const shareEmit = (p) => event({ type: 'share', ...p });
  let cloudflaredInstalling = false;
  const SHARE = {
    'share:status': (args = {}) => {
      if (args.openDocker) { demoNote('In the app this opens the Docker download page. The demo pretends Docker is installed.'); return { ok: true }; }
      return { ok: true, platform: 'win32', arch: 'x64', cloudflared: { found: !!S.cloudflared, path: S.cloudflared ? `${DATA_DIR}\\bin\\cloudflared.exe` : null, version: S.cloudflared ? '2024.11.1 (demo)' : null, canDownload: true }, docker: { ok: true, version: '27.3.1 (demo)' }, installing: cloudflaredInstalling };
    },
    'share:install-cloudflared': async () => {
      if (cloudflaredInstalling) return { ok: false, code: 'BUSY', message: 'cloudflared is already downloading.' };
      cloudflaredInstalling = true;
      shareEmit({ kind: 'progress', stage: 'cloudflared', percent: 0 });
      for (let p = 0; p <= 100; p += rint(7, 16)) { await sleep(220); shareEmit({ kind: 'progress', stage: 'cloudflared', percent: Math.min(100, p) }); }
      S.cloudflared = true; cloudflaredInstalling = false; touch();
      shareEmit({ kind: 'progress', stage: 'cloudflared', percent: 100, done: true, verified: true });
      return { ok: true, path: `${DATA_DIR}\\bin\\cloudflared.exe`, verified: true, version: '2024.11.1' };
    },
    'share:start': async (args = {}) => {
      const { id, mode = 'local', requestId } = args;
      const fail = (code, message) => { shareEmit({ kind: 'phase', requestId, phase: 'error', message, code }); return { ok: false, code, message }; };
      if (!id) return fail('BAD_REQUEST', 'No torrent was chosen.');
      const t = findT(id);
      if (!t) return fail('NOT_FOUND', 'That torrent is no longer in the list.');
      if (t.progress < 1) return fail('NOT_FINISHED', `Only finished torrents can be shared. This one is at ${Math.floor(t.progress * 100)}%.`);
      const phase = (p, message) => shareEmit({ kind: 'phase', requestId, phase: p, message });
      const rec = { shareId: randHex(10), mode, name: t.name, torrentId: id, magnet: t.magnet, maxDownloads: 0, downloads: 0, startedAt: now(), expiresAt: 0 };
      if (mode === 'docker') {
        rec.maxDownloads = Math.max(0, Math.floor(+args.maxDownloads || 0));
        const h = Math.max(0, +args.expiresHours || 0); rec.expiresAt = h > 0 ? now() + h * 3600000 : 0;
        phase('preparing', 'Copying files');
        for (let p = 0; p <= 100; p += rint(12, 25)) { await sleep(180); shareEmit({ kind: 'progress', requestId, stage: 'copy', percent: Math.min(100, p) }); }
        shareEmit({ kind: 'progress', requestId, stage: 'copy', percent: 100, done: true });
        phase('server', 'Starting the file server container');
        shareEmit({ kind: 'progress', requestId, stage: 'pull', image: 'nginx:alpine' }); await sleep(1300);
        phase('tunnel', 'Starting the tunnel container');
        shareEmit({ kind: 'progress', requestId, stage: 'pull', image: 'cloudflare/cloudflared' }); await sleep(1700);
      } else {
        if (!S.cloudflared) return fail('CLOUDFLARED_MISSING', 'cloudflared is not installed yet. Download it once and sharing from this computer will work.');
        phase('preparing', 'Checking files'); await sleep(700);
        phase('server', 'Starting the local share server'); await sleep(900);
        phase('tunnel', 'Opening the public tunnel'); await sleep(1800);
      }
      rec.url = `https://demo-only.example/${pick(WORDS)}-${pick(WORDS)}-${rint(1000, 9999)}`;
      S.shares.push(rec); touch();
      phase('ready', 'Ready');
      note('info', `Sharing "${t.name}" at ${rec.url} (demo link, it does not work)`);
      demoNote('Demo link only: demo-only.example does not exist and nothing is shared.');
      return { ok: true, share: presentShare(rec) };
    },
    'share:stop': ({ shareId } = {}) => {
      if (!shareId) return { ok: false, code: 'BAD_REQUEST', message: 'No share was chosen.' };
      S.shares = S.shares.filter((s) => s.shareId !== shareId); touch();
      shareEmit({ kind: 'ended', shareId, reason: 'stopped' });
      return { ok: true };
    },
    'share:list': () => ({ ok: true, shares: S.shares.map(presentShare), dockerError: null }),
    'share:sweep': () => ({ ok: true, removed: [], orphans: [] }),
  };
  function sharesTick() {
    for (const s of [...S.shares]) {
      if (s.expiresAt && now() >= s.expiresAt) { S.shares = S.shares.filter((x) => x !== s); shareEmit({ kind: 'ended', shareId: s.shareId, reason: 'expired' }); touch(); continue; }
      if (Math.random() < 0.025) {
        s.downloads = (s.downloads || 0) + 1; touch();
        shareEmit({ kind: 'download', shareId: s.shareId, downloads: s.downloads });
        if (s.maxDownloads && s.downloads >= s.maxDownloads) setTimeout(() => { S.shares = S.shares.filter((x) => x !== s); shareEmit({ kind: 'ended', shareId: s.shareId, reason: 'download-limit' }); touch(); }, 1500);
      }
    }
  }

  // ---------- TOTP with WebCrypto (for the authenticator, pairing and unlock ladder) ----------
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function base32Decode(text) {
    const clean = String(text).toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
    if (!clean) throw new Error('The secret is empty.');
    let bits = 0; let value = 0; const out = [];
    for (const ch of clean) {
      const i = B32.indexOf(ch);
      if (i < 0) throw new Error('The secret must use the letters A-Z and digits 2-7.');
      value = ((value << 5) | i) & 0xffff; bits += 5;
      if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
    }
    return new Uint8Array(out);
  }
  function base32Encode(bytes) {
    let bits = 0; let value = 0; let out = '';
    for (const b of bytes) { value = ((value << 8) | b) & 0xffff; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
    if (bits > 0) out += B32[(value << (5 - bits)) & 31];
    return out;
  }
  async function hotp(secret, counter, digits = 6, algorithm = 'SHA1') {
    if (!crypto.subtle) throw new Error('This browser does not allow the code generator on this page (it needs HTTPS).');
    const hash = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' }[algorithm] || 'SHA-1';
    const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash }, false, ['sign']);
    const msg = new ArrayBuffer(8); const dv = new DataView(msg);
    dv.setUint32(0, Math.floor(counter / 4294967296)); dv.setUint32(4, counter >>> 0);
    const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
    const o = h[h.length - 1] & 15;
    const bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
    return String(bin % 10 ** digits).padStart(digits, '0');
  }
  const totp = (secret, t, a) => hotp(secret, Math.floor(t / a.period), a.digits, a.algorithm);
  async function verifyTotp(secretText, code, a = { digits: 6, period: 30, algorithm: 'SHA1' }) {
    const want = String(code || '').replace(/\s/g, '');
    if (!/^\d{6,8}$/.test(want)) return false;
    const secret = base32Decode(secretText); const t = now() / 1000;
    for (let d = -1; d <= 1; d++) if ((await totp(secret, t + d * a.period, a)) === want) return true;
    return false;
  }
  function normalizeAccount(a) {
    const secret = base32Encode(base32Decode(a.secret));
    const digits = Number(a.digits || 6); const period = Number(a.period || 30); const algorithm = String(a.algorithm || 'SHA1').toUpperCase();
    if (!(digits >= 6 && digits <= 8)) throw new Error('Digits must be 6 to 8.');
    if (!(period >= 5 && period <= 300)) throw new Error('Period must be 5 to 300 seconds.');
    if (!['SHA1', 'SHA256', 'SHA512'].includes(algorithm)) throw new Error('Algorithm must be SHA1, SHA256 or SHA512.');
    return { issuer: String(a.issuer || '').slice(0, 80), label: String(a.label || '').slice(0, 120) || 'Account', secret, digits, period, algorithm };
  }
  function parseOtpauth(uri) {
    let u; try { u = new URL(String(uri).trim()); } catch { throw new Error('That is not an otpauth:// link.'); }
    if (u.protocol !== 'otpauth:' || !/^otpauth:\/\/totp\//i.test(String(uri).trim())) throw new Error('Only otpauth://totp/ links are supported.');
    const raw = String(uri).trim().replace(/^otpauth:\/\/totp\//i, '');
    const qi = raw.indexOf('?'); const path = decodeURIComponent(qi >= 0 ? raw.slice(0, qi) : raw); const p = new URLSearchParams(qi >= 0 ? raw.slice(qi + 1) : '');
    const idx = path.indexOf(':');
    if (!p.get('secret')) throw new Error('The link has no secret.');
    return normalizeAccount({ issuer: p.get('issuer') || (idx >= 0 ? path.slice(0, idx).trim() : ''), label: (idx >= 0 ? path.slice(idx + 1) : path).trim(), secret: p.get('secret'), digits: p.get('digits') || 6, period: p.get('period') || 30, algorithm: p.get('algorithm') || 'SHA1' });
  }
  const buildOtpauth = ({ issuer, label, secret }) => `otpauth://totp/${enc(issuer)}:${enc(label)}?${new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: '6', period: '30' })}`;
  const PAIR_ID = 'app-second-factor';
  let pairing = null; const ladderFails = { n: 0, until: 0 };

  // ---------- feature modules (mirrors desktop/src/main/features/group-*.mjs) ----------
  const ext = (id) => (S.extensions[id] ||= { enabled: false, granted: [], logs: [] });
  const EXTENSIONS = [
    { id: 'big-download-warning', name: 'Big download warning', version: '1.0.0', description: 'Shows a notification when a torrent larger than 50 GB starts.', main: 'main.js', permissions: ['notify', 'torrents:read'] },
    { id: 'finished-log', name: 'Finished downloads log', version: '1.0.0', description: 'Adds the name of every finished torrent to finished-downloads.log in the extension\'s data folder.', main: 'main.js', permissions: ['torrents:read'] },
  ];
  const PERMISSIONS = { 'torrents:read': 'See which torrents start and finish (names and sizes only).', notify: 'Show notifications in the app.' };
  const extLog = (id, line) => { const e = ext(id); e.logs.push(`${new Date().toLocaleTimeString()} ${line}`); e.logs = e.logs.slice(-40); touch(); };
  const running = new Set();
  const mc = new Map(); // running Minecraft servers: name -> { timer }

  // Bundled articles and the changelog, written next to the demo by site/_layout.py.
  const fetched = {};
  const fetchJson = (file) => (fetched[file] ||= fetch(`../${file}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  const articles = async () => ((await fetchJson('docs.json'))?.articles || []);
  const changelogDoc = async () => { const d = await fetchJson('changelog.json'); return d && Array.isArray(d.entries) ? d : null; };
  const FEATURES = {
    'offline-docs': {
      list: async () => ({ ok: true, articles: (await articles()).map(({ markdown, ...a }) => a) }),
      read: async (args) => { const a = (await articles()).find((x) => x.slug === String(args?.slug || '').replace(/\.md$/, '')); return a ? { ok: true, slug: a.slug, markdown: a.markdown } : { ok: false, error: 'That article is not in this build.' }; },
      all: async () => ({ ok: true, articles: await articles() }),
    },
    exports: { changelog: async () => { const d = await changelogDoc(); return d ? { ok: true, entries: d.entries } : { ok: false, error: 'The changelog file is not in this build.' }; } },
    changelog: { load: async () => { const d = await changelogDoc(); return d ? { ok: true, ...d } : { ok: false, error: 'The changelog file is not in this build.' }; } },
    authenticator: {
      list: async () => {
        const t = now() / 1000; const accounts = [];
        for (const r of S.authenticator) {
          try {
            const sec = base32Decode(r.secret);
            accounts.push({ id: r.id, issuer: r.issuer, label: r.label, internal: !!r.internal, digits: r.digits, period: r.period, code: await totp(sec, t, r), next: await totp(sec, t + r.period, r), remaining: r.period - (t % r.period) });
          } catch (e) { accounts.push({ id: r.id, issuer: r.issuer, label: r.label, error: e.message }); }
        }
        return { ok: true, accounts, serverTime: t };
      },
      save: async (input) => {
        try {
          const a = input?.uri ? parseOtpauth(input.uri) : normalizeAccount(input || {});
          const id = `acct-${randHex(8)}`;
          S.authenticator.push({ id, ...a, internal: false }); touch();
          return { ok: true, id };
        } catch (e) { return { ok: false, error: e.message }; }
      },
      delete: async (id) => { const before = S.authenticator.length; S.authenticator = S.authenticator.filter((a) => a.id !== String(id)); touch(); return { ok: true, removed: before - S.authenticator.length }; },
    },
    'qr-pairing': {
      begin: async () => {
        const secret = base32Encode(crypto.getRandomValues(new Uint8Array(20)));
        pairing = { secret, at: now() };
        const acct = { issuer: 'Material qBittorrent', label: 'This app (demo)', secret };
        return { ok: true, uri: buildOtpauth(acct), secret, issuer: acct.issuer, label: acct.label, algorithm: 'SHA1', digits: 6, period: 30 };
      },
      confirm: async (code) => {
        if (!pairing || now() - pairing.at > 15 * 60000) return { ok: false, error: 'Start the setup again.' };
        if (!(await verifyTotp(pairing.secret, code))) return { ok: false, error: 'That code did not match. Check the code on your phone and try again.' };
        S.authenticator = S.authenticator.filter((a) => a.id !== PAIR_ID);
        S.authenticator.push({ id: PAIR_ID, issuer: 'Material qBittorrent', label: 'This app (demo)', secret: pairing.secret, digits: 6, period: 30, algorithm: 'SHA1', internal: true });
        pairing = null; touch();
        return { ok: true };
      },
      cancel: async () => { pairing = null; return { ok: true }; },
      status: async () => ({ ok: true, paired: S.authenticator.some((a) => a.id === PAIR_ID) }),
      disable: async () => { S.authenticator = S.authenticator.filter((a) => a.id !== PAIR_ID); touch(); return { ok: true, removed: 1 }; },
    },
    'unlock-ladder': {
      status: async () => ({ ok: true, paired: S.authenticator.some((a) => a.id === PAIR_ID) }),
      verify: async (code) => {
        if (now() < ladderFails.until) return { ok: false, error: `Too many wrong codes. Try again in ${Math.ceil((ladderFails.until - now()) / 1000)} s.` };
        const a = S.authenticator.find((x) => x.id === PAIR_ID);
        let good = false; try { good = !!a && (await verifyTotp(a.secret, code, a)); } catch { good = false; }
        if (good) { ladderFails.n = 0; return { ok: true }; }
        ladderFails.n += 1; if (ladderFails.n >= 5) { ladderFails.until = now() + 30000; ladderFails.n = 0; }
        return { ok: false, error: 'That code did not match.' };
      },
    },
    'support-tickets': {
      diagnostics: async () => ({ ok: true, version: VERSION, platform: 'win32 x64 (browser demo)', electron: 'none (browser demo)', node: 'none (browser demo)' }),
      openDataFolder: async () => { demoNote('In the app this opens the app data folder.'); return { ok: true, path: DATA_DIR }; },
    },
    'external-editor': {
      detect: async () => ({ ok: true, found: true, via: 'PATH', path: 'C:\\Users\\you\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe' }),
      pick: async (args) => ({ ok: true, path: args?.folder ? `${SAVE_PATH}\\Tidal Sketches` : `${SAVE_PATH}\\The Lighthouse Keeper (1921)\\About this restoration.txt` }),
      open: async (args) => { if (!args?.path) return { ok: false, error: 'Choose a file or folder first.' }; demoNote(`In the app this opens ${args.path} ${args.with === 'system' ? 'with the default app' : 'in VS Code'}.`); return { ok: true }; },
      openDownloadFolder: async (args) => { demoNote(`In the app this opens ${args?.path || SAVE_PATH} in VS Code.`); return { ok: true }; },
    },
    'ollama-suite': {
      status: async () => ({ ok: true, running: true, version: '0.4.7 (demo)' }),
      list: async () => ({ ok: true, models: S.ollama.map((m) => ({ ...m, modified: '' })) }),
      ps: async () => ({ ok: true, models: S.ollama.slice(0, 1).map((m) => ({ name: m.name, size: m.size * 1.15, vram: m.size, expires: '' })) }),
      pull: async (a) => {
        const name = a?.name;
        if (!/^[A-Za-z0-9][A-Za-z0-9._\-/:]{0,127}$/.test(name || '')) return { ok: false, error: 'That is not a valid model name.' };
        const full = name.includes(':') ? name : `${name}:latest`;
        const total = Math.round(rnd(1.2, 4.8) * GB);
        const ev = (status, completed, extra = {}) => event({ type: 'ollama-pull', name, status, total: completed == null ? 0 : total, completed: completed || 0, percent: completed == null ? null : Math.min(100, Math.round((completed / total) * 100)), done: status === 'success', error: '', ...extra });
        ev('pulling manifest'); await sleep(600);
        const digest = `pulling ${randHex(12)}`;
        for (let got = 0; got < total; got += total / rint(14, 20)) { ev(digest, got); await sleep(300); }
        ev(digest, total); await sleep(300);
        ev('verifying sha256 digest'); await sleep(500);
        ev('writing manifest'); await sleep(300);
        ev('success', total);
        if (!S.ollama.some((m) => m.name === full)) S.ollama.push({ name: full, size: total, params: `${rnd(1, 8).toFixed(1)}B`, quant: 'Q4_K_M', family: name.split(/[:/]/)[0] });
        touch();
        return { ok: true };
      },
      remove: async (a) => { S.ollama = S.ollama.filter((m) => m.name !== a?.name); touch(); return { ok: true }; },
      chat: async (a) => {
        if (!a?.model) return { ok: false, error: 'Pick a model first.' };
        const last = [...(a.messages || [])].reverse().find((m) => m.role !== 'assistant')?.content || '';
        await sleep(rint(700, 1400));
        const hit = D.chatReplies.find(([re]) => re.test(last));
        return { ok: true, reply: hit ? hit[1] : D.chatFallback };
      },
      openDownload: async () => { demoNote('In the app this opens ollama.com/download in your browser.'); return { ok: true }; },
    },
    'virtual-disk-manager': {
      info: async () => ({ ok: true, windows: true }),
      list: async () => ({ ok: true, disks: clone(S.disks) }),
      pickPath: async () => ({ ok: true, path: `C:\\Disks\\demo-disk-${S.disks.length + 1}.vhdx` }),
      pickExisting: async () => ({ ok: true, path: 'C:\\Users\\you\\Documents\\archive.vhdx' }),
      create: async (a = {}) => {
        if (!/^[A-Za-z]:\\[^"<>|*?\r\n\0]+\.vhdx?$/i.test(a.path || '')) return { ok: false, error: 'Choose a full Windows path ending in .vhdx or .vhd, for example C:\\Disks\\data.vhdx.' };
        if (!(+a.sizeMB >= 1024)) return { ok: false, error: 'Use a size of at least 1 GB.' };
        if (a.fileSystem === 'fat32' && +a.sizeMB > 32768) return { ok: false, error: 'FAT32 disks can be at most 32 GB.' };
        if (S.disks.some((d) => d.path.toLowerCase() === a.path.toLowerCase())) return { ok: false, error: 'A file already exists at that path. Pick a new name; existing files are never overwritten.' };
        demoNote('In the app, Windows asks for permission here. The demo skips that.'); await sleep(1500);
        S.disks.push({ number: 4 + S.disks.length, name: a.label || 'Msft Virtual Disk', path: a.path, size: a.sizeMB * MB }); touch();
        return { ok: true, path: a.path };
      },
      mount: async (a = {}) => { await sleep(900); if (!S.disks.some((d) => d.path === a.path)) { S.disks.push({ number: 4 + S.disks.length, name: 'Msft Virtual Disk', path: a.path, size: 20 * GB }); touch(); } return { ok: true }; },
      unmount: async (a = {}) => { await sleep(700); S.disks = S.disks.filter((d) => d.path !== a.path); touch(); return { ok: true }; },
    },
    'minecraft-server-manager': {
      java: async () => ({ ok: true, found: true, major: 21, path: 'C:\\Program Files\\Eclipse Adoptium\\jdk-21\\bin\\java.exe' }),
      versions: async (a = {}) => ({ ok: true, latest: { release: D.minecraftVersions[0], snapshot: D.minecraftSnapshots[0] }, versions: [...(a.snapshots ? D.minecraftSnapshots.map((id) => ({ id, type: 'snapshot' })) : []), ...D.minecraftVersions.map((id) => ({ id, type: 'release' }))] }),
      create: async (a = {}) => {
        const name = String(a.name || '').trim();
        if (!/^[A-Za-z0-9 ._-]{1,40}$/.test(name)) return { ok: false, error: 'Use a name of up to 40 letters, digits, spaces, dot, dash or underscore.' };
        if (S.minecraft.some((s) => s.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: 'A server with that name already exists.' };
        if (![...D.minecraftVersions, ...D.minecraftSnapshots].includes(a.version)) return { ok: false, error: 'That version is not in the official list.' };
        const total = Math.round(rnd(48, 58) * MB);
        for (let got = 0; got < total; got += total / 8) { event({ type: 'minecraft-download', name, got: Math.round(got), total }); await sleep(250); }
        event({ type: 'minecraft-download', name, got: total, total, done: true });
        await sleep(500);
        S.minecraft.push({ name, version: a.version, javaMajor: 21, eula: a.eula === true, properties: { motd: `${name} (demo server)`, 'server-port': '25565', 'max-players': '20', gamemode: 'survival', difficulty: 'easy', pvp: 'true', 'level-seed': '', 'level-type': 'minecraft:normal', 'generate-structures': 'true', 'spawn-protection': '16' }, log: [] });
        touch();
        return { ok: true, name };
      },
      list: async () => ({ ok: true, servers: S.minecraft.map((s) => ({ ...clone(s), running: mc.has(s.name), folder: `${DATA_DIR}\\minecraft\\${s.name}`, log: (s.log || []).slice(-200) })) }),
      setProperties: async (a = {}) => {
        const s = S.minecraft.find((x) => x.name === a.name); if (!s) return { ok: false, error: 'Unknown server.' };
        const p = a.patch || {};
        if (p['server-port'] != null && !(+p['server-port'] >= 1024 && +p['server-port'] <= 65535)) return { ok: false, error: 'The port must be between 1024 and 65535.' };
        if (p['max-players'] != null && !(+p['max-players'] >= 1 && +p['max-players'] <= 1000)) return { ok: false, error: 'Max players must be between 1 and 1000.' };
        for (const [k, v] of Object.entries(p)) s.properties[k] = String(v);
        touch();
        return { ok: true, restartNeeded: mc.has(s.name) };
      },
      setEula: async (a = {}) => { const s = S.minecraft.find((x) => x.name === a.name); if (!s) return { ok: false, error: 'Unknown server.' }; s.eula = a.accepted === true; touch(); return { ok: true }; },
      start: async (a = {}) => {
        const s = S.minecraft.find((x) => x.name === a.name); if (!s) return { ok: false, error: 'Unknown server.' };
        if (mc.has(s.name)) return { ok: true };
        if (!s.eula) return { ok: false, error: 'Accept the Minecraft EULA first.' };
        mcStart(s);
        return { ok: true };
      },
      stop: async (a = {}) => { const s = S.minecraft.find((x) => x.name === a.name); if (s) await mcStop(s); return { ok: true }; },
      command: async (a = {}) => {
        const s = S.minecraft.find((x) => x.name === a.name);
        if (!s || !mc.has(s.name)) return { ok: false, error: 'The server is not running.' };
        const text = String(a.text || '').trim().replace(/^\//, '');
        if (!text) return { ok: false, error: 'Type a command first.' };
        mcCommand(s, text);
        return { ok: true };
      },
      lan: async (a = {}) => ({ ok: true, addresses: [`192.168.1.20:${Number(a.port) || 25565}`] }),
      openFolder: async () => { demoNote('In the app this opens the server folder.'); return { ok: true }; },
      openEula: async () => { demoNote('In the app this opens the Minecraft EULA in your browser.'); return { ok: true }; },
    },
    'auto-updates': {
      info: async () => ({ ok: true, version: VERSION, platform: 'win32', repo: 'Ding-Ding-Projects/material-qbitorrent-new' }),
      check: async () => {
        await sleep(800);
        const [a, b] = VERSION.split('.').map(Number);
        const latest = `${a || 0}.${(b || 0) + 1}.0`;
        return { ok: true, current: VERSION, latest, prerelease: false, newer: true, comparable: true, page: 'https://github.com/Ding-Ding-Projects/material-qbitorrent-new/releases', notes: 'Demo release notes.', published: new Date().toISOString(), assets: [{ name: `Material-qBittorrent-Setup-${latest}.exe`, size: Math.round(96.4 * MB) }, { name: `Material-qBittorrent-${latest}-portable.exe`, size: Math.round(91.8 * MB) }] };
      },
      download: async (a = {}) => {
        const total = /portable/i.test(a.name || '') ? Math.round(91.8 * MB) : Math.round(96.4 * MB);
        for (let got = 0; got < total; got += total / 16) { event({ type: 'update-download', name: a.name, got: Math.round(got), total, percent: Math.round((got / total) * 100) }); await sleep(250); }
        event({ type: 'update-download', name: a.name, got: total, total, percent: 100 });
        const version = (/(\d+\.\d+\.\d+)/.exec(a.name || '') || [])[1] || VERSION;
        event({ type: 'update-ready', version, name: a.name });
        return { ok: true, path: `${DATA_DIR}\\updates\\${a.name}`, version, verified: 'size and SHA-256' };
      },
      install: async () => ({ ok: false, error: 'This is the browser demo, so there is no installer to open. Download the real app from the website.' }),
      openPage: async () => { demoNote('In the app this opens the release notes on GitHub.'); return { ok: true }; },
    },
    'extension-support': {
      list: async () => ({ ok: true, permissions: PERMISSIONS, extensions: EXTENSIONS.map((e) => { const st = ext(e.id); const added = e.permissions.filter((p) => !st.granted.includes(p)); return { ...e, invalid: false, errors: [], enabled: !!st.enabled, granted: st.granted, running: running.has(e.id), needsConsent: !!st.enabled && added.length > 0, newPermissions: added, logs: st.logs.slice(-20) }; }) }),
      start: async () => { for (const e of EXTENSIONS) if (ext(e.id).enabled && e.permissions.every((p) => ext(e.id).granted.includes(p))) running.add(e.id); return { ok: true, running: [...running] }; },
      setEnabled: async (a = {}) => {
        const e = EXTENSIONS.find((x) => x.id === String(a.id)); if (!e) return { ok: false, error: 'Extension is missing or invalid.' };
        const st = ext(e.id);
        if (a.enabled !== true) { st.enabled = false; running.delete(e.id); extLog(e.id, 'Stopped'); return { ok: true }; }
        if (Array.isArray(a.allow)) st.granted = e.permissions.filter((p) => a.allow.includes(p));
        if (e.permissions.some((p) => !st.granted.includes(p))) return { ok: false, needsConsent: true, error: 'Allow the requested permissions first.' };
        st.enabled = true; running.add(e.id); extLog(e.id, 'Started (simulated process)');
        return { ok: true };
      },
      installSamples: async () => ({ ok: true, installed: EXTENSIONS.map((e) => e.id) }),
      event: async (a = {}) => {
        const ev = a.event || {}; let sent = 0;
        for (const id of running) {
          const e = EXTENSIONS.find((x) => x.id === id); if (!e || !ext(id).granted.includes('torrents:read')) continue;
          sent++;
          if (id === 'finished-log' && ev.type === 'finished') extLog(id, `Logged: ${ev.name}`);
          if (id === 'big-download-warning' && ['started', 'added'].includes(ev.type)) {
            extLog(id, `Saw ${ev.type}: ${ev.name}`);
            if (ev.size > 50 * GB && ext(id).granted.includes('notify')) event({ type: 'extension-notify', name: e.name, title: 'Big download', body: `${ev.name} is larger than 50 GB.` });
          }
        }
        return { ok: true, sent };
      },
      openFolder: async () => { demoNote('In the app this opens the extensions folder.'); return { ok: true }; },
    },
  };

  // Minecraft console simulation.
  const mcTime = () => new Date().toTimeString().slice(0, 8);
  function mcLine(s, text, level = 'INFO', thread = 'Server thread') {
    const line = `[${mcTime()}] [${thread}/${level}]: ${text}`;
    (s.log ||= []).push(line); s.log = s.log.slice(-200); touch();
    event({ type: 'minecraft-log', name: s.name, line });
  }
  function mcStart(s) {
    const rec = { timers: [], players: [] }; mc.set(s.name, rec);
    event({ type: 'minecraft-state', name: s.name, running: true });
    const port = s.properties['server-port'] || 25565;
    const boot = [
      [200, `Starting minecraft server version ${s.version}`, 'Server thread'], [400, 'Loading properties'], [300, `Default game type: ${String(s.properties.gamemode || 'survival').toUpperCase()}`],
      [300, 'Generating keypair'], [300, `Starting Minecraft server on *:${port}`], [400, 'Using default channel type'],
      [500, 'Preparing level "world"'], [600, 'Preparing start region for dimension minecraft:overworld'],
      [500, 'Preparing spawn area: 0%', 'Worker-Main-1'], [500, 'Preparing spawn area: 38%', 'Worker-Main-2'], [500, 'Preparing spawn area: 81%', 'Worker-Main-1'],
      [400, `Time elapsed: ${rint(2800, 5200)} ms`], [200, `Done (${rnd(3.2, 6.8).toFixed(3)}s)! For help, type "help"`],
    ];
    let at = 0;
    for (const [ms, text, thread] of boot) { at += ms; rec.timers.push(setTimeout(() => mc.has(s.name) && mcLine(s, text, 'INFO', thread || 'Server thread'), at)); }
    const people = ['Alex_Builds', 'RiverStone', 'pixel_fox', 'CopperMole'];
    rec.timers.push(setTimeout(() => {
      rec.chatter = setInterval(() => {
        if (!mc.has(s.name)) return;
        const r = Math.random();
        if (r < 0.3 && rec.players.length < 3) { const p = people.find((x) => !rec.players.includes(x)); if (p) { rec.players.push(p); mcLine(s, `${p} joined the game`); } }
        else if (r < 0.45 && rec.players.length) { const p = rec.players.shift(); mcLine(s, `${p} left the game`); }
        else if (r < 0.7 && rec.players.length) { mcLine(s, `<${pick(rec.players)}> ${pick(['anyone seen the village?', 'brb', 'nice build!', 'found diamonds', 'where is spawn again?', 'gg'])}`); }
        else if (r < 0.8) mcLine(s, `Saving the game (this may take a moment!)`);
      }, 6000);
    }, at + 1500));
  }
  async function mcStop(s) {
    const rec = mc.get(s.name); if (!rec) return;
    mcLine(s, 'Stopping the server'); await sleep(300);
    mcLine(s, 'Stopping server'); mcLine(s, 'Saving players'); await sleep(400);
    mcLine(s, 'Saving worlds'); mcLine(s, 'Saving chunks for level \'ServerLevel[world]\'/minecraft:overworld'); await sleep(500);
    mcLine(s, 'ThreadedAnvilChunkStorage: All dimensions are saved');
    rec.timers.forEach(clearTimeout); clearInterval(rec.chatter); mc.delete(s.name);
    event({ type: 'minecraft-state', name: s.name, running: false });
  }
  function mcCommand(s, text) {
    const rec = mc.get(s.name);
    const [cmd, ...rest] = text.split(/\s+/); const arg = rest.join(' ');
    if (cmd === 'say') mcLine(s, `[Server] ${arg}`);
    else if (cmd === 'list') mcLine(s, `There are ${rec.players.length} of a max of ${s.properties['max-players'] || 20} players online: ${rec.players.join(', ')}`);
    else if (cmd === 'help') ['/advancement', '/ban <targets> [<reason>]', '/difficulty [peaceful|easy|normal|hard]', '/gamemode <gamemode> [<target>]', '/list', '/say <message>', '/stop', '/time set <time>', '/weather (clear|rain|thunder)'].forEach((l) => mcLine(s, l));
    else if (cmd === 'time' && rest[0] === 'set') mcLine(s, `Set the time to ${rest[1] === 'night' ? 13000 : rest[1] === 'day' ? 1000 : rest[1] || 0}`);
    else if (cmd === 'weather') mcLine(s, `Changing to ${rest[0] === 'rain' ? 'rain' : rest[0] === 'thunder' ? 'rain and thunder' : 'clear weather'}`);
    else if (cmd === 'difficulty' && rest[0]) { s.properties.difficulty = rest[0]; mcLine(s, `The difficulty has been set to ${rest[0][0].toUpperCase()}${rest[0].slice(1)}`); }
    else if (cmd === 'stop') mcStop(s);
    else mcLine(s, `Unknown or incomplete command, see below for error: ${text}<--[HERE]`);
  }

  // ---------- settings ----------
  function publicSettings() { return { ...clone(S.settings), isMagnetHandler: !!S.settings.magnetHandler }; }
  function sendStatus() { send('engine:status', engineInfo()); }
  function settingsSet(patch = {}) {
    patch = clone(patch) || {};
    const restart = 'engine' in patch && patch.engine !== S.settings.engine;
    if (patch.qbt) { const { password, ...rest } = patch.qbt; S.settings.qbt = { ...S.settings.qbt, ...rest, hasPassword: S.settings.qbt.hasPassword || !!password }; delete patch.qbt; }
    if (patch.appearance) { S.settings.appearance = { ...S.settings.appearance, ...patch.appearance }; delete patch.appearance; }
    if ('startMode' in patch && !['normal', 'minimized'].includes(patch.startMode)) delete patch.startMode;
    if (patch.limits) { S.settings.limits = { ...S.settings.limits, ...patch.limits }; appliedKey = null; delete patch.limits; setTimeout(autoTick, 0); }
    if ('magnetHandler' in patch) demoNote(patch.magnetHandler ? 'In the app this makes Material qBittorrent your magnet link handler.' : 'In the app this releases magnet links to your system.');
    Object.assign(S.settings, patch);
    touch();
    if (restart) { note('info', `Engine switched to ${engineInfo().name}`); setTimeout(sendStatus, 300); }
    return publicSettings();
  }

  // ---------- the simulated window.mqb ----------
  const wrap = (fn) => async (...args) => { await latency(); try { return clone(await fn(...args)); } catch (e) { return { ok: false, error: e.message }; } };
  const wrapThrow = (fn) => async (...args) => { await latency(); return clone(await fn(...args)); };
  let maximized = false;

  const mqb = {
    demo: true,
    hosted: false,
    info: wrap(() => ({ version: VERSION, electron: null, platform: 'win32', builtAt: BUILT, sourceCommit: 'browser demo', engine: engineInfo(), dark: matchMedia('(prefers-color-scheme: dark)').matches })),
    ready: wrap(() => []),
    settings: { get: wrapThrow(() => publicSettings()), set: wrapThrow((patch) => settingsSet(patch)) },
    magnet: {
      parse: wrap((uri) => parseMagnetLite(uri)),
      register: wrap(() => { S.settings.magnetHandler = true; touch(); demoNote('In the app this makes Material qBittorrent your magnet link handler.'); return { ok: true, isMagnetHandler: true }; }),
    },
    engine: {
      testQbt: wrap(async (o = {}) => { await sleep(600); return /^https?:\/\/\S+$/i.test(o.url || '') ? { ok: true, version: 'v5.0.2 (simulated)' } : { ok: false, error: 'Use the Web UI address, like http://127.0.0.1:8080' }; }),
      restart: wrap(() => { sendStatus(); return engineInfo(); }),
    },
    torrents: {
      list: wrapThrow(() => ({ torrents: S.torrents.map(publicTorrent), stats: stats(), engine: engineInfo() })),
      addMagnet: wrap(({ uri, savePath, paused, category, limits } = {}) => {
        const m = parseMagnetLite(uri); if (!m.ok) return { ok: false, error: m.error };
        const lim = limits && (+limits.dl > 0 || +limits.up > 0) ? { dl: +limits.dl > 0 ? Math.round(+limits.dl) : -1, up: +limits.up > 0 ? Math.round(+limits.up) : -1 } : undefined;
        try { return { ok: true, ...addFromMagnet(uri, { savePath: savePath || S.settings.savePath, paused, category, limits: lim }) }; } catch (e) { return { ok: false, error: e.message }; }
      }),
      addFile: wrap(({ filePath, savePath, paused } = {}) => {
        if (typeof filePath !== 'string' || !/\.torrent$/i.test(filePath)) return { ok: false, error: 'Choose a .torrent file.' };
        try { return { ok: true, ...addFromFileName(filePath, { savePath, paused }) }; } catch (e) { return { ok: false, error: e.message }; }
      }),
      pickFile: wrap(() => { demoNote('The demo picked a sample .torrent file for you. In the app, your system file picker opens.'); return [`C:\\Users\\you\\Downloads\\${pick(['copper-fields-small-hours-flac', 'silver-lake-nights-1928-1080p', 'pinebrook-os-3.2-desktop-x86_64', 'city-sounds-field-recordings-vol-3'])}.torrent`]; }),
      pickFolder: wrap(() => { demoNote('In the app, your system folder picker opens. The demo picked a folder for you.'); return `${SAVE_PATH}\\Picked folder`; }),
      pause: wrap((list) => { for (const id of ids(list)) { const t = findT(id); if (t) { setPaused(t); queuedByApp.delete(id); } } touch(); return { ok: true }; }),
      resume: wrap((list) => { for (const id of ids(list)) { const t = findT(id); if (t && ['paused', 'error', 'completed'].includes(t.state)) setRunning(t); } touch(); setTimeout(autoTick, 0); return { ok: true }; }),
      move: wrap(({ ids: list = [], machine = 'new' } = {}) => {
        const chosen = S.torrents.filter((t) => list.includes(t.id) && !t.machine);
        if (!chosen.length) return { ok: false, error: 'Pick a download that is on this computer and is not already moving.' };
        for (const t of chosen) {
          if (machine === 'new') attachToMachine(t);
          else if (getM(machine)) { t.machine = machine; t.waiting = true; t.state = 'queued'; }
        }
        touch();
        return { ok: true, moved: chosen.length };
      }),
      remove: wrap(({ ids: list, deleteFiles } = {}) => {
        const gone = ids(list);
        const names = S.torrents.filter((t) => gone.includes(t.id)).map((t) => t.name);
        S.torrents = S.torrents.filter((t) => !gone.includes(t.id));
        for (const id of gone) delete S.auto.goals[id];
        S.auto.stoppedBySeedOff = S.auto.stoppedBySeedOff.filter((id) => !gone.includes(id));
        for (const n of names) note('info', `Removed ${n}${deleteFiles ? ' and its files' : ''}`);
        touch(); return { ok: true };
      }),
      details: wrapThrow((id) => {
        const t = findT(id); if (!t) return null;
        const n = Math.min(12, t.peers);
        const peers = Array.from({ length: n }, (_, i) => {
          const seed = parseInt(t.id.slice(i * 3, i * 3 + 3), 16) || i;
          const net = ['192.0.2', '198.51.100', '203.0.113'][seed % 3];
          return { address: `${net}.${(seed % 230) + 10}:${6881 + (seed % 90)}`, client: D.peerClients[seed % D.peerClients.length], dl: n ? (t.dl / n) * rnd(0.4, 1.6) : 0, up: n ? (t.up / n) * rnd(0.4, 1.6) : 0 };
        });
        const size = t.files.reduce((a, f) => a + f.size, 0);
        return {
          files: t.files.map((f) => ({ index: f.index, name: f.name, size: f.size, progress: f.size ? f.done / f.size : 1, priority: f.priority })),
          peers, trackers: t.trackers.map((x) => ({ ...x })), pieces: Math.ceil(size / t.pieceLength), pieceLength: t.pieceLength,
          infoHash: t.id, comment: t.comment || '', created: new Date(t.addedOn - 86400000).toISOString(),
        };
      }),
      openFolder: wrap((p) => { demoNote(`In the app this opens ${p || 'the folder'} in your file manager.`); return null; }),
    },
    window: {
      control: wrap((action) => {
        if (action === 'maximize') { maximized = !maximized; send('window:state', { maximized }); }
        demoNote(action === 'close' ? 'Close does nothing in the demo. In the app it closes to the tray or asks before quitting.' : 'Window buttons do nothing in the browser demo.');
        return { maximized };
      }),
    },
    machines: {
      list: wrapThrow(() => S.machines.map(publicMachine)),
      tools: wrapThrow(() => ({ ...S.tools })),
      install: wrap(async (tool) => { if (!['multipass', 'vagrant', 'virtualbox', 'vmwareUtility'].includes(tool)) return { ok: false }; await sleep(3000); S.tools[tool] = true; touch(); return { ok: true, out: `${tool} installed (simulated)` }; }),
      create: wrap((o = {}) => machineCreate({ os: ['ubuntu', 'windows'].includes(o.os) ? o.os : 'ubuntu', provider: ['multipass', 'virtualbox', 'vmware', 'hyperv', 'sandbox'].includes(o.provider) ? o.provider : 'multipass', disposable: o.disposable !== false, nordvpn: !!o.nordvpn, purpose: 'shared', name: String(o.name || '').slice(0, 60), cpus: o.cpus, memoryGb: o.memoryGb, diskGb: o.diskGb })),
      destroy: wrap((id) => machineDestroy(String(id))),
      power: wrap(async ({ id, on } = {}) => {
        const m = getM(String(id)); if (!m || m.provider === 'sandbox') return { ok: false, error: 'Windows Sandbox cannot be paused; close it to wipe it.' };
        step(m, on ? 'Starting the download machine' : 'Stopping the download machine'); await sleep(1800);
        step(m, on ? 'Ready' : 'Stopped', on ? 'ready' : 'stopped');
        return { ok: true };
      }),
      setOptions: wrap((o = {}) => {
        const m = S.settings.machines;
        const OPTS = { mode: ['shared', 'per-download'], os: ['ubuntu', 'windows'], provider: ['multipass', 'virtualbox', 'vmware', 'hyperv', 'sandbox'] };
        for (const k of ['mode', 'os', 'provider']) if (OPTS[k].includes(o[k])) m[k] = o[k];
        for (const k of ['disposable', 'nordvpn']) if (typeof o[k] === 'boolean') m[k] = o[k];
        if (o.iso === '' || o.iso === UBUNTU_ISO.id) m.iso = o.iso;
        if (m.provider === 'sandbox') { m.os = 'windows'; m.disposable = true; }
        if (m.provider === 'multipass') m.os = 'ubuntu';
        touch();
        if (m.prefetch !== false) (m.provider === 'virtualbox' && m.iso ? imageJob(m.iso) : ensureImage(m.os, m.provider)).catch(() => {});
        return publicSettings();
      }),
      setVpn: wrap((o = {}) => {
        const v = S.settings.machineVpn; // only "is something saved" flags are kept: the demo never stores what you type
        if (typeof o.token === 'string' && o.token) v.hasToken = true;
        if (typeof o.serviceUser === 'string' && o.serviceUser) v.hasService = true;
        if (typeof o.country === 'string') v.country = o.country.replace(/[^A-Za-z_ ]/g, '').slice(0, 40);
        if (['app', 'openvpn'].includes(o.method)) v.method = o.method;
        if (o.clearOvpn) { v.hasOvpn = false; v.ovpnName = ''; }
        if (o.clear) { v.hasToken = false; v.hasService = false; v.hasOvpn = false; v.ovpnName = ''; }
        // Like the app: machines waiting for NordVPN use a newly saved token right away.
        if (typeof o.token === 'string' && o.token) setTimeout(() => {
          for (const x of S.machines.filter((y) => y.nordvpn && y.os === 'ubuntu' && y.state === 'ready' && y.vpnState !== 'connected')) {
            x.vpnState = 'connected'; x.vpnServer = pick(SERVERS);
            step(x, 'Ready, NordVPN connected with the kill switch on (simulated)', 'ready');
            event({ type: 'machine-vpn', id: x.id, state: 'connected' });
          }
        }, 1500);
        touch();
        return publicSettings();
      }),
      use: wrap(() => { S.settings.engine = 'machines'; touch(); sendStatus(); note('info', 'Download machines are on for new torrents'); if (S.settings.machines.prefetch !== false) ensureImage(S.settings.machines.os, S.settings.machines.provider).catch(() => {}); return publicSettings(); }),
      vpnSignin: wrap((id) => {
        const m = getM(String(id));
        if (!m || m.os !== 'ubuntu') return { ok: false, error: 'Assisted sign-in is for Ubuntu download machines. Windows download machines connect with your access token automatically.' };
        if (m.vpnState === 'connected') return { ok: true, already: true };
        m.vpnState = 'waiting-for-browser';
        step(m, 'Waiting for you to sign in to NordVPN in your browser', 'ready');
        demoNote('Demo: no NordVPN page opens and nothing is signed in. The sign-in finishes by itself in a few seconds.');
        setTimeout(() => {
          if (!getM(m.id) || m.vpnState !== 'waiting-for-browser') return;
          step(m, 'Signed in to NordVPN, connecting', 'ready');
          setTimeout(() => { if (!getM(m.id)) return; m.vpnState = 'connected'; m.vpnServer = pick(SERVERS); step(m, 'Ready, NordVPN connected with the kill switch on (simulated)', 'ready'); event({ type: 'machine-vpn', id: m.id, state: 'connected' }); }, 2200);
        }, 4000);
        return { ok: true, autoCatch: true };
      }),
      setLogin: wrap((o = {}) => {
        const login = (S.settings.machineLogin ||= { hasUbuntu: false, hasWindows: false });
        for (const [os, key] of [['ubuntu', 'hasUbuntu'], ['windows', 'hasWindows']]) {
          if (o.clear === os) login[key] = false;
          if (typeof o[os] === 'string' && o[os]) { if (o[os].length < 8) return { ok: false, error: 'Use at least 8 characters.' }; login[key] = true; } // the demo never keeps what you type
        }
        touch();
        return { ok: true };
      }),
      signIn: wrap((id) => { const m = getM(String(id)); return m ? { ok: true, user: 'mqb', password: 'demo-only-password', ssh: m.os === 'ubuntu' ? 'ssh mqb@127.0.0.1 -p 20222' : '', note: 'Demo: this sign-in does not open anything.' } : { ok: false, error: 'No such download machine.' }; }),
      vpnFile: wrap(() => ({ ok: false, error: 'The browser demo cannot add files. Add your OpenVPN file in the desktop app.' })),
      vpnCallback: wrap(async ({ id, callback } = {}) => {
        const m = getM(String(id)); if (!m) return { ok: false, error: 'No such download machine.' };
        if (!/^nordvpn:\/\/login\?[A-Za-z0-9=&%._~-]{10,2000}$/.test(String(callback || ''))) return { ok: false, error: 'That is not the NordVPN Continue link. It starts with nordvpn://login?' };
        step(m, 'Signed in to NordVPN, connecting', 'ready'); await sleep(1500);
        m.vpnState = 'connected'; m.vpnServer = pick(SERVERS);
        step(m, 'Ready, NordVPN connected with the kill switch on (simulated)', 'ready');
        event({ type: 'machine-vpn', id: m.id, state: 'connected' });
        return { ok: true, connected: true };
      }),
    },
    images: {
      list: wrapThrow(() => imageList()),
      download: wrap(({ os, provider, iso } = {}) => { const id = iso ? UBUNTU_ISO.id : provider === 'multipass' || !provider ? UBUNTU_IMG.id : `${BOXES[os === 'windows' ? 'windows' : 'ubuntu']}@${['virtualbox', 'vmware_desktop', 'hyperv'].includes(provider) ? provider : 'virtualbox'}`; imageJob(id); return { ok: true }; }),
      remove: wrap((id) => { delete S.images[String(id)]; jobs.delete(String(id)); touch(); return { ok: true }; }),
      addIso: wrap(() => ({ ok: false, error: 'The browser demo cannot add files. Add an ISO in the desktop app.' })),
      prefetch: wrap((on) => { S.settings.machines.prefetch = !!on; touch(); if (on) ensureImage(S.settings.machines.os, S.settings.machines.provider).catch(() => {}); return { ok: true }; }),
    },
    feature: async (id, action, ...args) => {
      await latency();
      const fn = FEATURES[id]?.[action];
      if (!fn) return { ok: false, error: 'Unknown feature action.' };
      try { return clone(await fn(...args)); } catch (e) { return { ok: false, error: e.message }; }
    },
    share: async (channel, args) => {
      await latency();
      const fn = SHARE[channel];
      if (!fn) return { ok: false, message: 'Unknown share action.' };
      try { return clone(await fn(args ?? {})); } catch (e) { return { ok: false, code: 'START_FAILED', message: e.message }; }
    },
    call: async (channel, ...args) => {
      await latency();
      const fn = CORE[channel];
      if (!fn) return { ok: false, error: 'Unknown action.' };
      try { return clone(await fn(...args)); } catch (e) { return { ok: false, error: e.message }; }
    },
    createTorrent: wrap(async (opts = {}) => {
      demoNote('In the app, your system file picker opens. The demo shares a made-up folder.');
      await sleep(1200);
      const name = opts.name || 'My holiday field recordings (CC BY 4.0)';
      const hash = hashOf(`${name}:${now()}`);
      const t = makeTorrent({ name, hash, state: 'seeding', progress: 1, size: rnd(120, 900) * MB, files: [[`${name}/recording-01.wav`, 84 * MB], [`${name}/recording-02.wav`, 61 * MB], [`${name}/notes.txt`, 3 * KB]], comment: opts.comment || '', trackers: opts.trackers?.length ? opts.trackers : D.trackers, peers: 0, seeds: 0, savePath: `${SAVE_PATH}\\Shared` });
      t.created = true; t.tags = ['created']; t.peers = 0;
      S.torrents.push(t); touch();
      note('info', `Created and seeding: ${name}`);
      download(`${name}.torrent`, te.encode(torrentFileFor(t)), 'application/x-bittorrent');
      return { ok: true, id: t.id, magnet: t.magnet, name, savedTo: `${name}.torrent (your browser's downloads)` };
    }),
    saveFile: wrap(({ name, base64, text, mime } = {}) => {
      const data = base64 ? Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)) : String(text ?? '');
      download(name || 'export', data, mime || (base64 ? 'application/octet-stream' : 'text/plain'));
      return { ok: true, path: name };
    }),
    exportSettings: wrap(() => { const { qbt, ...rest } = clone(S.settings); return { ...rest, qbt: { url: qbt.url, username: qbt.username }, automation: clone(S.auto) }; }),
    importSettings: wrap((data = {}) => {
      if (typeof data !== 'object' || !data) return { ok: false, error: 'That is not a settings file.' };
      const d = SETTINGS_DEFAULTS();
      const keep = S.settings.qbt.hasPassword;
      S.settings = { ...d, ...data, qbt: { ...d.qbt, ...(data.qbt || {}), hasPassword: keep }, appearance: { ...d.appearance, ...(data.appearance || {}) }, limits: { ...d.limits, ...(data.limits || {}) }, machines: { ...d.machines, ...(data.machines || {}) }, machineVpn: { ...S.settings.machineVpn } };
      delete S.settings.automation; delete S.settings.isMagnetHandler;
      appliedKey = null; touch(); sendStatus();
      return { ok: true };
    }),
    pathForFile: (file) => `C:\\Users\\you\\Downloads\\${(file && file.name) || 'file.torrent'}`,
    onArrival: on('arrival'),
    onEngineEvent: on('engine:event'),
    onEngineStatus: on('engine:status'),
    onWindowState: on('window:state'),
  };
  window.mqb = mqb;

  // ---------- clocks ----------
  setInterval(() => { try { engineTick(); machinesTick(); sharesTick(); } catch (e) { console.warn('demo tick', e); } }, 1000);
  setInterval(() => { try { autoTick(); } catch (e) { console.warn('demo automation', e); } }, 2000);
  setTimeout(autoTick, 300);

  // ---------- the demo banner ----------
  const BAR_CSS = `
  html.mqb-demo .app { height: calc(100vh - var(--mqb-demo-h, 0px)); }
  html.mqb-demo .drawer, html.mqb-demo .a11y-panel { margin-top: var(--mqb-demo-h, 0px); }
  .mqb-demo-bar { position: relative; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 6px 12px 6px 16px; min-height: 40px; box-sizing: border-box;
    background: color-mix(in oklab, var(--accent, #7C5CFF) 22%, var(--surface, #16171f)); color: var(--text, #fff); border-bottom: 1px solid color-mix(in oklab, var(--accent, #7C5CFF) 45%, transparent); font: 13px/1.4 var(--font, system-ui, sans-serif); }
  .mqb-demo-bar[hidden] { display: none; }
  .mqb-demo-bar p { margin: 0; flex: 1 1 320px; min-width: 0; }
  .mqb-demo-bar b { font-weight: 700; }
  .mqb-demo-bar a { color: inherit; font-weight: 700; text-underline-offset: 3px; }
  .mqb-demo-note { flex: 1 1 240px; min-width: 0; color: var(--text, #fff); font-style: italic; opacity: .9; }
  .mqb-demo-note:empty { display: none; }
  .mqb-demo-acts { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .mqb-demo-acts button, .mqb-demo-acts a { height: 30px; padding: 0 12px; border-radius: 999px; border: 1px solid color-mix(in oklab, var(--text, #fff) 28%, transparent); background: color-mix(in oklab, var(--surface, #16171f) 70%, transparent);
    color: inherit; font: 600 12.5px/1 var(--font, system-ui, sans-serif); cursor: pointer; display: inline-flex; align-items: center; text-decoration: none; }
  .mqb-demo-acts button:hover, .mqb-demo-acts a:hover { border-color: var(--accent, #7C5CFF); }
  .mqb-demo-acts button:focus-visible, .mqb-demo-acts a:focus-visible, .mqb-demo-bar p a:focus-visible { outline: 2px solid var(--text, #fff); outline-offset: 2px; }
  .mqb-demo-acts [data-demo="hide"] { width: 30px; padding: 0; justify-content: center; font-size: 16px; }
  .mqb-demo-acts [data-armed="1"] { background: var(--err, #ff5d6c); border-color: transparent; color: #fff; }
  .motion .mqb-demo-bar { animation: mqb-demo-in .45s cubic-bezier(.2, .9, .3, 1.2) both; }
  @keyframes mqb-demo-in { from { transform: translateY(-100%); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .mqb-demo-bar { animation: none !important; } }
  `;
  function setupBar() {
    const style = document.createElement('style'); style.id = 'mqb-demo-css'; style.textContent = BAR_CSS; document.head.appendChild(style);
    let bar = document.getElementById('mqb-demo-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'mqb-demo-bar'; bar.className = 'mqb-demo-bar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Demo');
      bar.innerHTML = '<p><b>Demo</b> — runs in your browser, nothing is downloaded or uploaded. <a href="../../index.html#download">Download the app</a></p><span class="mqb-demo-note" id="mqb-demo-note" role="status" aria-live="polite"></span><div class="mqb-demo-acts"><button type="button" data-demo="tour">Take the tour</button><button type="button" data-demo="setup">Show setup</button><button type="button" data-demo="reset">Reset demo</button><a href="../../index.html">Back to the site</a><button type="button" data-demo="hide" aria-label="Hide the demo bar" title="Hide the demo bar">×</button></div>';
      document.body.prepend(bar);
    }
    const root = document.documentElement;
    root.classList.add('mqb-demo');
    const measure = () => root.style.setProperty('--mqb-demo-h', `${bar.hidden ? 0 : bar.offsetHeight}px`);
    measure();
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(bar);
    addEventListener('resize', measure);
    const later = (fn, what) => { if (typeof fn === 'function') fn(); else demoNote(`${what} is still loading. Try again in a moment.`); };
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-demo]'); if (!b) return;
      const act = b.dataset.demo;
      if (act === 'tour') later(window.__mqbStartTour && (() => window.__mqbStartTour()), 'The tour');
      if (act === 'setup') later(window.__mqbStartOnboarding, 'The setup wizard');
      if (act === 'hide') { bar.hidden = true; measure(); document.getElementById('btn-add')?.focus(); }
      if (act === 'reset') {
        if (b.dataset.armed !== '1') {
          b.dataset.armed = '1'; b.textContent = 'Press again to reset';
          demoNote('Reset clears every demo change and your demo preferences in this browser.');
          setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = 'Reset demo'; } }, 4000);
          return;
        }
        resetting = true;
        for (const st of [localStorage, sessionStorage]) {
          try { for (const k of Object.keys(st)) if (k.startsWith('mqb.')) st.removeItem(k); } catch { /* storage off */ }
        }
        location.reload();
      }
    });
  }
  if (document.body) setupBar(); else document.addEventListener('DOMContentLoaded', setupBar);
})();
