import { api } from './bridge.js';
import { parseMagnet } from '../shared/magnet.js';
import { renderVpnCard, updateVpnBanner } from './vpn.js';
import { setupFeatures } from './features.js';
import { attachRegexBuilder } from './regex-builder.js';
import { setupMachines } from './machines.js';
import { openShare } from './share.js';
import { initFeatures, renderTools, renderExtras, featureCommands } from './features/index.js';

// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
const bytes = (n) => { n = +n || 0; let i = 0; while (n >= 1024 && i < UNITS.length - 1) { n /= 1024; i++; } return `${n.toFixed(n < 10 && i ? 1 : 0)} ${UNITS[i]}`; };
const speed = (n) => `${bytes(n)}/s`;
const eta = (s) => { if (s == null || s < 0) return '∞'; if (s < 60) return `${s}s`; if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`; if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`; return `${Math.floor(s / 86400)}d`; };
const pct = (p) => `${Math.floor((p || 0) * 1000) / 10}%`;
const icon = (d, extra = '') => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true" ${extra}><path d="${d}"/></svg>`;
const I = {
  all: 'M4 6h16M4 12h16M4 18h16', down: 'M12 4v16m0 0-6-6m6 6 6-6', up: 'M12 20V4m0 0-6 6m6-6 6 6', pause: 'M9 5v14M15 5v14', play: 'M7 4l13 8-13 8z',
  done: 'M20 6 9 17l-5-5', err: 'M12 8v5m0 3h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0', stall: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  file: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6', folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  magnet: 'M6 15V7a6 6 0 0 1 12 0v8M6 11h4M14 11h4M6 15a6 6 0 0 0 12 0', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  info: 'M12 16v-5m0-3h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', x: 'M6 6l12 12M18 6 6 18', bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9', tag: 'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01',
};

// ---------- state ----------
const S = {
  torrents: [], stats: { dl: 0, up: 0, dhtNodes: 0 }, engine: { ok: false, name: 'Starting engine' },
  filter: 'all', category: null, search: '', regex: false, sort: 'added', selected: new Set(), focus: null, detailsTab: 'overview', showDetails: true,
  history: [], settings: null, info: null, notifications: [], seen: new Set(), detailsCache: null,
};
const FILTERS = [
  ['all', 'All', I.all, () => true], ['downloading', 'Downloading', I.down, (t) => ['downloading', 'metadata', 'stalled', 'queued', 'checking'].includes(t.state) && t.progress < 1],
  ['seeding', 'Seeding', I.up, (t) => t.state === 'seeding'], ['paused', 'Paused', I.pause, (t) => t.state === 'paused'],
  ['completed', 'Completed', I.done, (t) => t.progress >= 1], ['error', 'Errored', I.err, (t) => t.state === 'error'],
];
const SORTS = [['added', 'Newest'], ['name', 'Name'], ['progress', 'Progress'], ['dlspeed', 'Speed'], ['size', 'Size']];

// ---------- appearance ----------
// ---------- sounds (synthesised, no files) ----------
const Sound = {
  ctx: null,
  play(kind) {
    const a = S.settings?.appearance || {};
    if (a.sounds === false) return;
    try {
      this.ctx ||= new AudioContext();
      const vol = Math.max(0, Math.min(1, (a.volume ?? 60) / 100)) * 0.25;
      const notes = { add: [[660, 0], [880, 0.08]], done: [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]], error: [[220, 0], [196, 0.12]], invalid: [[300, 0], [240, 0.09]], click: [[1200, 0]] }[kind] || [];
      const t0 = this.ctx.currentTime;
      for (const [f, at] of notes) {
        const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
        o.type = kind === 'error' || kind === 'invalid' ? 'triangle' : 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0, t0 + at); g.gain.linearRampToValueAtTime(vol, t0 + at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.22);
        o.connect(g).connect(this.ctx.destination); o.start(t0 + at); o.stop(t0 + at + 0.25);
      }
    } catch { /* audio unavailable */ }
  },
};

function applyAppearance(a = {}) {
  const root = document.documentElement;
  root.style.fontSize = `${Math.max(85, Math.min(150, a.textSize ?? 100)) / 100 * 14}px`;
  const name = (a.displayName || '').trim() || 'Material qBittorrent';
  document.querySelector('.titlebar .brand').lastChild.nodeValue = name;
  document.title = name;
  root.style.setProperty('--accent', a.accent || '#7C5CFF');
  const theme = a.theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : (a.theme || 'dark');
  root.dataset.theme = theme;
  root.dataset.motion = a.motion || 'system';
  root.dataset.density = a.density || 'comfortable';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const on = a.motion === 'on' || (a.motion !== 'off' && !reduce);
  root.classList.toggle('motion', on);
}

// ---------- toasts + notification centre ----------
function notify(kind, title, body, { burst = false } = {}) {
  Sound.play(kind === 'bad' ? 'error' : burst ? 'done' : kind === 'ok' ? 'add' : 'click');
  S.notifications.unshift({ kind, title, body, at: new Date() });
  S.notifications = S.notifications.slice(0, 100);
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
  el.innerHTML = `<span class="ti">${icon(kind === 'bad' ? I.err : kind === 'ok' ? I.done : I.info)}</span><div><b>${esc(title)}</b><span>${esc(body)}</span></div><button class="iconbtn x" aria-label="Dismiss">${icon(I.x)}</button>`;
  if (burst) {
    const b = document.createElement('div');
    b.className = 'burst';
    for (let i = 0; i < 14; i++) {
      const p = document.createElement('i');
      const a = (i / 14) * Math.PI * 2;
      p.style.setProperty('--dx', `${Math.cos(a) * 90}px`);
      p.style.setProperty('--dy', `${Math.sin(a) * 60}px`);
      p.style.background = i % 2 ? 'var(--accent)' : 'var(--ok)';
      b.appendChild(p);
    }
    el.appendChild(b);
  }
  const close = () => { el.classList.add('leaving'); setTimeout(() => el.remove(), 300); };
  el.querySelector('.x').onclick = close;
  $('#toasts').appendChild(el);
  setTimeout(close, kind === 'bad' ? 9000 : 5000);
  if (!$('#drawer').hidden) renderDrawer();
}
function renderDrawer() {
  const d = $('#drawer');
  d.innerHTML = `<h2>Notifications<button class="iconbtn" style="margin-left:auto" id="drawer-clear" aria-label="Clear all">${icon(I.trash)}</button><button class="iconbtn" id="drawer-close" aria-label="Close">${icon(I.x)}</button></h2>` +
    (S.notifications.length ? S.notifications.map((n) => `<div class="item"><b>${esc(n.title)}</b><div>${esc(n.body)}</div><time>${n.at.toLocaleString()}</time></div>`).join('') : '<p style="color:var(--muted)">Nothing yet. Finished downloads and problems show up here.</p>');
  $('#drawer-clear').onclick = () => { S.notifications = []; renderDrawer(); };
  $('#drawer-close').onclick = () => (d.hidden = true);
}

// ---------- filtering ----------
function visible() {
  let list = S.torrents;
  const f = FILTERS.find((x) => x[0] === S.filter);
  list = list.filter(f[3]);
  if (S.category) list = list.filter((t) => t.category === S.category);
  $('#regex-bad').hidden = true;
  if (S.search) {
    let test;
    if (S.regex) {
      try { const re = new RegExp(S.search, 'i'); test = (s) => re.test(s); }
      catch { $('#regex-bad').hidden = false; test = () => true; }
    } else {
      const q = S.search.toLowerCase();
      test = (s) => s.toLowerCase().includes(q);
    }
    list = list.filter((t) => test(t.name) || test(t.id) || t.tags.some(test) || test(t.category || ''));
  }
  const key = S.sort;
  list = [...list].sort((a, b) => key === 'name' ? a.name.localeCompare(b.name) : key === 'added' ? b.addedOn - a.addedOn : (b[key] || 0) - (a[key] || 0));
  return list;
}

// ---------- render: rail ----------
function renderRail() {
  const cats = [...new Set(S.torrents.map((t) => t.category).filter(Boolean))];
  const col = (k) => (S.collapsed?.[k] ? 'true' : 'false');
  $('#rail').innerHTML = `<h3><button class="railhead" data-collapse="status" aria-expanded="${col('status') === 'false'}">Status</button></h3>` + (S.collapsed?.status ? '' : FILTERS.map(([id, label, ic, fn]) =>
    `<button data-filter="${id}" aria-pressed="${S.filter === id}">${icon(ic)}${label}<span class="n">${S.torrents.filter(fn).length}</span></button>`).join('')) +
    (cats.length ? `<h3><button class="railhead" data-collapse="cats" aria-expanded="${!S.collapsed?.cats}">Categories</button></h3>` + (S.collapsed?.cats ? '' : cats.map((c) => `<button data-cat="${esc(c)}" aria-pressed="${S.category === c}">${icon(I.tag)}${esc(c)}<span class="n">${S.torrents.filter((t) => t.category === c).length}</span></button>`).join('')) : '');
  $('#tab-count').textContent = S.torrents.length;
}
$('#rail').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.collapse) { S.collapsed = { ...(S.collapsed || {}), [b.dataset.collapse]: !S.collapsed?.[b.dataset.collapse] }; try { localStorage.setItem('mqb.collapsed', JSON.stringify(S.collapsed)); } catch {} return renderRail(); }
  if (b.dataset.filter) { S.filter = b.dataset.filter; S.category = null; }
  if (b.dataset.cat) S.category = S.category === b.dataset.cat ? null : b.dataset.cat;
  renderAll(true);
});

// ---------- render: list ----------
let lastIds = new Set();
function stateIcon(t) {
  return t.state === 'error' ? I.err : t.state === 'paused' ? I.pause : t.progress >= 1 ? (t.state === 'seeding' ? I.up : I.done) : t.state === 'stalled' ? I.stall : I.down;
}
function renderList(animate) {
  const list = visible();
  const el = $('#list');
  if (!S.engine.ok && !S.torrents.length) {
    el.innerHTML = S.engine.error
      ? emptyState(I.err, 'The engine is not running', S.engine.error, '<button class="btn primary" data-act="open-engine">Open engine settings</button><button class="btn" data-act="retry-engine">Try again</button>')
      : [0, 1, 2, 3, 4].map(() => '<div class="skeleton" aria-hidden="true"></div>').join('') + '<span class="sr-only">Loading torrents</span>';
    return;
  }
  if (!list.length) {
    el.innerHTML = S.torrents.length
      ? emptyState(I.stall, 'Nothing matches', 'No torrent fits this filter or search. Clear them to see everything.', '<button class="btn" data-act="clear-filter">Clear filters</button>')
      : emptyState(I.magnet, 'No torrents yet', 'Add a magnet link, open a .torrent file, or click a magnet link in your browser.', '<button class="btn primary" data-act="add">Add torrent</button><button class="btn" data-act="paste">Paste magnet</button>');
    return;
  }
  const ids = new Set(list.map((t) => t.id));
  el.innerHTML = `<div class="head" aria-hidden="true"><span></span><span>Name</span><span style="text-align:right">Down / Up</span><span style="text-align:right">Size</span><span class="col-eta" style="text-align:right">ETA</span><span class="col-ratio" style="text-align:right">Ratio</span></div>` +
    list.map((t) => {
      const cls = t.state === 'error' ? 'err' : t.progress >= 1 ? (t.state === 'seeding' ? 'seed' : 'done') : '';
      const active = t.dlspeed > 0 || t.state === 'metadata' ? 'active' : '';
      return `<button class="row ${animate || !lastIds.has(t.id) ? 'enter' : ''}" role="option" data-id="${t.id}" aria-selected="${S.selected.has(t.id)}">
        <span class="ico" style="--p:${t.progress.toFixed(4)};--ring:${t.state === 'error' ? 'var(--err)' : t.progress >= 1 ? (t.state === 'seeding' ? 'var(--up)' : 'var(--ok)') : 'var(--accent)'}" aria-hidden="true">${icon(stateIcon(t))}</span>
        <span style="min-width:0"><span class="name">${esc(t.name)}</span>
          <span class="sub"><span class="state ${t.state}">${esc(t.state)}</span><span>${pct(t.progress)}</span><span>${t.peers} peers</span>${t.category ? `<span>${esc(t.category)}</span>` : ''}${GOALS[t.id] ? `<span class="state ${GOALS[t.id].reached ? 'seeding' : 'metadata'}">${GOALS[t.id].reached ? `Paused at ${goalText(GOALS[t.id])}` : `Goal ${goalText(GOALS[t.id])}`}</span>` : ''}</span>
          <span class="bar ${cls} ${active}"><i style="width:${(t.progress * 100).toFixed(2)}%"></i></span></span>
        <span class="num"><span class="dl" style="display:block;color:var(--text)">↓ ${speed(t.dlspeed)}</span><span style="color:var(--up)">↑ ${speed(t.upspeed)}</span></span>
        <span class="num">${bytes(t.size)}</span><span class="num col-eta">${t.progress >= 1 ? '-' : eta(t.eta)}</span><span class="num col-ratio">${(t.ratio || 0).toFixed(2)}</span></button>`;
    }).join('');
  lastIds = ids;
}
function emptyState(ic, title, body, acts) {
  return `<div class="empty"><div><div class="art"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ic}"/></svg></div><h2>${esc(title)}</h2><p>${esc(body)}</p><div class="acts">${acts}</div></div></div>`;
}
$('#list').addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act) return actions[act]?.();
  const row = e.target.closest('.row');
  if (!row) return;
  const id = row.dataset.id;
  if (e.ctrlKey || e.metaKey) S.selected.has(id) ? S.selected.delete(id) : S.selected.add(id);
  else if (e.shiftKey && S.focus) {
    const ids = visible().map((t) => t.id);
    const [a, b] = [ids.indexOf(S.focus), ids.indexOf(id)].sort((x, y) => x - y);
    ids.slice(a, b + 1).forEach((x) => S.selected.add(x));
  } else S.selected = new Set([id]);
  S.focus = id;
  S.detailsCache = null;
  renderList(false);
  renderDetails(true);
});
$('#list').addEventListener('dblclick', (e) => {
  const t = S.torrents.find((x) => x.id === e.target.closest('.row')?.dataset.id);
  if (t) api.torrents.openFolder(t.savePath);
});
$('#list').addEventListener('contextmenu', (e) => {
  const row = e.target.closest('.row');
  if (!row) return;
  e.preventDefault();
  if (!S.selected.has(row.dataset.id)) { S.selected = new Set([row.dataset.id]); S.focus = row.dataset.id; renderList(false); renderDetails(true); }
  openMenu(e.clientX, e.clientY, [
    ['Resume', I.play, 'Ctrl+R', () => actions.resume()], ['Pause', I.pause, 'Ctrl+P', () => actions.pause()], null,
    ['Copy magnet link', I.copy, 'Ctrl+M', () => actions.copyMagnet()], ['Share link…', I.magnet, '', () => actions.share()], ['Copy info hash', I.copy, '', () => actions.copyHash()],
    ['Open folder', I.folder, 'Enter', () => actions.openFolder()], ['Export .torrent', I.file, '', () => actions.exportTorrent()], ['Force recheck', I.stall, '', () => actions.recheck()], ['Reannounce', I.up, '', () => actions.reannounce()], null, ['Remove…', I.trash, 'Del', () => actions.remove()],
  ]);
});

// ---------- render: details ----------
async function renderDetails(reload) {
  const panel = $('#details');
  $('#view-transfers').classList.toggle('no-details', !S.showDetails);
  panel.hidden = !S.showDetails;
  if (!S.showDetails) return;
  const t = S.torrents.find((x) => x.id === S.focus);
  if (!t) {
    panel.innerHTML = `<div class="empty"><div><div class="art">${icon(I.info)}</div><h2 style="font-size:20px">Pick a torrent</h2><p>Its files, peers, trackers and speed appear here.</p></div></div>`;
    return;
  }
  if (reload || !S.detailsCache || S.detailsCache.id !== t.id) {
    try { S.detailsCache = { id: t.id, data: await api.torrents.details(t.id) }; } catch { S.detailsCache = { id: t.id, data: null }; }
  }
  const d = S.detailsCache.data || { files: [], peers: [], trackers: [] };
  const circ = 2 * Math.PI * 36;
  const tabs = [['overview', 'Overview'], ['files', `Files ${d.files.length}`], ['peers', `Peers ${d.peers.length}`], ['trackers', `Trackers ${d.trackers.length}`]];
  let body = '';
  if (S.detailsTab === 'overview') {
    body = `<div class="actions">${t.state === 'paused' ? `<button class="btn primary" data-act="resume">${icon(I.play)}Resume</button>` : `<button class="btn" data-act="pause">${icon(I.pause)}Pause</button>`}
      <button class="btn" data-act="copyMagnet">${icon(I.magnet)}Copy magnet</button><button class="btn" data-act="openFolder">${icon(I.folder)}Folder</button><button class="btn danger" data-act="remove">${icon(I.trash)}Remove</button></div>
      <div class="setting" style="padding:8px 0;border:0"><span class="lbl">Download goal</span><p class="help">${GOALS[t.id]?.reached ? `Paused at its goal of ${goalText(GOALS[t.id])}. Press Resume to finish the rest.` : GOALS[t.id] ? `Pauses at ${goalText(GOALS[t.id])}, keeping everything downloaded.` : t.progress >= 1 ? 'Finished.' : 'Download everything, or stop part-way and finish later.'}</p>
        <div class="ctl" style="flex-wrap:wrap"><div class="seg" id="d-goal" role="group" aria-label="Download goal">${[['none', 'All'], ['percent', '%'], ['bytes', 'GB']].map(([g, l]) => `<button data-dg="${g}" aria-pressed="${(GOALS[t.id]?.type || 'none') === g}">${l}</button>`).join('')}</div><label class="sr-only" for="d-goal-v">Goal amount</label><input class="field" id="d-goal-v" type="number" min="0.5" step="0.5" style="min-width:90px;width:100px" value="${GOALS[t.id] ? (GOALS[t.id].type === 'percent' ? GOALS[t.id].value : +(GOALS[t.id].value / 1073741824).toFixed(2)) : ''}" ${GOALS[t.id] ? '' : 'hidden'}><button class="btn" id="d-goal-set" ${GOALS[t.id] ? '' : 'hidden'}>Set</button></div></div>
      <div class="setting" style="padding:8px 0;border:0"><span class="lbl">Speed limit for this torrent</span><p class="help">${t.dlLimit > 0 || t.upLimit > 0 ? `Now ↓ ${t.dlLimit > 0 ? speed(t.dlLimit) : 'no limit'} · ↑ ${t.upLimit > 0 ? speed(t.upLimit) : 'no limit'}` : 'No limit of its own.'}</p>
        <div class="ctl"><label class="sr-only" for="d-dl">Download KB/s</label><input class="field" id="d-dl" type="number" min="0" placeholder="↓ KB/s" value="${t.dlLimit > 0 ? Math.round(t.dlLimit / 1024) : ''}" style="min-width:0;width:100px"><label class="sr-only" for="d-up">Upload KB/s</label><input class="field" id="d-up" type="number" min="0" placeholder="↑ KB/s" value="${t.upLimit > 0 ? Math.round(t.upLimit / 1024) : ''}" style="min-width:0;width:100px"><button class="btn" id="d-lim-set">Set</button></div></div>
      <dl class="kv"><dt>Progress</dt><dd>${pct(t.progress)} · ${bytes(t.size * t.progress)} of ${bytes(t.size)}</dd><dt>Left</dt><dd>${bytes(Math.max(0, t.size * (1 - t.progress)))}</dd><dt>Speed</dt><dd>↓ ${speed(t.dlspeed)} · ↑ ${speed(t.upspeed)}</dd><dt>Time left</dt><dd>${t.progress >= 1 ? 'done' : eta(t.eta)}</dd><dt>Peers</dt><dd>${t.peers}</dd><dt>State</dt><dd>${esc(t.state)}</dd></dl>
      <div class="setting" style="padding:8px 0;border:0"><label for="d-cat">Category</label><p class="help">Group torrents in the side rail.</p><div class="ctl"><input class="field" id="d-cat" list="cat-list" style="min-width:150px" value="${esc(t.category)}"><datalist id="cat-list">${[...new Set(S.torrents.map((x) => x.category).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div></div>
      <div><span style="font-weight:600">Tags</span><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${t.tags.map((g) => `<span class="tagchip">${esc(g)}<button data-rmtag="${esc(g)}" aria-label="Remove tag ${esc(g)}">×</button></span>`).join('')}<input class="field" id="d-tag" placeholder="Add tag" style="min-width:110px;height:30px"></div></div>
      <div class="setting" style="padding:8px 0"><span class="lbl">Sequential download</span><p class="help">Download in order, useful for previewing media.</p><div class="ctl"><button class="switch" role="switch" id="d-seq" aria-checked="${!!t.sequential}" aria-label="Sequential download"></button></div></div>
      <div class="actions"><button class="btn" data-act="recheck">Force recheck</button><button class="btn" data-act="reannounce">Reannounce</button><button class="btn" data-act="exportTorrent">Export .torrent</button></div>
      <div class="row2" style="margin:0"><label class="sr-only" for="d-trackers">Tracker addresses</label><input class="field" id="d-trackers" placeholder="udp://tracker…/announce (space separated)" style="flex:1 1 200px;min-width:0"><button class="btn" data-act="addTrackers">Add trackers</button></div>
      <dl class="kv"><dt>Size</dt><dd>${bytes(t.size)}</dd><dt>Downloaded</dt><dd>${bytes(t.downloaded)}</dd><dt>Uploaded</dt><dd>${bytes(t.uploaded)}</dd><dt>Ratio</dt><dd>${(t.ratio || 0).toFixed(3)}</dd>
      <dt>Save path</dt><dd class="mono">${esc(t.savePath)}</dd><dt>Added</dt><dd>${new Date(t.addedOn).toLocaleString()}</dd><dt>Info hash</dt><dd class="mono">${esc(t.id)}</dd>
      <dt>Pieces</dt><dd>${d.pieces || 0} × ${bytes(d.pieceLength)}</dd>${d.comment ? `<dt>Comment</dt><dd>${esc(d.comment)}</dd>` : ''}${t.error ? `<dt>Error</dt><dd style="color:var(--err)">${esc(t.error)}</dd>` : ''}</dl>`;
  } else if (S.detailsTab === 'files') {
    const PR = S.engine.kind === 'qbittorrent' ? [[0, 'Skip'], [1, 'Normal'], [6, 'High'], [7, 'Max']] : [[0, 'Skip'], [1, 'Download']];
    body = d.files.length ? d.files.map((f) => `<div class="item"><div style="display:flex;gap:8px;align-items:center"><span style="flex:1;word-break:break-all">${esc(f.name)}</span><span class="mono">${bytes(f.size)}</span></div><div style="display:flex;gap:10px;align-items:center;margin-top:6px"><div class="bar ${f.progress >= 1 ? 'done' : ''}" style="flex:1;margin:0"><i style="width:${(f.progress * 100).toFixed(1)}%"></i></div><span class="prio" role="group" aria-label="Priority for ${esc(f.name)}">${PR.map(([v, l]) => `<button data-prio="${v}" data-file="${f.index ?? 0}" aria-pressed="${(f.priority ?? 1) === v || (v === 1 && f.priority > 1 && PR.length === 2)}">${l}</button>`).join('')}</span></div></div>`).join('') : '<p style="color:var(--muted)">Files appear once the torrent metadata has arrived.</p>';
  } else if (S.detailsTab === 'peers') {
    body = d.peers.length ? d.peers.map((p) => `<div class="item" style="display:flex;gap:8px;align-items:center"><span class="mono" style="flex:1">${esc(p.address)}</span><span style="color:var(--muted)">${esc(p.client)}</span><span class="mono">↓${speed(p.dl)} ↑${speed(p.up)}</span></div>`).join('') : '<p style="color:var(--muted)">No connected peers right now.</p>';
  } else {
    body = d.trackers.length ? d.trackers.map((tr) => `<div class="item"><div class="mono" style="word-break:break-all">${esc(tr.url)}</div><span style="color:var(--muted)">${esc(tr.status)}</span></div>`).join('') : '<p style="color:var(--muted)">This torrent relies on DHT and peer exchange only.</p>';
  }
  panel.innerHTML = `<header><h2>${esc(t.name)}</h2><div class="ring"><svg viewBox="0 0 84 84" aria-hidden="true"><circle class="track" cx="42" cy="42" r="36"/><circle class="val" cx="42" cy="42" r="36" stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - t.progress)}" style="stroke:${t.progress >= 1 ? 'var(--ok)' : 'var(--accent)'}"/></svg>
    <div><div class="pct">${pct(t.progress)}</div><div style="color:var(--muted)">↓ ${speed(t.dlspeed)} · ↑ ${speed(t.upspeed)} · ETA ${t.progress >= 1 ? 'done' : eta(t.eta)}</div></div></div></header>
    <nav class="subtabs" role="tablist">${tabs.map(([id, l]) => `<button role="tab" data-dtab="${id}" aria-selected="${S.detailsTab === id}">${l}</button>`).join('')}</nav><div class="body">${body}</div>`;
}
$('#details').addEventListener('click', (e) => {
  const tab = e.target.closest('[data-dtab]');
  if (tab) { S.detailsTab = tab.dataset.dtab; return renderDetails(true); }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act) return actions[act]?.();
  const pr = e.target.closest('[data-prio]');
  if (pr) return api.call('torrents:file-priority', { id: S.focus, index: +pr.dataset.file, priority: +pr.dataset.prio }).then((r) => { if (r?.ok === false) notify('bad', 'Could not change the priority', r.error); renderDetails(true); });
  const rm = e.target.closest('[data-rmtag]');
  if (rm) { const t = S.torrents.find((x) => x.id === S.focus); return api.call('torrents:set-tags', { ids: [S.focus], tags: t.tags.filter((g) => g !== rm.dataset.rmtag) }).then(refresh); }
  const dg = e.target.closest('[data-dg]');
  if (dg) {
    $('#d-goal').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === dg));
    if (dg.dataset.dg === 'none') return api.call('goals:set', { ids: [S.focus], type: 'none' }).then(() => { notify('ok', 'Goal removed', 'The whole torrent will download.'); loadGoals().then(() => renderDetails(true)); });
    $('#d-goal-v').hidden = $('#d-goal-set').hidden = false;
    $('#d-goal-v').value = dg.dataset.dg === 'percent' ? 50 : 10;
    return $('#d-goal-v').focus();
  }
  if (e.target.id === 'd-lim-set') {
    const dl = (+$('#d-dl').value || 0) * 1024; const up = (+$('#d-up').value || 0) * 1024;
    return api.call('torrents:limits', { ids: selectedIds(), dl, up }).then((r) => { notify(r?.ok === false ? 'bad' : 'ok', r?.ok === false ? 'Limit not set' : 'Speed limit set', r?.error || (dl || up ? `${dl ? `↓ ${dl / 1024} KB/s ` : ''}${up ? `↑ ${up / 1024} KB/s` : ''}` : 'No limit')); refresh(); });
  }
  if (e.target.id === 'd-goal-set') {
    const type = $('#d-goal [aria-pressed="true"]').dataset.dg;
    const v = +$('#d-goal-v').value;
    return api.call('goals:set', { ids: selectedIds(), type, value: type === 'percent' ? v : Math.round(v * 1073741824) }).then((r) => { notify(r?.ok === false ? 'bad' : 'ok', r?.ok === false ? 'Goal not set' : 'Download goal set', r?.error || (type === 'percent' ? `Pauses at ${v}%` : `Pauses after ${v} GB`)); loadGoals().then(() => renderDetails(true)); });
  }
  if (e.target.id === 'd-seq') { const v = e.target.getAttribute('aria-checked') !== 'true'; e.target.setAttribute('aria-checked', v); api.call('torrents:sequential', { ids: [S.focus], on: v }); }
});
$('#details').addEventListener('change', (e) => {
  if (e.target.id === 'd-cat') api.call('torrents:set-category', { ids: selectedIds(), category: e.target.value.trim() }).then(() => { notify('ok', 'Category set', e.target.value || 'none'); refresh(); });
});
$('#details').addEventListener('keydown', (e) => {
  if (e.target.id === 'd-tag' && e.key === 'Enter' && e.target.value.trim()) {
    const t = S.torrents.find((x) => x.id === S.focus);
    api.call('torrents:set-tags', { ids: [S.focus], tags: [...t.tags, e.target.value.trim()] }).then(refresh);
  }
});

// ---------- actions ----------
const selectedIds = () => (S.selected.size ? [...S.selected] : S.focus ? [S.focus] : []);
const actions = {
  add: () => openAdd(''),
  paste: async () => { let txt = ''; try { txt = await navigator.clipboard.readText(); } catch { /* permission */ } openAdd(txt); },
  pause: async () => { await api.torrents.pause(selectedIds()); refresh(); },
  resume: async () => { await api.torrents.resume(selectedIds()); refresh(); },
  remove: () => { const ids = selectedIds(); if (!ids.length) return; confirmRemove(ids); },
  share: () => { if (api.hosted || !window.mqb?.share) return notify('info', 'Share links need the desktop app', ''); const t = S.torrents.find((x) => x.id === S.focus); if (!t) return notify('info', 'Select a torrent first', ''); openShare(FBASE, { id: t.id, name: t.name }); },
  copyMagnet: async () => { const t = S.torrents.find((x) => x.id === S.focus); if (t?.magnet) { await navigator.clipboard.writeText(t.magnet).catch(() => {}); notify('ok', 'Magnet link copied', t.name); } },
  copyHash: async () => { if (S.focus) { await navigator.clipboard.writeText(S.focus).catch(() => {}); notify('ok', 'Info hash copied', S.focus); } },
  openFolder: () => { const t = S.torrents.find((x) => x.id === S.focus); if (t) api.torrents.openFolder(t.savePath); },
  'clear-filter': () => { S.filter = 'all'; S.category = null; S.search = ''; $('#search').value = ''; renderAll(true); },
  'open-engine': () => { switchView('settings'); setTimeout(() => $('#set-engine')?.scrollIntoView({ behavior: 'smooth' }), 50); },
  'retry-engine': async () => { await api.engine.restart(); refresh(); },
  recheck: async () => { const r = await api.call('torrents:recheck', { ids: selectedIds() }); notify(r?.ok === false ? 'bad' : 'ok', r?.ok === false ? 'Recheck not available' : 'Recheck started', r?.error || ''); },
  reannounce: async () => { const r = await api.call('torrents:reannounce', { ids: selectedIds() }); notify(r?.ok === false ? 'bad' : 'ok', r?.ok === false ? 'Reannounce failed' : 'Reannounced to trackers', r?.error || ''); },
  addTrackers: async () => {
    const urls = $('#d-trackers')?.value.trim();
    if (!urls) return notify('info', 'Type tracker addresses first', 'Separate several with spaces.');
    const r = await api.call('torrents:add-trackers', { id: S.focus, urls });
    notify(r?.ok === false ? 'bad' : 'ok', r?.ok === false ? 'Could not add trackers' : 'Trackers added', r?.error || '');
    S.detailsCache = null; renderDetails(true);
  },
  exportTorrent: async () => {
    const t = S.torrents.find((x) => x.id === S.focus); if (!t) return;
    const r = await api.call('torrents:export', { id: t.id });
    if (!r.ok) return notify('bad', 'Export not ready', r.error);
    await api.saveFile({ name: `${t.name}.torrent`, base64: r.base64, mime: 'application/x-bittorrent' });
    notify('ok', '.torrent exported', t.name);
  },
  create: () => F.createTorrent(),
  toggleAlt: async () => { const a = await api.call('auto:get'); const r = await api.call('auto:set', { altEnabled: !a.altEnabled }); $('#btn-alt').setAttribute('aria-pressed', !!r.altEnabled); notify('ok', r.altEnabled ? 'Alternative speed limits on' : 'Alternative speed limits off', ''); },
  tour: () => F.startTour(),
  selectAll: () => { visible().forEach((t) => S.selected.add(t.id)); renderList(false); },
};

function confirmRemove(ids) {
  const scrim = $('#rm-scrim');
  const names = ids.map((id) => S.torrents.find((t) => t.id === id)?.name).filter(Boolean);
  $('#rm-lead').textContent = names.length === 1 ? `"${names[0]}" will be removed from the list.` : `${names.length} torrents will be removed from the list.`;
  $('#rm-files').checked = false;
  scrim.hidden = false;
  $('#rm-cancel').focus();
  $('#rm-cancel').onclick = () => (scrim.hidden = true);
  $('#rm-ok').onclick = async () => {
    // Deleting files needs a second, deliberate key: the checkbox plus this press.
    scrim.hidden = true;
    await api.torrents.remove({ ids, deleteFiles: $('#rm-files').checked });
    ids.forEach((id) => S.selected.delete(id));
    if (ids.includes(S.focus)) S.focus = null;
    notify('ok', 'Removed', names.length === 1 ? names[0] : `${names.length} torrents`);
    refresh();
  };
}

// ---------- add dialog ----------
function renderParse() {
  const raw = $('#add-magnet').value;
  const box = $('#add-parse');
  const ta = $('#add-magnet');
  if (!raw.trim()) { box.innerHTML = ''; ta.classList.remove('invalid'); $('#add-submit').disabled = true; return null; }
  if (/^https?:\/\/\S+$/i.test(raw.trim())) {
    ta.classList.remove('invalid');
    box.innerHTML = `<div class="parse"><div class="cell" style="grid-column:1/-1"><b>Link to a .torrent file</b><span class="mono" style="word-break:break-all">${esc(raw.trim())}</span></div></div>`;
    $('#add-submit').disabled = false;
    return { url: raw.trim() };
  }
  const m = parseMagnet(raw);
  if (!m.ok) {
    ta.classList.remove('invalid'); void ta.offsetWidth; ta.classList.add('invalid');
    box.innerHTML = `<div class="err-msg">${icon(I.err)}${esc(m.error)}</div>`;
    $('#add-submit').disabled = true;
    return null;
  }
  ta.classList.remove('invalid');
  const dup = S.torrents.some((t) => t.id === m.infoHash);
  box.innerHTML = `<div class="parse"><div class="cell" style="grid-column:1/-1"><b>Name</b>${esc(m.name || 'Name arrives with the metadata')}</div>
    <div class="cell"><b>Info hash</b><span class="mono">${esc((m.infoHash || m.infoHashV2 || '').slice(0, 20))}…</span></div>
    <div class="cell"><b>Trackers</b>${m.trackers.length}</div><div class="cell"><b>Web seeds</b>${m.webSeeds.length}</div><div class="cell"><b>Size</b>${m.length ? bytes(m.length) : 'Unknown yet'}</div></div>
    ${dup ? `<div class="err-msg" style="color:var(--up)">${icon(I.info)}This torrent is already in your list.</div>` : ''}`;
  $('#add-submit').disabled = dup;
  return m;
}
// ---------- download goals (download part now, finish later) ----------
let addGoal = { type: 'none', value: null };
const GOAL_HELP = { none: 'Download the whole torrent.', percent: 'Pauses when this share of the torrent is downloaded. Press Resume later to finish the rest.', bytes: 'Pauses after this many gigabytes. Press Resume later to finish the rest.' };
function drawAddGoal() {
  $('#add-goal').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.g === addGoal.type));
  const v = $('#add-goal-v'); const u = $('#add-goal-unit');
  v.hidden = u.hidden = addGoal.type === 'none';
  if (addGoal.type === 'percent') { u.textContent = '%'; v.max = 99; v.step = 1; v.value = addGoal.value ?? 50; }
  if (addGoal.type === 'bytes') { u.textContent = 'GB'; v.removeAttribute('max'); v.step = 0.5; v.value = addGoal.value != null ? addGoal.value / 1073741824 : 10; }
  $('#add-goal-help').textContent = GOAL_HELP[addGoal.type];
}
$('#add-goal').onclick = (e) => { const b = e.target.closest('[data-g]'); if (!b) return; addGoal = { type: b.dataset.g, value: null }; drawAddGoal(); };
const goalFromAdd = () => (addGoal.type === 'none' ? null : { type: addGoal.type, value: addGoal.type === 'percent' ? +$('#add-goal-v').value : Math.round(+$('#add-goal-v').value * 1073741824) });
const goalText = (g) => (g.type === 'percent' ? `${g.value}%` : `${+(g.value / 1073741824).toFixed(2)} GB`);
let GOALS = {};
async function loadGoals() { try { const r = await api.call('goals:get'); GOALS = r.goals || {}; if (!$('#add-scrim').hidden) return; addGoal = r.defaultGoal ? { ...r.defaultGoal } : { type: 'none', value: null }; } catch { GOALS = {}; } }

function openAdd(text) {
  loadGoals().then(drawAddGoal);
  $('#add-magnet').value = text || '';
  $('#add-path').value = S.settings?.savePath || '';
  $('#add-paused').checked = !!S.settings?.addPaused;
  $('#add-dl').value = ''; $('#add-up').value = '';
  $('#add-scrim').hidden = false;
  renderParse();
  setTimeout(() => $('#add-magnet').focus(), 30);
}
const closeAdd = () => ($('#add-scrim').hidden = true);
$('#add-magnet').addEventListener('input', renderParse);
$('#add-cancel').onclick = closeAdd;
$('#add-browse').onclick = async () => { const p = await api.torrents.pickFolder(); if (p) $('#add-path').value = p; };
$('#add-file').onclick = async () => {
  if (api.hosted) return $('#add-file-input').click();
  const files = await api.torrents.pickFile();
  for (const f of files) await addTorrentPath(f);
  if (files.length) closeAdd();
};
$('#add-file-input').onchange = async (e) => { for (const f of e.target.files) await addTorrentBlob(f); closeAdd(); };
$('#add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const m = renderParse();
  if (!m) return;
  $('#add-submit').disabled = true;
  const limits = { dl: (+$('#add-dl').value || 0) * 1024, up: (+$('#add-up').value || 0) * 1024 };
  const r = m.url
    ? await api.call('torrents:add-url', { url: m.url, savePath: $('#add-path').value, paused: $('#add-paused').checked, limits })
    : await api.torrents.addMagnet({ uri: m.uri, savePath: $('#add-path').value, paused: $('#add-paused').checked, limits });
  if (r.ok) {
    const goal = goalFromAdd();
    const id = m.infoHash || r.id;
    if (goal && id) {
      const g = await api.call('goals:set', { ids: [id], ...goal });
      if (g?.ok === false) notify('bad', 'Goal not set', g.error);
      await loadGoals();
    }
    closeAdd();
    notify('ok', 'Torrent added', `${m.name || m.infoHash || m.url}${goal ? ` · stops at ${goalText(goal)}` : ''}${limits.dl || limits.up ? ` · capped ${limits.dl ? `↓${limits.dl / 1024} KB/s ` : ''}${limits.up ? `↑${limits.up / 1024} KB/s` : ''}` : ''}`);
    refresh();
  }
  else { notify('bad', 'Could not add the torrent', r.error); $('#add-submit').disabled = false; }
});
async function addTorrentPath(p) {
  const r = await api.torrents.addFile({ filePath: p, savePath: S.settings?.savePath });
  r.ok ? notify('ok', 'Torrent file added', p.split(/[\\/]/).pop()) : notify('bad', 'Could not open the torrent file', r.error);
  refresh();
}
async function addTorrentBlob(file) {
  if (!api.hosted) { const p = api.pathForFile(file); if (p) return addTorrentPath(p); }
  const r = await api.torrents.addFile({ file, savePath: S.settings?.savePath });
  r.ok ? notify('ok', 'Torrent file added', file.name) : notify('bad', 'Could not open the torrent file', r.error);
  refresh();
}

// ---------- arrivals: magnet caught ----------
function magnetCaught(item) {
  const c = $('#caught');
  c.hidden = false;
  const motion = document.documentElement.classList.contains('motion');
  setTimeout(() => { c.hidden = true; openAdd(item.uri); }, motion ? 1200 : 0);
}
api.onArrival((item) => {
  if (item.kind === 'magnet') magnetCaught(item);
  else if (item.kind === 'file') addTorrentPath(item.path);
});

// ---------- drag and drop ----------
let dragDepth = 0;
addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('#drop').hidden = false; });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop').hidden = true; } });
addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('#drop').hidden = true;
  const text = e.dataTransfer.getData('text/plain');
  if (text && /^magnet:/i.test(text.trim())) return openAdd(text.trim());
  for (const f of e.dataTransfer.files) {
    if (/\.torrent$/i.test(f.name)) await addTorrentBlob(f);
    else if (/\.json$/i.test(f.name) || f.type === 'application/json') await applyVocabFile(f);
  }
});

// ---------- menu + palette ----------
function openMenu(x, y, items) {
  const m = $('#menu');
  m.innerHTML = items.map((it, i) => (it ? `<button role="menuitem" data-i="${i}">${icon(it[1])}${esc(it[0])}<kbd>${esc(it[2])}</kbd></button>` : '<hr>')).join('');
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.min(x, innerWidth - r.width - 8)}px`;
  m.style.top = `${Math.min(y, innerHeight - r.height - 8)}px`;
  m.querySelector('button')?.focus();
  m.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; m.hidden = true; items[+b.dataset.i][3](); };
}
addEventListener('click', (e) => { if (!e.target.closest('#menu')) $('#menu').hidden = true; });
addEventListener('contextmenu', (e) => {
  if (e.defaultPrevented || e.target.closest('input, textarea, .row')) return;
  e.preventDefault();
  openMenu(e.clientX, e.clientY, [
    ['Add torrent', I.magnet, 'Ctrl+N', actions.add], ['Paste magnet', I.magnet, 'Ctrl+V', actions.paste], null,
    ['Command palette', I.all, 'Ctrl+Shift+F', openPalette], ['Notifications', I.bell, '', () => { $('#drawer').hidden = false; renderDrawer(); }],
  ]);
});
const COMMANDS = () => [
  ...featureCommands(FBASE),
  ['Add torrent', 'Ctrl+N', actions.add], ['Paste magnet link', 'Ctrl+V', actions.paste], ['Pause selected', 'Ctrl+P', actions.pause], ['Resume selected', 'Ctrl+R', actions.resume],
  ['Remove selected', 'Del', actions.remove], ['Toggle seeding', '', () => $('#btn-seed').click()], ['Create a torrent', '', () => actions.create()], ['Toggle alternative speed limits', '', () => actions.toggleAlt()],
  ['Force recheck', '', () => actions.recheck()], ['Reannounce', '', () => actions.reannounce()], ['Export .torrent', '', () => actions.exportTorrent()], ['Share selected torrent as a link', '', () => actions.share()], ['Take a tour', '', () => actions.tour()],
  ['Go to RSS', 'Ctrl+3', () => switchView('rss')], ['Go to Search', 'Ctrl+4', () => switchView('searchv')], ['Go to Log', 'Ctrl+5', () => switchView('log')], ['Go to Help', 'Ctrl+6', () => switchView('help')], ['Select all', 'Ctrl+A', actions.selectAll], ['Go to Transfers', 'Ctrl+1', () => switchView('transfers')], ['Go to Activity', 'Ctrl+2', () => switchView('activity')],
  ['Go to Settings', 'Ctrl+7', () => switchView('settings')], ['Toggle details panel', 'Ctrl+D', toggleDetails], ['Toggle regex search', 'Alt+R', toggleRegex],
  ...FILTERS.map(([id, l]) => [`Show ${l}`, '', () => { S.filter = id; renderAll(true); switchView('transfers'); }]),
];
let palSel = 0;
function openPalette() { $('#pal-scrim').hidden = false; $('#pal-input').value = ''; palSel = 0; renderPalette(); $('#pal-input').focus(); }
function renderPalette() {
  const q = $('#pal-input').value.toLowerCase();
  const list = COMMANDS().filter((c) => c[0].toLowerCase().includes(q));
  palSel = Math.min(palSel, Math.max(0, list.length - 1));
  $('#pal-list').innerHTML = list.map((c, i) => `<li><button role="option" aria-selected="${i === palSel}" data-i="${i}">${esc(c[0])}<kbd>${esc(c[1])}</kbd></button></li>`).join('');
  $('#pal-list').onclick = (e) => { const b = e.target.closest('button'); if (b) { $('#pal-scrim').hidden = true; list[+b.dataset.i][2](); } };
  return list;
}
$('#pal-input').addEventListener('input', () => { palSel = 0; renderPalette(); });
$('#pal-input').addEventListener('keydown', (e) => {
  const list = renderPalette();
  if (e.key === 'ArrowDown') { palSel = (palSel + 1) % list.length; renderPalette(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { palSel = (palSel - 1 + list.length) % list.length; renderPalette(); e.preventDefault(); }
  if (e.key === 'Enter' && list[palSel]) { $('#pal-scrim').hidden = true; list[palSel][2](); }
});

// ---------- keyboard ----------
const toggleDetails = () => { S.showDetails = !S.showDetails; $('#btn-details').setAttribute('aria-pressed', S.showDetails); renderDetails(true); };
const toggleRegex = () => { S.regex = !S.regex; $('#btn-regex').setAttribute('aria-pressed', S.regex); renderAll(false); };
addEventListener('keydown', (e) => {
  const typing = e.target.closest('input, textarea');
  if (e.key === 'Escape') { for (const id of ['#add-scrim', '#pal-scrim', '#rm-scrim', '#menu', '#drawer']) $(id).hidden = true; return; }
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); return openPalette(); }
  if (typing) return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey && k === 'n') { e.preventDefault(); actions.add(); }
  else if (e.ctrlKey && k === 'v') { e.preventDefault(); actions.paste(); }
  else if (e.ctrlKey && k === 'p') { e.preventDefault(); actions.pause(); }
  else if (e.ctrlKey && k === 'r') { e.preventDefault(); actions.resume(); }
  else if (e.ctrlKey && k === 'm') { e.preventDefault(); actions.copyMagnet(); }
  else if (e.ctrlKey && k === 'a') { e.preventDefault(); actions.selectAll(); }
  else if (e.ctrlKey && k === 'd') { e.preventDefault(); toggleDetails(); }
  else if (e.ctrlKey && /^[1-8]$/.test(k)) switchView(VIEWS[+k - 1]);
  else if (e.altKey && k === 'r') toggleRegex();
  else if (k === 'delete') actions.remove();
  else if (k === 'enter') actions.openFolder();
});

// ---------- ripple on press ----------
addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.btn, .chip, .iconbtn, .tab, .rail button, .seg button');
  if (!b || !document.documentElement.classList.contains('motion')) return;
  const r = b.getBoundingClientRect();
  const d = Math.max(r.width, r.height);
  const s2 = document.createElement('span');
  s2.className = 'ripple';
  Object.assign(s2.style, { width: `${d}px`, height: `${d}px`, left: `${e.clientX - r.left - d / 2}px`, top: `${e.clientY - r.top - d / 2}px` });
  b.appendChild(s2);
  setTimeout(() => s2.remove(), 600);
});

// ---------- page headers ----------
const PAGE_HEADS = {
  tools: ['Tools', 'Handy local tools, all offline.', 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z'],
  machines: ['Download machines', 'Every torrent in its own machine. Only finished files reach you.', 'M3 4h18v12H3zM8 20h8M12 16v4'],
  activity: ['Activity', 'Live speeds and what your session has done.', 'M3 12h4l3-8 4 16 3-8h4'],
  rss: ['RSS', 'Follow feeds and let rules download new items.', 'M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16'],
  searchv: ['Search', 'Search with qBittorrent plugins.', 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14m9 16-3.5-3.5'],
  log: ['Log', 'What the app did, and why.', 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01'],
  help: ['Help', 'Keyboard, how it works, what is new, and a guided tour.', 'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18'],
  settings: ['Settings', 'Every option explains itself.', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M4 12h2M18 12h2M12 4v2M12 18v2'],
};
for (const [view, [t, sub, d]] of Object.entries(PAGE_HEADS)) {
  const wrap = document.querySelector(`#view-${view} .wrap`);
  if (!wrap || wrap.parentElement.querySelector('.pagehead')) continue;
  const h = document.createElement('header');
  h.className = 'pagehead';
  h.innerHTML = `<span class="tile" aria-hidden="true">${icon(d)}</span><div><h1>${esc(t)}</h1><p>${esc(sub)}</p></div>`;
  wrap.parentElement.insertBefore(h, wrap);
  h.style.maxWidth = '1100px'; h.style.marginInline = 'auto'; h.style.width = '100%';
}

// ---------- toolbar ----------
$('#btn-add').onclick = actions.add;
$('#btn-create').onclick = () => actions.create();
$('#btn-alt').onclick = () => actions.toggleAlt();
function drawSeed(on, stopped = 0) {
  const b = $('#btn-seed');
  b.setAttribute('aria-pressed', !!on);
  b.querySelector('span').textContent = on ? 'Seeding on' : 'Seeding off';
  b.title = on ? 'Finished torrents keep uploading. Click to stop seeding.' : `Finished torrents stop${stopped ? ` (${stopped} stopped)` : ''}. Click to seed them.`;
}
$('#btn-seed').onclick = async () => {
  const on = $('#btn-seed').getAttribute('aria-pressed') !== 'true';
  const r = await api.call('seeding:set', on);
  drawSeed(r.seeding);
  notify('ok', r.seeding ? 'Seeding on' : 'Seeding off', r.seeding ? 'Finished torrents upload to others again.' : 'Finished torrents stop as soon as they complete.');
  refresh();
};
$('#btn-paste').onclick = actions.paste;
$('#btn-regex').onclick = toggleRegex;
$('#btn-details').onclick = toggleDetails;
$('#btn-select-all').onclick = actions.selectAll;
$('#btn-bulk-pause').onclick = actions.pause;
$('#btn-bulk-resume').onclick = actions.resume;
$('#btn-bulk-remove').onclick = actions.remove;
attachRegexBuilder($('#search'), { sample: () => S.torrents.map((t) => t.name), onApply: () => { S.regex = true; $('#btn-regex').setAttribute('aria-pressed', 'true'); renderList(false); } });
attachRegexBuilder($('#log-filter'), { sample: () => [] });
addEventListener('mousedown', (e) => { if (!e.target.closest('.rx-pop, [aria-label="Build a regular expression"]')) document.querySelector('.rx-pop')?.remove(); });
$('#search').addEventListener('input', (e) => { S.search = e.target.value; renderList(false); });
$('#sort-chips').innerHTML = SORTS.map(([id, l]) => `<button class="chip" data-sort="${id}" aria-pressed="${S.sort === id}">${l}</button>`).join('');
$('#sort-chips').onclick = (e) => { const b = e.target.closest('[data-sort]'); if (!b) return; S.sort = b.dataset.sort; $('#sort-chips').querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', c === b)); renderList(true); };
document.querySelectorAll('[data-win]').forEach((b) => (b.onclick = () => api.window.control(b.dataset.win)));
$('#btn-bell').onclick = () => { const d = $('#drawer'); d.hidden = !d.hidden; if (!d.hidden) renderDrawer(); };

// ---------- views ----------
const VIEWS = ['transfers', 'machines', 'activity', 'tools', 'rss', 'searchv', 'log', 'help', 'settings'];
let MC = null;
let F = null;
function switchView(name) {
  switchViewNow(name);
}
function switchViewNow(name) {
  if (closedTabs?.includes(name)) { closedTabs = closedTabs.filter((x) => x !== name); drawTabs(); }
  document.querySelectorAll('.tab[data-view]').forEach((t) => t.setAttribute('aria-selected', t.dataset.view === name));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  if (name === 'settings') renderSettings();
  if (name === 'activity') renderActivity();
  if (name === 'rss') F.renderRss();
  if (name === 'machines') MC.render();
  if (name === 'tools') renderTools($('#tools'), FBASE);
  if (name === 'searchv') F.renderSearch();
  if (name === 'log') F.renderLog();
  if (name === 'help') F.renderHelp();
}
F = setupFeatures({ api, notify, $, switchView, share: (id, name) => openShare(FBASE, { id, name }), refresh: () => refresh(), openEngine: () => actions['open-engine'](), rerenderSettings: () => renderSettings(), attachRegexBuilder });
$('#log-filter').addEventListener('input', () => F.renderLog());
MC = setupMachines({ api, notify, $ });
const engineListeners = [];
const confirmTwice = (btn, label = 'Press again to confirm') => { if (btn.dataset.armed === '1') { btn.dataset.armed = ''; return true; } btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = label; setTimeout(() => { btn.dataset.armed = ''; btn.textContent = old; }, 4000); return false; };
const FBASE = { api, notify, esc, $, switchView, share: (ch, a) => window.mqb.share(ch, a), onEvent: (fn) => { engineListeners.push(fn); return () => { const i = engineListeners.indexOf(fn); if (i >= 0) engineListeners.splice(i, 1); }; }, t: (x) => (window.__mqbT ? window.__mqbT(x) : x), confirmTwice, refresh: () => refresh(), rerenderSettings: () => renderSettings() };
// Tabs: every tab is open by default; closed tabs stay closed until reopened.
let closedTabs = [];
try { closedTabs = JSON.parse(localStorage.getItem('mqb.closedTabs') || '[]'); } catch { closedTabs = []; }
const TAB_LABEL = { transfers: 'Transfers', machines: 'Download machines', activity: 'Activity', tools: 'Tools', rss: 'RSS', searchv: 'Search', log: 'Log', help: 'Help', settings: 'Settings' };
function drawTabs() {
  document.querySelectorAll('.tab[data-view]').forEach((t) => {
    t.hidden = closedTabs.includes(t.dataset.view);
    if (!t.querySelector('.tclose') && t.dataset.view !== 'transfers') {
      const x = document.createElement('span');
      x.className = 'tclose'; x.setAttribute('role', 'button'); x.tabIndex = 0; x.setAttribute('aria-label', `Close ${TAB_LABEL[t.dataset.view]} tab`); x.textContent = '×';
      t.appendChild(x);
    }
  });
  try { localStorage.setItem('mqb.closedTabs', JSON.stringify(closedTabs)); } catch {}
}
function closeTab(v) {
  closedTabs = [...new Set([...closedTabs, v])];
  drawTabs();
  if (document.querySelector(`#view-${v}`).classList.contains('active')) switchView('transfers');
}
function openTab(v) { closedTabs = closedTabs.filter((x) => x !== v); drawTabs(); switchView(v); }
document.querySelectorAll('.tab[data-view]').forEach((t) => (t.onclick = (e) => {
  if (e.target.closest('.tclose')) { e.stopPropagation(); return closeTab(t.dataset.view); }
  switchView(t.dataset.view);
}));
document.querySelectorAll('.tab[data-view]').forEach((t) => t.addEventListener('auxclick', (e) => { if (e.button === 1 && t.dataset.view !== 'transfers') closeTab(t.dataset.view); }));
$('#tab-new').onclick = (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  openMenu(r.left, r.bottom + 4, [
    ...Object.keys(TAB_LABEL).filter((v) => closedTabs.includes(v)).map((v) => [`Open ${TAB_LABEL[v]}`, I.all, '', () => openTab(v)]),
    ...(closedTabs.length ? [null] : []),
    ['Open every tab', I.all, '', () => { closedTabs = []; drawTabs(); }],
  ]);
};
drawTabs();

// ---------- charts ----------
function drawSeries(canvas, w, h, series, { grid = false } = {}) {
  const dpr = devicePixelRatio || 1;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  const max = Math.max(1, ...series.flatMap((s) => s.data));
  const css = getComputedStyle(document.documentElement);
  if (grid) { ctx.strokeStyle = css.getPropertyValue('--outline'); ctx.lineWidth = 1; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, (h / 4) * i); ctx.lineTo(w, (h / 4) * i); ctx.stroke(); } }
  for (const s of series) {
    const col = css.getPropertyValue(s.color).trim();
    const n = s.data.length;
    if (n < 2) continue;
    const pts = s.data.map((v, i) => [(i / (n - 1)) * w, h - 3 - (v / max) * (h - 8)]);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, col + '55'); g.addColorStop(1, col + '00');
    ctx.beginPath(); ctx.moveTo(0, h);
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.lineTo(x, y)));
    ctx.lineTo(w, h); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
    const [lx, ly] = pts[n - 1];
    ctx.beginPath(); ctx.arc(lx - 3, ly, 3.5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
  }
}
function renderActivity() {
  $('#act-dl').textContent = speed(S.stats.dl);
  $('#act-up').textContent = speed(S.stats.up);
  const c = $('#chart');
  drawSeries(c, c.clientWidth || 800, 220, [{ color: '--accent', data: S.history.map((h) => h.dl) }, { color: '--up', data: S.history.map((h) => h.up) }], { grid: true });
  const totalDl = S.torrents.reduce((a, t) => a + (t.downloaded || 0), 0);
  const totalUp = S.torrents.reduce((a, t) => a + (t.uploaded || 0), 0);
  $('#act-session').innerHTML = `<dt>Torrents</dt><dd>${S.torrents.length}</dd><dt>Downloaded</dt><dd>${bytes(totalDl)}</dd><dt>Uploaded</dt><dd>${bytes(totalUp)}</dd><dt>Share ratio</dt><dd>${totalDl ? (totalUp / totalDl).toFixed(3) : '0.000'}</dd><dt>DHT nodes</dt><dd>${S.stats.dhtNodes}</dd>`;
  $('#act-engine').innerHTML = `<dt>Engine</dt><dd>${esc(S.engine.name)}</dd><dt>Version</dt><dd>${esc(S.engine.version || '-')}</dd><dt>App</dt><dd>${esc(S.info?.version || '')}${S.info?.electron ? ` · Electron ${esc(S.info.electron)}` : ''}</dd><dt>Status</dt><dd>${S.engine.ok ? 'Running' : esc(S.engine.error || 'Starting')}</dd>`;
}

// ---------- settings ----------
const infoBtn = (text) => `<button class="info" type="button" aria-label="About this setting" title="${esc(text)}" data-info="${esc(text)}">${icon(I.info)}</button>`;
const sw = (id, on, label) => `<button class="switch" role="switch" id="${id}" aria-checked="${!!on}" aria-label="${esc(label)}"></button>`;
async function renderSettings() {
  const s = S.settings = await api.settings.get();
  const lim = (v) => (v > 0 ? Math.round(v / 1024) : '');
  const ACCENTS = ['#7C5CFF', '#00B3A4', '#FF8A3D', '#3D7BFF', '#E0457B'];
  const ftp = await api.ftp.status().catch(() => null);
  $('#settings').innerHTML = `
  <div class="card"><h2>Downloads</h2><p>Where new torrents go and how they start.</p>
    <div class="setting"><label for="set-path">Default save folder ${infoBtn('New torrents are saved here unless you pick another folder when adding.')}</label><p class="help">Used for every new torrent.</p><div class="ctl"><input class="field" id="set-path" value="${esc(s.savePath)}">${api.hosted ? '' : '<button class="btn" id="set-path-browse">Browse</button>'}</div></div>
    <div class="setting"><span class="lbl">Add torrents paused ${infoBtn('When on, new torrents wait until you press Resume.')}</span><p class="help">Gives you time to pick files first.</p><div class="ctl">${sw('set-paused', s.addPaused, 'Add torrents paused')}</div></div>
    <div class="setting"><span class="lbl">Notifications ${infoBtn('Shows a system notification when a download finishes.')}</span><p class="help">Toasts in the window always appear.</p><div class="ctl">${sw('set-notify', s.notifications, 'Notifications')}</div></div>
  </div>
  <div class="card"><h2>Speed</h2><p>Global limits. Leave empty for unlimited.</p>
    <div class="setting"><label for="set-dl">Download limit (KB/s) ${infoBtn('Caps the total download speed across all torrents.')}</label><p class="help">Unlimited when empty.</p><div class="ctl"><input class="field" style="min-width:140px" id="set-dl" type="number" min="0" value="${lim(s.limits.dl)}"></div></div>
    <div class="setting"><label for="set-up">Upload limit (KB/s) ${infoBtn('Caps the total upload speed. Keep some upload for healthy swarms.')}</label><p class="help">Unlimited when empty.</p><div class="ctl"><input class="field" style="min-width:140px" id="set-up" type="number" min="0" value="${lim(s.limits.up)}"><button class="btn" id="set-lim-save">Apply</button></div></div>
  </div>
  <div class="card" id="set-engine"><h2>Engine</h2><p>The built-in engine works out of the box. Or drive a qBittorrent (for example qbittorrent-nox built from this repository) through its Web API.</p>
    <div class="setting"><span class="lbl">Engine ${infoBtn('Switching engines restarts the connection. Torrents stay in each engine.')}</span><p class="help">Now: ${esc(S.engine.name)}${S.engine.version ? ` ${esc(S.engine.version)}` : ''}</p><div class="ctl"><div class="seg" id="set-engine-seg"><button data-engine="builtin" aria-pressed="${s.engine === 'builtin'}">Built-in</button><button data-engine="qbittorrent" aria-pressed="${s.engine === 'qbittorrent'}">qBittorrent Web API</button></div></div></div>
    <div id="qbt-fields" ${s.engine === 'qbittorrent' ? '' : 'hidden'}>
      <div class="setting"><label for="qbt-url">Web UI address ${infoBtn('Address of the qBittorrent Web UI, including the port.')}</label><p class="help">For example http://127.0.0.1:8080</p><div class="ctl"><input class="field" id="qbt-url" value="${esc(s.qbt.url)}"></div></div>
      <div class="setting"><label for="qbt-user">Username</label><p class="help">The Web UI account.</p><div class="ctl"><input class="field" id="qbt-user" value="${esc(s.qbt.username)}" autocomplete="username"></div></div>
      <div class="setting"><label for="qbt-pass">Password ${infoBtn('Stored encrypted with your system keychain. Never shown again.')}</label><p class="help">${s.qbt.hasPassword ? 'A password is saved. Type to replace it.' : 'Not saved yet.'}</p><div class="ctl"><input class="field" id="qbt-pass" type="password" autocomplete="current-password"></div></div>
      <div class="setting"><span class="lbl">Connection</span><p class="help" id="qbt-result"></p><div class="ctl"><button class="btn" id="qbt-test">Test connection</button><button class="btn primary" id="qbt-save">Save and connect</button></div></div>
    </div>
  </div>
  ${api.hosted ? `<div class="card" id="set-ftp"><h2>FTP harvest</h2><p>Download finished files from any device on your network with an FTP client.</p>
    ${ftp ? `<div class="setting"><span class="lbl">FTP server ${infoBtn('Serves the download folder over FTP on your LAN.')}</span><p class="help">${ftp.running ? `Running at <span class="mono">${esc(ftp.url)}</span>` : 'Stopped'}</p><div class="ctl">${sw('ftp-on', ftp.enabled, 'FTP server')}</div></div>
    <div class="setting"><span class="lbl">Read only ${infoBtn('When on, FTP clients can list and download but never change or delete files.')}</span><p class="help">Recommended.</p><div class="ctl">${sw('ftp-ro', ftp.readOnly, 'Read only')}</div></div>
    <div class="setting"><label for="ftp-host">Address for FTP clients ${infoBtn('FTP clients connect back to this address for file transfers. It is detected from the address you used to open this page.')}</label><p class="help">Detected: ${esc(ftp.detectedHost || 'not yet')}. Leave empty to use the detected address.</p><div class="ctl"><input class="field" id="ftp-host" style="min-width:180px" value="${esc(ftp.publicHost || '')}" placeholder="${esc(ftp.detectedHost || '192.168.1.20')}"><button class="btn" id="ftp-host-save">Apply</button></div></div>
    <div class="setting"><span class="lbl">Sign-in</span><p class="help">Use your owner account name and password. Passive ports ${esc(ftp.pasvRange)}.</p><div class="ctl"><button class="btn" id="ftp-copy">${icon(I.copy)}Copy FTP URL</button></div></div>` : '<p>FTP status is unavailable.</p>'}
  </div>` : `<div class="card"><h2>Magnet links</h2><p>Open magnet links from your browser straight into Material qBittorrent.</p>
    <div class="setting"><span class="lbl">Default app for magnet links ${infoBtn('Registers this app as the handler for magnet: links on this computer.')}</span><p class="help">${s.isMagnetHandler ? 'This app opens magnet links.' : 'Another app (or none) opens magnet links right now.'}</p><div class="ctl">${sw('set-magnet', s.isMagnetHandler, 'Default app for magnet links')}</div></div>
  </div>`}
  <div class="card"><h2>Appearance</h2><p>Make it yours.</p>
    <div class="setting"><span class="lbl">Accent colour</span><p class="help">Used for buttons, progress and highlights.</p><div class="ctl"><div class="swatches">${ACCENTS.map((c) => `<button class="swatch" style="background:${c}" data-accent="${c}" aria-label="Accent ${c}" aria-pressed="${s.appearance.accent.toLowerCase() === c.toLowerCase()}"></button>`).join('')}<input type="color" id="set-accent-custom" value="${esc(s.appearance.accent)}" aria-label="Custom accent colour" style="width:44px;height:34px;border:0;background:none"></div></div></div>
    <div class="setting"><span class="lbl">Theme</span><p class="help">Follow the system, or pick one.</p><div class="ctl"><div class="seg" data-seg="theme">${['system', 'dark', 'light'].map((v) => `<button data-v="${v}" aria-pressed="${s.appearance.theme === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div></div>
    <div class="setting"><span class="lbl">Motion ${infoBtn('System follows your reduced-motion preference. Off stills every animation.')}</span><p class="help">Animations and transitions.</p><div class="ctl"><div class="seg" data-seg="motion">${['system', 'on', 'off'].map((v) => `<button data-v="${v}" aria-pressed="${s.appearance.motion === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div></div>
    <div class="setting"><label for="set-textsize">Text size</label><p class="help">Makes all text and controls larger or smaller.</p><div class="ctl"><input type="range" id="set-textsize" min="85" max="150" step="5" value="${s.appearance.textSize ?? 100}" aria-valuetext="${s.appearance.textSize ?? 100}%"><span class="mono" id="set-textsize-v">${s.appearance.textSize ?? 100}%</span></div></div>
    <div class="setting"><label for="set-name">App name</label><p class="help">Shown in the title bar and the window title.</p><div class="ctl"><input class="field" id="set-name" value="${esc(s.appearance.displayName || '')}" placeholder="Material qBittorrent"></div></div>
    <div class="setting"><span class="lbl">Sounds</span><p class="help">Short sounds for added, finished and failed.</p><div class="ctl">${sw('set-sounds', s.appearance.sounds !== false, 'Sounds')}<input type="range" id="set-volume" min="0" max="100" value="${s.appearance.volume ?? 60}" aria-label="Volume"></div></div>
    <div class="setting"><span class="lbl">Density</span><p class="help">Row height in the transfer list.</p><div class="ctl"><div class="seg" data-seg="density">${['comfortable', 'compact'].map((v) => `<button data-v="${v}" aria-pressed="${s.appearance.density === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div></div>
  </div>
  <div class="card"><h2>About</h2><dl class="kv"><dt>Version</dt><dd>${esc(S.info?.version)}</dd><dt>Built</dt><dd>${esc(S.info?.builtAt || 'Development build')}</dd><dt>Source</dt><dd class="mono">${esc(S.info?.sourceCommit || 'local checkout')}</dd><dt>Licence</dt><dd>GPL-2.0-or-later, based on qBittorrent</dd></dl></div>`;
  wireSettings();
  if (api.hosted && api.vpn) {
    const anchor = document.createElement('div');
    $('#set-engine').after(anchor);
    await renderVpnCard(anchor, api, notify, renderSettings);
  }
  await F.renderAutomationCards($('#settings'));
  const ex = document.createElement('div');
  ex.id = 'set-extras';
  $('#settings').appendChild(ex);
  await renderExtras(ex, FBASE);
  const vc = document.createElement('div');
  vc.className = 'card';
  vc.innerHTML = `<h2>Personal wording</h2><p>Drop a personal wording file (JSON) anywhere on the window, or upload it here. It stays on this device.</p>
    <div class="setting"><span class="lbl">Wording file</span><p class="help">${vocab.entries ? `${Object.keys(vocab.entries).length} phrases applied.` : 'None applied.'}</p><div class="ctl"><button class="btn" id="vc-up">Upload</button><button class="btn" id="vc-clear" ${vocab.entries ? '' : 'disabled'}>Clear</button><input type="file" id="vc-file" accept=".json,application/json" hidden></div></div>`;
  $('#settings').appendChild(vc);
  $('#vc-up').onclick = () => $('#vc-file').click();
  $('#vc-file').onchange = async (e) => { if (e.target.files[0]) await applyVocabFile(e.target.files[0]); renderSettings(); };
  $('#vc-clear').onclick = () => { try { localStorage.removeItem('mqb.vocab'); } catch { /* storage off */ } location.reload(); };
}
function wireSettings() {
  const set = async (patch) => { S.settings = await api.settings.set(patch); applyAppearance(S.settings.appearance); };
  const toggle = (id, fn) => { const b = $(`#${id}`); if (b) b.onclick = async () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); await fn(v); }; };
  $('#set-path').onchange = (e) => set({ savePath: e.target.value }).then(() => notify('ok', 'Save folder updated', e.target.value));
  $('#set-path-browse') && ($('#set-path-browse').onclick = async () => { const p = await api.torrents.pickFolder(); if (p) { $('#set-path').value = p; set({ savePath: p }); } });
  toggle('set-paused', (v) => set({ addPaused: v }));
  toggle('set-notify', (v) => set({ notifications: v }));
  toggle('set-magnet', async (v) => { await set({ magnetHandler: v }); notify(S.settings.isMagnetHandler === v ? 'ok' : 'bad', v ? 'Magnet links registered' : 'Magnet links released', S.settings.isMagnetHandler === v ? 'Your system will use this choice.' : 'The system did not accept the change.'); renderSettings(); });
  toggle('ftp-on', async (v) => { const r = await api.ftp.set({ enabled: v }); notify(r?.running === v ? 'ok' : 'bad', v ? 'FTP server started' : 'FTP server stopped', r?.url || r?.error || ''); renderSettings(); });
  toggle('ftp-ro', (v) => api.ftp.set({ readOnly: v }));
  $('#ftp-host-save') && ($('#ftp-host-save').onclick = async () => { const r = await api.ftp.set({ publicHost: $('#ftp-host').value.trim() }); notify(r?.running ? 'ok' : 'bad', 'FTP address saved', r?.url || r?.error || ''); renderSettings(); });
  $('#ftp-copy') && ($('#ftp-copy').onclick = async () => { const f = await api.ftp.status(); await navigator.clipboard.writeText(f.url).catch(() => {}); notify('ok', 'FTP URL copied', f.url); });
  $('#set-lim-save').onclick = () => { const k = (id) => (+$(id).value > 0 ? +$(id).value * 1024 : -1); set({ limits: { dl: k('#set-dl'), up: k('#set-up') } }).then(() => notify('ok', 'Speed limits applied', '')); };
  $('#set-engine-seg').onclick = async (e) => {
    const b = e.target.closest('[data-engine]'); if (!b) return;
    if (b.dataset.engine === 'qbittorrent') { $('#qbt-fields').hidden = false; $('#set-engine-seg').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); return; }
    await set({ engine: 'builtin' }); notify('ok', 'Switched engine', 'Built-in engine'); refresh(); renderSettings();
  };
  const qbtVals = () => ({ url: $('#qbt-url').value.trim(), username: $('#qbt-user').value, password: $('#qbt-pass').value });
  $('#qbt-test') && ($('#qbt-test').onclick = async () => { const r = await api.engine.testQbt(qbtVals()); const el = $('#qbt-result'); el.className = `help result ${r.ok ? 'ok' : 'bad'}`; el.textContent = r.ok ? `Connected to qBittorrent ${r.version}` : r.error; });
  $('#qbt-save') && ($('#qbt-save').onclick = async () => { await set({ engine: 'qbittorrent', qbt: qbtVals() }); refresh(); renderSettings(); });
  document.querySelectorAll('[data-accent]').forEach((b) => (b.onclick = () => set({ appearance: { accent: b.dataset.accent } }).then(renderSettings)));
  $('#set-accent-custom').onchange = (e) => set({ appearance: { accent: e.target.value } }).then(renderSettings);
  document.querySelectorAll('[data-seg]').forEach((g) => (g.onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; g.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); set({ appearance: { [g.dataset.seg]: b.dataset.v } }); }));
  document.querySelectorAll('[data-info]').forEach((b) => (b.onclick = () => notify('info', 'About this setting', b.dataset.info)));
  $('#set-textsize').oninput = (e) => { $('#set-textsize-v').textContent = `${e.target.value}%`; applyAppearance({ ...S.settings.appearance, textSize: +e.target.value }); };
  $('#set-textsize').onchange = (e) => set({ appearance: { textSize: +e.target.value } });
  $('#set-name').onchange = (e) => set({ appearance: { displayName: e.target.value.trim() } });
  toggle('set-sounds', (v) => set({ appearance: { sounds: v } }));
  $('#set-volume').onchange = (e) => set({ appearance: { volume: +e.target.value } }).then(() => Sound.play('add'));
}

// ---------- onboarding ----------
function onboarding() {
  let step = 0;
  const pick = { engine: S.settings.engine, magnet: true };
  const scrim = $('#onb-scrim');
  const draw = () => {
    const steps = `<div class="steps">${[0, 1, 2].map((i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>`;
    let body = '';
    if (step === 0) body = `<div class="logo splash-logo"><svg viewBox="0 0 24 24"><path d="M12 3v11m0 0-4.5-4.5M12 14l4.5-4.5M5 19h14"/></svg></div><h2 id="onb-title">Welcome to Material qBittorrent</h2><p class="lead">Pick how torrents should run. You can change this later in Settings.</p>
      <div class="engines">${api.hosted ? '' : `<button class="engine-card" data-e="machines" aria-pressed="${pick.engine === 'machines'}"><b>Download machines <span class="state seeding" style="margin-left:6px">Recommended</span></b><span>Each torrent runs in its own throwaway Ubuntu or Windows download machine. Only finished files reach your computer.</span></button>`}<button class="engine-card" data-e="builtin" aria-pressed="${pick.engine === 'builtin'}"><b>Built-in engine</b><span>Works right away. Magnet links, DHT, trackers and web seeds.</span></button><button class="engine-card" data-e="qbittorrent" aria-pressed="${pick.engine === 'qbittorrent'}"><b>Connect to qBittorrent</b><span>Use a qBittorrent or qbittorrent-nox you already run, through its Web API.</span></button></div>`;
    else if (step === 1) body = `<h2 id="onb-title">Where should downloads go?</h2><p class="lead">New torrents are saved in this folder.</p><div class="row2"><input class="field" id="onb-path" value="${esc(S.settings.savePath)}" aria-label="Download folder">${api.hosted ? '' : '<button class="btn" id="onb-browse">Browse</button>'}</div>`;
    else body = `<h2 id="onb-title">${api.hosted ? 'Harvest files over FTP' : 'Open magnet links here'}</h2><p class="lead">${api.hosted ? 'Finished files can be downloaded from any device on your network with an FTP client. Turn it on in Settings > FTP harvest.' : 'Make Material qBittorrent the app your browser uses for magnet links.'}</p>${api.hosted ? '' : `<label class="check"><input type="checkbox" id="onb-magnet" ${pick.magnet ? 'checked' : ''}>Make this the default app for magnet links</label>`}`;
    $('#onb').innerHTML = steps + body + `<footer>${step ? '<button class="btn ghost" id="onb-back">Back</button>' : '<button class="btn ghost" id="onb-skip">Skip</button>'}<button class="btn primary" id="onb-next">${step === 2 ? 'Start' : 'Next'}</button></footer>`;
    $('#onb').querySelectorAll('[data-e]').forEach((b) => (b.onclick = () => { pick.engine = b.dataset.e; draw(); }));
    $('#onb-browse') && ($('#onb-browse').onclick = async () => { const p = await api.torrents.pickFolder(); if (p) $('#onb-path').value = p; });
    $('#onb-back') && ($('#onb-back').onclick = () => { step--; draw(); });
    const finish = async () => { scrim.hidden = true; await api.settings.set({ firstRunDone: true }); S.settings = await api.settings.get(); if (pick.engine === 'qbittorrent') actions['open-engine'](); else notify('info', 'Want a quick tour?', 'Open Help › Take a tour, or press Ctrl+Shift+F and type "tour".'); };
    $('#onb-skip') && ($('#onb-skip').onclick = finish);
    $('#onb-next').onclick = async () => {
      if (step === 1) await api.settings.set({ savePath: $('#onb-path').value });
      if (step === 2) { if (!api.hosted) await api.settings.set({ magnetHandler: $('#onb-magnet').checked }); if (pick.engine === 'builtin') await api.settings.set({ engine: 'builtin' }); if (pick.engine === 'machines') { await api.machines.use(); switchView('download machines'); } return finish(); }
      step++; draw();
    };
  };
  scrim.hidden = false;
  draw();
}

// ---------- engine events ----------
api.onEngineEvent((e) => {
  for (const fn of engineListeners) { try { fn(e); } catch { /* feature listener */ } }
  if (e.type === 'vpn-rotating') notify('info', 'Changing NordVPN server', e.key === 'local' ? 'Torrents pause for a moment.' : e.key);
  if (e.type === 'vpn-rotated') notify(e.ok ? 'ok' : 'bad', e.ok ? 'New NordVPN server' : 'NordVPN server change failed', e.ok ? `${e.server || ''}${e.ip ? ` · ${e.ip}` : ''}` : e.error || '');
  if (e.type === 'goal-reached') { notify('ok', 'Download goal reached', `${e.name}: paused at ${e.goal}. Resume any time to finish the rest.`, { burst: true }); loadGoals().then(() => renderAll(false)); }
  if (e.type && e.type.startsWith('machine') && $('#view-machines').classList.contains('active')) MC.render();
  if (e.type === 'image' && $('#view-machines').classList.contains('active')) MC.imageEvent();
  if (e.type === 'machine-vpn-signin') { notify('info', 'NordVPN sign-in needed', 'Open Download machines and press "Sign in with NordVPN". Your download starts once the VPN is on.'); }
  if (e.type === 'machine-vpn') notify(e.error ? 'bad' : 'ok', e.error ? 'NordVPN sign-in failed' : e.state === 'connected' ? 'NordVPN connected in the download machine' : 'Signed in, connecting', e.error || '', { burst: e.state === 'connected' });
  if (e.type === 'image' && e.state === 'done') notify('ok', 'System image ready', 'Saved in the cache for every new download machine.');
  if (e.type === 'image' && e.state === 'failed') notify('bad', 'System image download failed', e.error || '');
  if (e.type === 'machine-ready') notify('ok', 'Download machine ready', e.id, { burst: true });
  if (e.type === 'machine-copied') notify('ok', 'Copied to your download folder', e.name, { burst: true });
  if (e.type === 'machine-finished') notify('ok', 'Download machine finished and deleted', e.name);
  if (e.type === 'machine' && e.state === 'failed') notify('bad', 'Download machine problem', e.message);
  if (e.type === 'log' && $('#view-log').classList.contains('active')) F.renderLog();
  if (e.type === 'rss-download') notify('ok', 'RSS rule matched', `${e.title} (${e.rule})`, { burst: true });
  if (e.type === 'share-limit') notify('info', 'Share limit reached', e.name);
  if (e.type === 'alt-limits') $('#btn-alt').setAttribute('aria-pressed', !!e.on);
  if (e.type === 'finished' && !S.seen.has(`f${e.id}`)) { S.seen.add(`f${e.id}`); notify('ok', 'Download finished', e.name || e.id, { burst: true }); }
  if (e.type === 'torrent-error') notify('bad', 'Torrent problem', `${e.name || e.id}: ${e.message}`);
  if (e.type === 'error') notify('bad', 'Engine problem', e.message);
  if (e.type === 'vpn-killswitch') notify('bad', 'Kill switch engaged', `${e.paused} torrents paused. ${e.message}`);
  if (e.type === 'vpn-restored') notify('ok', 'VPN restored', `${e.resumed} torrents resumed.`, { burst: true });
  if (e.type === 'vpn') updateVpnBanner(api);
});
api.onEngineStatus((s) => { S.engine = s; if (!s.ok) notify('bad', 'Engine could not start', s.error || ''); refresh(); });

// ---------- loop ----------
let firstPaint = true;
async function refresh() {
  try {
    const r = await api.torrents.list();
    S.torrents = r.torrents;
    S.stats = r.stats;
    S.engine = r.engine;
  } catch (err) {
    S.engine = { ok: false, name: 'Engine', error: err.message };
  }
  if (!S._goalTick || Date.now() - S._goalTick > 4000) { S._goalTick = Date.now(); loadGoals(); }
  S.history.push({ dl: S.stats.dl, up: S.stats.up });
  if (S.history.length > 300) S.history.shift();
  renderAll(firstPaint);
  firstPaint = false;
}
function renderAll(animate) {
  renderRail();
  renderList(animate);
  renderDetails(false);
  $('#st-dl').textContent = speed(S.stats.dl);
  $('#st-up').textContent = speed(S.stats.up);
  $('#st-dht').textContent = `DHT ${S.stats.dhtNodes} nodes`;
  const l = S.stats.limits || {};
  $('#st-limits').textContent = l.dl > 0 || l.up > 0 ? `Limits ↓${l.dl > 0 ? speed(l.dl) : '∞'} ↑${l.up > 0 ? speed(l.up) : '∞'}` : 'No speed limits';
  $('#st-engine').textContent = S.engine.ok ? S.engine.name : S.engine.error ? 'Engine stopped' : 'Starting engine';
  $('#st-version').textContent = `· v${S.info?.version ?? ''}${S.info?.builtAt ? ` · updated ${new Date(S.info.builtAt).toLocaleDateString()}` : ' · development build'}`;
  $('#st-dot').classList.toggle('bad', !S.engine.ok);
  drawSeries($('#spark'), 160, 26, [{ color: '--accent', data: S.history.slice(-60).map((h) => h.dl) }, { color: '--up', data: S.history.slice(-60).map((h) => h.up) }]);
  if ($('#view-activity').classList.contains('active')) renderActivity();
}

// ---------- personal wording file ----------
let vocab = {};
try { vocab = JSON.parse(localStorage.getItem('mqb.vocab') || '{}'); } catch { vocab = {}; }
let vocabPairs = [];
function buildVocab() {
  // Every entry also matches its plural (an ordinary final "s"), so "download machines"
  // follows "download machine" even when the file only lists the singular.
  const map = new Map();
  for (const [k, v] of Object.entries(vocab.entries || {})) {
    if (!k || typeof v !== 'string' || /\s{2,}/.test(k)) continue;
    map.set(k.toLowerCase(), v);
    if (!/s$/i.test(k) && !map.has(`${k.toLowerCase()}s`)) map.set(`${k.toLowerCase()}s`, `${v}s`);
  }
  vocabPairs = [...map.entries()].sort((a, b) => b[0].length - a[0].length)
    .map(([k, v]) => [new RegExp(`(^|[^\\p{L}\\p{N}])(${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')})(?=$|[^\\p{L}\\p{N}])`, 'giu'), v]);
}
const vocabText = (t) => { for (const [re, v] of vocabPairs) t = t.replace(re, (m, pre) => pre + v); return t; };
function applyVocab(root = document.body) {
  if (!vocabPairs.length) return;
  if (root.nodeType === 3) root = root.parentElement || document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('input, textarea, script, style, .mono, #vocab-cele') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) { const t = vocabText(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t; }
  // Labels people see or hear outside text nodes: tooltips, screen-reader names, placeholders.
  const els = root.querySelectorAll ? [root, ...root.querySelectorAll('[title], [aria-label], [placeholder]')] : [];
  for (const el of els) for (const a of ['title', 'aria-label', 'placeholder']) {
    const v = el.getAttribute?.(a);
    if (v) { const t = vocabText(v); if (t !== v) el.setAttribute(a, t); }
  }
  const dt = vocabText(document.title); if (dt !== document.title) document.title = dt;
}
function validVocab(d) {
  if (!d || typeof d !== 'object' || d.schemaVersion !== 1 || typeof d.entries !== 'object' || Array.isArray(d.entries)) return false;
  const e = Object.entries(d.entries);
  return e.length > 0 && e.length <= 5000 && e.every(([k, v]) => typeof k === 'string' && typeof v === 'string' && k.length <= 200 && v.length <= 200);
}
async function applyVocabFile(file) {
  if (file.size > 2 * 1024 * 1024) return notify('bad', 'That file is too large', 'Nothing changed.');
  let data;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  if (!validVocab(data)) { Sound.play('invalid'); return notify('bad', 'That file is not a valid personal wording file', 'Nothing changed.'); }
  vocab = { schemaVersion: 1, entries: data.entries };
  try { localStorage.setItem('mqb.vocab', JSON.stringify(vocab)); } catch { /* storage off: applies for this session */ }
  buildVocab();
  applyVocab();
  const headline = data.entries['private vocabulary'] || 'Personal wording applied';
  const cele = $('#vocab-cele');
  $('#vocab-cele-text').textContent = headline;
  $('#vocab-live').textContent = headline;
  cele.hidden = false;
  setTimeout(() => (cele.hidden = true), 3600);
}
buildVocab();
new MutationObserver((muts) => {
  if (!vocabPairs.length) return;
  for (const m of muts) {
    if (m.type === 'characterData') { const t = vocabText(m.target.nodeValue); if (t !== m.target.nodeValue) m.target.nodeValue = t; continue; }
    for (const n of m.addedNodes) if (n.nodeType === 1 || n.nodeType === 3) applyVocab(n);
  }
}).observe(document.body, { childList: true, subtree: true, characterData: true });

try { S.collapsed = JSON.parse(localStorage.getItem('mqb.collapsed') || '{}'); } catch { S.collapsed = {}; }

window.__mqbProbe = () => ({ torrents: S.torrents.length, engine: S.engine, motion: document.documentElement.classList.contains('motion'), theme: document.documentElement.dataset.theme, hosted: api.hosted, addOpen: !$('#add-scrim').hidden, addParse: $('#add-parse').textContent.trim().slice(0, 160) });

(async function boot() {
  S.info = await api.info();
  initFeatures(FBASE).catch(() => {});
  S.settings = await api.settings.get();
  applyAppearance(S.settings.appearance);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => applyAppearance(S.settings.appearance));
  if (api.hosted) { $('#tab-machines').remove(); document.querySelectorAll('[data-win]').forEach((b) => (b.hidden = true)); $('#btn-logout').hidden = false; $('#btn-logout').onclick = api.logout; }
  if (S.info.platform === 'darwin') document.querySelectorAll('[data-win]').forEach((b) => (b.hidden = true));
  await refresh();
  applyVocab();
  api.call('seeding:get').then((r) => drawSeed(r.seeding, r.stopped)).catch(() => {});
  api.call('auto:get').then((a) => $('#btn-alt').setAttribute('aria-pressed', !!(a?.altEnabled || a?.altActive))).catch(() => {});
  setInterval(refresh, 1000);
  if (api.hosted) { updateVpnBanner(api); setInterval(() => updateVpnBanner(api), 5000); document.getElementById('vpn-banner').addEventListener('click', (e) => { if (e.target.closest('[data-go-vpn]')) { switchView('settings'); setTimeout(() => document.getElementById('set-vpn')?.scrollIntoView({ behavior: 'smooth' }), 300); } }); }
  const pending = await api.ready();
  for (const item of pending || []) (item.kind === 'magnet' ? magnetCaught(item) : addTorrentPath(item.path));
  if (!S.settings.firstRunDone && !pending?.length) onboarding();
})();
