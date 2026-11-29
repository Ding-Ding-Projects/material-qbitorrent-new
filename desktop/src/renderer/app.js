import { api } from './bridge.js';
import { parseMagnet } from '../shared/magnet.js';
import { renderVpnCard, updateVpnBanner } from './vpn.js';
import { setupFeatures } from './features.js';
import { attachRegexBuilder } from './regex-builder.js';
import { setupMachines } from './machines.js';
import { openShare } from './share.js';
import { initFeatures, renderTools, renderExtras, featureCommands, FEATURES } from './features/index.js';
import { startOnboarding } from './onboarding.js';
import { startTour, tourCommands } from './tour.js';
import { COMMANDS as REGISTRY, TAB_ORDER, TAB_LABEL, tabCommandId, getCommand, keysFor, findCommand, helpRows, formatBinding } from './shell/shortcuts.js';
import { createNotifier } from './shell/notify.js';
import { createMenu } from './shell/menu.js';
import { createTabs } from './shell/tabs.js';
import { createPalette } from './shell/palette.js';
import { createA11yMenu, clampText, nextTextSize, TEXT_MAX } from './shell/a11y.js';
import { checkVocabulary, makeReplacer } from './shell/vocab.js';
import { anyModalOpen } from './shell/dom.js';
import { DESTINATIONS } from './shell/destinations.js';
import { createSettingsUi, guardNumbers } from './shell/settings-ui.js';
import { openPopover } from './shell/popover.js';
import { guard, checkField } from './shell/guard.js';
import { RANGES } from './shell/validate.js';
import { limitControl, rangeControl, wireRich } from './shell/richctl.js';
import { openQuickAdd, LIST_KINDS } from './shell/quickadd.js';
import { createPanels } from './shell/panels-ui.js';
import { setupCollapsibles } from './shell/collapse.js';
import { createUpdateBanner } from './shell/updatebanner.js';
import { decorateEmptyStates } from './shell/decorate.js';
import { genericItems, whereFor } from './shell/ctxmenu.js';
import { parseWhere, walkPath } from './shell/where.js';
import { provenanceOf, statusLine } from './shell/provenance.js';
import { explanationById } from './shell/explain.js';
import { closeForm } from './shell/form.js';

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

const SHIPPED = 'Material qBittorrent';
const brandName = (a = {}) => String(a.displayName || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) || SHIPPED;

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
      const notes = { tada: [[523, 0], [659, 0.07], [784, 0.14], [1047, 0.22], [784, 0.34], [1047, 0.4], [1319, 0.5]], add: [[660, 0], [880, 0.08]], done: [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]], error: [[220, 0], [196, 0.12]], invalid: [[300, 0], [240, 0.09]], click: [[1200, 0]] }[kind] || [];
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
  root.style.fontSize = `${clampText(a.textSize ?? 100) / 100 * 14}px`;
  root.classList.toggle('hc', !!a.highContrast);
  root.classList.toggle('touch', !!a.largeTargets);
  const name = brandName(a);
  document.querySelector('.titlebar .brand').lastChild.nodeValue = name;
  document.title = name;
  const pn = document.getElementById('pal-name'); if (pn) pn.textContent = `${name} command palette`;
  document.querySelectorAll('[data-brand]').forEach((n) => { n.textContent = name; });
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
const notifier = createNotifier({ $, sound: (k) => Sound.play(k), attachRegexBuilder });
const notify = notifier.notify;
const renderDrawer = notifier.renderDrawer;

// ---------- filtering ----------
function visible({ ignoreRail = false } = {}) {
  let list = S.torrents;
  const f = FILTERS.find((x) => x[0] === S.filter);
  if (!ignoreRail) list = list.filter(f[3]);
  if (S.category && !ignoreRail) list = list.filter((t) => t.category === S.category);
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

// ---------- collapsible search and sort ----------
let filtersCollapsed = false;
try { filtersCollapsed = localStorage.getItem('mqb.filtersCollapsed') === '1'; } catch { /* storage off */ }
function renderFilterNote() {
  const v = $('#view-transfers'); v.classList.toggle('filters-collapsed', filtersCollapsed);
  const b = $('#btn-filters'); b.setAttribute('aria-pressed', filtersCollapsed); b.setAttribute('aria-expanded', !filtersCollapsed);
  b.setAttribute('aria-label', filtersCollapsed ? 'Show search and sort' : 'Hide search and sort'); b.title = b.getAttribute('aria-label');
  const parts = [S.search && `search "${S.search}"`, S.filter !== 'all' && FILTERS.find((f) => f[0] === S.filter)?.[1], S.category && `category ${S.category}`].filter(Boolean);
  const note = $('#filter-note'); const show = filtersCollapsed && parts.length;
  note.hidden = !show;
  if (show) { const t = `Filter active: ${parts.join(', ')}.`; if (note.dataset.t !== t) { note.dataset.t = t; note.innerHTML = `${esc(t)} <button class="btn ghost" type="button" id="filter-show">Show filters</button>`; } }
}
function setFiltersCollapsed(v) { filtersCollapsed = v; try { localStorage.setItem('mqb.filtersCollapsed', v ? '1' : '0'); } catch { /* storage off */ } renderFilterNote(); announce(v ? 'Search and sort hidden' : 'Search and sort shown'); }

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
  const el = $(`.row[data-id="${row.dataset.id}"]`) || row;
  menuUi.open(e.clientX, e.clientY, [
    mi('resume', 'Resume', I.play), mi('pause', 'Pause', I.pause), null,
    ...(movable().length ? [mi('moveToMachine', 'Move to a download machine…', I.folder)] : []),
    mi('copyMagnet', 'Copy magnet link', I.copy), mi('share', 'Share link…', I.magnet), mi('copyHash', 'Copy info hash', I.copy),
    mi('openFolder', 'Open folder', I.folder), mi('exportTorrent', 'Export .torrent', I.file), mi('recheck', 'Force recheck', I.stall), mi('reannounce', 'Reannounce', I.up), null,
    mi('selectAll', 'Select all visible', I.all), mi('invertSelection', 'Invert selection', I.all), mi('selectNone', 'Select none', I.x), null,
    ...lockItems(e.target), mi('remove', 'Remove…', I.trash),
  ], { label: 'Torrent menu', returnTo: el });
});

// ---------- render: details ----------
async function renderDetails(reload) {
  const panel = $('#details');
  $('#view-transfers').classList.toggle('no-details', !S.showDetails);
  panel.hidden = !S.showDetails;
  if (!S.showDetails) return;
  const t = S.torrents.find((x) => x.id === S.focus);
  if (!t) {
    panel.innerHTML = `<div class="empty"><div><div class="art">${icon(I.info)}</div><h2 style="font-size:20px">${S.torrents.length ? 'Pick a torrent' : 'Nothing to show yet'}</h2><p>${S.torrents.length ? 'Its files, peers, trackers and speed appear here.' : 'Add a torrent and its files, peers, trackers and speed appear here.'}</p><div class="acts">${S.torrents.length ? '<button class="btn" data-act="focusFirst">Select the first torrent</button>' : '<button class="btn primary" data-act="add">Add torrent</button>'}</div></div></div>`;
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
  if (e.target.id === 'd-cat') {
    const ids = selectedIds(); const cat = e.target.value.trim();
    const prev = new Map();
    for (const id of ids) { const c = S.torrents.find((t) => t.id === id)?.category || ''; if (c !== cat) (prev.get(c) || prev.set(c, []).get(c)).push(id); }
    const changed = [...prev.values()].flat();
    const same = ids.length - changed.length;
    api.call('torrents:set-category', { ids, category: cat }).then(() => {
      notify(same && changed.length ? 'warn' : 'ok', changed.length ? `Category set for ${changed.length} ${changed.length === 1 ? 'torrent' : 'torrents'}` : 'Category unchanged', `${cat || 'No category'}${same ? `. Skipped ${same} that already had it.` : ''}`,
        { actions: changed.length ? [{ label: 'Undo', run: async () => { for (const [c, grp] of prev) await api.call('torrents:set-category', { ids: grp, category: c }); refresh(); notify('info', 'Category restored', ''); } }] : [] });
      refresh();
    });
  }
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
  focusFirst: () => { const t = visible()[0] || S.torrents[0]; if (!t) return; S.selected = new Set([t.id]); S.focus = t.id; S.detailsCache = null; renderList(false); renderDetails(true); },
  paste: async () => { let txt = ''; try { txt = await navigator.clipboard.readText(); } catch { /* permission */ } openAdd(txt); },
  pause: () => bulkState('pause'),
  resume: () => bulkState('resume'),
  remove: () => { const ids = selectedIds(); if (!ids.length) return; confirmRemove(ids); },
  share: () => { if (api.hosted || !window.mqb?.share) return notify('info', 'Share links need the desktop app', ''); const t = S.torrents.find((x) => x.id === S.focus); if (!t) return notify('info', 'Select a torrent first', ''); openShare(FBASE, { id: t.id, name: t.name }); },
  moveToMachine: () => {
    if (api.hosted || !api.torrents.move) return notify('info', 'Download machines need the desktop app', '');
    const ts = movable();
    if (!ts.length) return notify('info', 'Nothing to move', 'Pick a download that is on this computer and is not already moving.');
    confirmMove(ts);
  },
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
  tour: () => startTour(wizCtx),
  selectAll: () => { visible().forEach((t) => S.selected.add(t.id)); renderList(false); announce(`${S.selected.size} selected`); },
  invertSelection: () => { const next = new Set(); visible().forEach((t) => { if (!S.selected.has(t.id)) next.add(t.id); }); S.selected = next; renderList(false); announce(`${next.size} selected`); },
  selectNone: () => { S.selected = new Set(); renderList(false); announce('Selection cleared'); },
  selectEvery: () => { const all = visible({ ignoreRail: true }); all.forEach((t) => S.selected.add(t.id)); renderList(false); renderRail(); notify('info', `Selected every match: ${all.length}`, S.filter !== 'all' || S.category ? 'This includes torrents hidden by the side filter.' : ''); announce(`${all.length} selected`); },
};

function announce(text) {
  let el = document.getElementById('shell-live');
  if (!el) { el = document.createElement('div'); el.id = 'shell-live'; el.className = 'sr-only'; el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
  el.textContent = ''; setTimeout(() => { el.textContent = text; }, 30);
}
const nameList = (arr) => `${arr.slice(0, 4).join(', ')}${arr.length > 4 ? ` and ${arr.length - 4} more` : ''}`;
// Pause or resume the selection, report what was skipped and offer Undo.
async function bulkState(kind) {
  const ids = selectedIds();
  if (!ids.length) return notify('info', 'Nothing selected', 'Select one or more torrents first.');
  const byId = new Map(S.torrents.map((t) => [t.id, t]));
  const todo = []; const skipped = [];
  for (const id of ids) {
    const t = byId.get(id);
    const why = !t ? 'no longer in the list' : kind === 'pause' ? (t.state === 'paused' ? 'already paused' : null) : (t.state !== 'paused' ? 'not paused' : null);
    why ? skipped.push(`${t?.name || id} (${why})`) : todo.push(id);
  }
  if (todo.length) {
    try { await api.torrents[kind](todo); } catch (e) { return notify('bad', `Could not ${kind}`, e.message || ''); }
  }
  refresh();
  const other = kind === 'pause' ? 'resume' : 'pause';
  const done = kind === 'pause' ? 'Paused' : 'Resumed';
  notify(todo.length ? (skipped.length ? 'warn' : 'ok') : 'info', todo.length ? `${done} ${todo.length} ${todo.length === 1 ? 'torrent' : 'torrents'}` : `Nothing to ${kind}`,
    skipped.length ? `Skipped ${skipped.length}: ${nameList(skipped)}` : '',
    { actions: todo.length ? [{ label: 'Undo', run: async () => { await api.torrents[other](todo); refresh(); notify('info', 'Undone', `${todo.length} ${todo.length === 1 ? 'torrent' : 'torrents'} ${kind === 'pause' ? 'resumed' : 'paused'} again.`); } }] : [] });
}

// Selected downloads that are on this computer, so they can go into a download machine.
function movable() {
  if (api.hosted || !api.torrents.move || S.engine.kind === 'machines') return [];
  return selectedIds().map((id) => S.torrents.find((t) => t.id === id)).filter((t) => t && !t.machine && !t.moving);
}
async function confirmMove(ts) {
  const scrim = $('#mv-scrim');
  const machines = (await api.machines.list()).filter((m) => m.state !== 'failed');
  const one = ts.length === 1;
  $('#mv-lead').textContent = `${one ? `"${ts[0].name}"` : `${ts.length} downloads`} will download inside the machine, starting again from the beginning there. ${one ? 'It is' : 'They are'} removed from this computer only after the machine has ${one ? 'it' : 'them'}. Finished files are copied into your download folder.`;
  $('#mv-machine').innerHTML = '<option value="new">A new download machine</option>' + machines.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.state)})</option>`).join('');
  $('#mv-files').checked = false;
  $('#mv-ok').disabled = false;
  scrim.hidden = false;
  $('#mv-machine').focus();
  $('#mv-cancel').onclick = () => (scrim.hidden = true);
  scrim.onkeydown = (e) => { if (e.key === 'Escape') scrim.hidden = true; };
  $('#mv-ok').onclick = async () => {
    $('#mv-ok').disabled = true;
    const r = await api.torrents.move({ ids: ts.map((t) => t.id), machine: $('#mv-machine').value, deleteFiles: $('#mv-files').checked });
    scrim.hidden = true;
    notify(r.ok ? 'ok' : 'bad', r.ok ? 'Moving to the download machine' : 'Could not move', r.ok ? 'It starts there as soon as the machine is ready. Press Resume to keep it here instead.' : r.error);
    refresh();
  };
}
function confirmRemove(ids) {
  const scrim = $('#rm-scrim');
  const shownIds = new Set(visible().map((t) => t.id));
  const ts = ids.map((id) => S.torrents.find((t) => t.id === id)).filter(Boolean);
  const names = ts.map((t) => t.name);
  const hidden = ts.filter((t) => !shownIds.has(t.id)).length;
  const total = ts.reduce((a, t) => a + (t.size || 0), 0);
  $('#rm-title').textContent = `Remove ${ts.length} ${ts.length === 1 ? 'torrent' : 'torrents'}?`;
  $('#rm-lead').textContent = `${ts.length === 1 ? `"${names[0]}" will` : `${ts.length} torrents (${bytes(total)}) will`} be removed from the list.${hidden ? ` ${hidden} of them ${hidden === 1 ? 'is' : 'are'} hidden by the current filter.` : ''}`;
  $('#rm-preview').innerHTML = ts.length > 1 ? names.slice(0, 5).map((n) => `<li>${esc(n)}</li>`).join('') + (names.length > 5 ? `<li>and ${names.length - 5} more</li>` : '') : '';
  $('#rm-ok').textContent = `Remove ${ts.length}`;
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
function addProblem() {
  const list = [['#add-path', 'path', { label: 'The save folder' }], ['#add-dl', 'number', { ...RANGES.limitKb, label: 'The download limit' }], ['#add-up', 'number', { ...RANGES.limitKb, label: 'The upload limit' }]];
  if (!$('#add-goal-v').hidden) list.push(['#add-goal-v', 'number', { ...(addGoal.type === 'percent' ? RANGES.goalPercent : RANGES.goalGb), required: true, label: 'The goal' }]);
  let first = '';
  for (const [sel, kind, opts] of list) { const el = $(sel); el.dataset.guarded = '1'; const r = checkField(el, kind, opts); if (!r.ok && !first) first = r.message; }
  return first;
}
function renderParse() {
  const raw = $('#add-magnet').value;
  const box = $('#add-parse');
  const ta = $('#add-magnet');
  const finish = (reason) => { const prob = reason || addProblem(); $('#add-submit').disabled = !!prob; $('#add-submit').title = prob ? `Fix this first: ${prob}` : ''; $('#add-why').textContent = prob ? `Add is off. ${prob}` : ''; };
  if (!raw.trim()) { box.innerHTML = ''; ta.classList.remove('invalid'); finish('Paste a magnet link, an info hash or a .torrent address first.'); return null; }
  if (/^https?:\/\/\S+$/i.test(raw.trim())) {
    ta.classList.remove('invalid');
    box.innerHTML = `<div class="parse"><div class="cell" style="grid-column:1/-1"><b>Link to a .torrent file</b><span class="mono" style="word-break:break-all">${esc(raw.trim())}</span></div></div>`;
    finish('');
    return $('#add-submit').disabled ? null : { url: raw.trim() };
  }
  const m = parseMagnet(raw);
  if (!m.ok) {
    ta.classList.remove('invalid'); void ta.offsetWidth; ta.classList.add('invalid');
    box.innerHTML = `<div class="err-msg">${icon(I.err)}${esc(m.error)}</div>`;
    finish(m.error);
    return null;
  }
  ta.classList.remove('invalid');
  const dup = S.torrents.some((t) => t.id === m.infoHash);
  box.innerHTML = `<div class="parse"><div class="cell" style="grid-column:1/-1"><b>Name</b>${esc(m.name || 'Name arrives with the metadata')}</div>
    <div class="cell"><b>Info hash</b><span class="mono">${esc((m.infoHash || m.infoHashV2 || '').slice(0, 20))}…</span></div>
    <div class="cell"><b>Trackers</b>${m.trackers.length}</div><div class="cell"><b>Web seeds</b>${m.webSeeds.length}</div><div class="cell"><b>Size</b>${m.length ? bytes(m.length) : 'Unknown yet'}</div></div>
    ${dup ? `<div class="err-msg" style="color:var(--up)">${icon(I.info)}This torrent is already in your list.</div>` : ''}`;
  finish(dup ? 'This torrent is already in your list.' : '');
  return $('#add-submit').disabled ? null : m;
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
  renderParse();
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
['#add-path', '#add-dl', '#add-up', '#add-goal-v'].forEach((id) => $(id).addEventListener('input', renderParse));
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
const tabDrag = (e) => e.dataTransfer?.types?.includes('application/x-mqb-tab');
addEventListener('dragenter', (e) => { if (tabDrag(e)) return; e.preventDefault(); dragDepth++; $('#drop').hidden = false; });
addEventListener('dragover', (e) => { if (!tabDrag(e)) e.preventDefault(); });
addEventListener('dragleave', (e) => { if (tabDrag(e)) return; if (--dragDepth <= 0) { dragDepth = 0; $('#drop').hidden = true; } });
addEventListener('drop', async (e) => {
  if (tabDrag(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('#drop').hidden = true;
  const text = e.dataTransfer.getData('text/plain');
  if (text && /^magnet:/i.test(text.trim())) return openAdd(text.trim());
  for (const f of e.dataTransfer.files) {
    if (/\.torrent$/i.test(f.name)) await addTorrentBlob(f);
    else if (/\.json$/i.test(f.name) || f.type === 'application/json') await applyVocabFile(f);
    else if (/\.ovpn$/i.test(f.name) && api.machines?.vpnFile && api.pathForFile) { switchView('machines'); await MC.addVpnFile(api.pathForFile(f)); }
    else if (/\.iso$/i.test(f.name) && api.images?.addIso && api.pathForFile) { switchView('machines'); await MC.addIso(api.pathForFile(f)); }
  }
});

// ---------- menus, palette and keyboard (every label comes from shell/shortcuts.js) ----------
const menuUi = createMenu({ $ });
const mi = (id, label, ic) => ({ label, icon: ic, keys: keysFor(id), keyspec: getCommand(id)?.keys || '', run: () => runCommand(id) });
const LOCK_ICON = 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z';
const lockItems = (target) => (window.__mqbLocks?.toggle ? [{ label: 'Lock this element', icon: LOCK_ICON, run: () => window.__mqbLocks.toggle(target?.closest?.('[id]')?.id || target) }] : []);
const openMenu = (x, y, items, opts) => menuUi.open(x, y, items, opts);
const toggleDetails = () => { S.showDetails = !S.showDetails; $('#btn-details').setAttribute('aria-pressed', S.showDetails); renderDetails(true); };
const toggleRegex = () => { S.regex = !S.regex; $('#btn-regex').setAttribute('aria-pressed', S.regex); renderAll(false); };

const H = {
  palette: () => openPalette(), add: () => actions.add(), paste: () => actions.paste(), pause: () => actions.pause(), resume: () => actions.resume(), remove: () => actions.remove(),
  moveToMachine: () => actions.moveToMachine(), openFolder: () => actions.openFolder(), copyMagnet: () => actions.copyMagnet(), copyHash: () => actions.copyHash(), selectAll: () => actions.selectAll(), invertSelection: () => actions.invertSelection(),
  selectNone: () => actions.selectNone(), selectEvery: () => actions.selectEvery(), toggleDetails, toggleRegex, a11yMenu: () => a11y.open(), notifications: () => notifier.toggleDrawer(),
  newTab: () => tabsUi.openCatalogue(), closeTab: () => tabsUi.closeCurrent(), tabLeft: () => tabsUi.move(-1), tabRight: () => tabsUi.move(1), pinTab: () => tabsUi.togglePin(), openEveryTab: () => tabsUi.openEvery(),
  toggleSeeding: () => $('#btn-seed').click(), toggleAlt: () => actions.toggleAlt(), create: () => actions.create(), recheck: () => actions.recheck(), reannounce: () => actions.reannounce(),
  exportTorrent: () => actions.exportTorrent(), share: () => actions.share(), tour: () => actions.tour(), dismissAll: () => notifier.dismissAll(), clearRead: () => notifier.clearRead(),
  ...Object.fromEntries(TAB_ORDER.map((v) => [tabCommandId(v), () => switchView(v)])),
};
const runCommand = (id) => H[id]?.();
const hasCommand = (id) => !!H[id] && !(id.startsWith('go-') && !document.getElementById(`tab-${id.slice(3)}`));

const copyText = (t) => navigator.clipboard.writeText(t).catch(() => {});
const placeLink = (el) => `${location.href.split('#')[0]}${whereFor(el)}`;
const BLANK = '.app, .view, .wrap, .page, .main, .backdrop, .set-main, .set-shell, .toasts';
addEventListener('contextmenu', (e) => {
  const t = e.target instanceof Element ? e.target : document.body;
  if (e.defaultPrevented || t.closest('.row, .menu')) return;
  e.preventDefault();
  let x = e.clientX; let y = e.clientY;
  if (!x && !y) { const r = t.getBoundingClientRect(); x = r.left + 8; y = r.bottom; } // opened from the keyboard
  const tab = t.closest('.tab[data-view]');
  if (tab) return openMenu(x, y, tabsUi.tabMenu(tab.dataset.view), { label: 'Tab menu', returnTo: tab });
  if (t === document.body || t.matches(BLANK)) {
    return openMenu(x, y, [
      mi('add', 'Add torrent', I.magnet), mi('paste', 'Paste magnet', I.magnet), null,
      mi('selectAll', 'Select all visible', I.all), mi('invertSelection', 'Invert selection', I.all), mi('selectNone', 'Select none', I.x), null,
      mi('palette', 'Command palette', I.all), mi('notifications', 'Notifications', I.bell), mi('a11yMenu', 'Accessibility menu', I.info), mi('newTab', 'New tab catalogue', I.all),
      ...lockItems(t),
    ], { label: 'Page menu' });
  }
  const editable = t.closest('input:not([type=password]), textarea');
  const extra = editable && !editable.readOnly && !editable.disabled ? [
    { label: 'Cut', icon: I.copy, run: () => { editable.focus(); document.execCommand('cut'); } },
    { label: 'Paste', icon: I.copy, run: () => { editable.focus(); navigator.clipboard.readText().then((v) => document.execCommand('insertText', false, v)).catch(() => notify('info', 'Paste not allowed', 'Use Ctrl+V instead.')); } },
  ] : [];
  openMenu(x, y, [
    ...genericItems({ el: t, icons: { copy: I.copy, link: I.magnet, info: I.info, edit: I.all, lock: LOCK_ICON }, copy: copyText, notify, explain: settingsUi.explainFor(t), link: placeLink }),
    ...extra, null, mi('palette', 'Command palette', I.all), mi('a11yMenu', 'Accessibility menu', I.info),
  ], { label: 'Element menu', returnTo: t.closest('button, input, select, textarea, a, [tabindex]') || undefined });
});

// ----- appearance, live from anywhere -----
async function setAppearance(patch) {
  S.settings = await api.settings.set({ appearance: patch });
  applyAppearance(S.settings.appearance);
  if ($('#view-settings').classList.contains('active')) renderSettings();
  return S.settings;
}
const A = () => S.settings?.appearance || {};
const cap = (v) => String(v)[0].toUpperCase() + String(v).slice(1);
const cycle = (key, values, def) => () => setAppearance({ [key]: values[(Math.max(0, values.indexOf(A()[key] ?? def)) + 1) % values.length] });
const a11y = createA11yMenu({ $, get: A, set: setAppearance, preview: (p) => applyAppearance({ ...A(), ...p }) });
const LIVE = [
  { id: 'theme', label: 'Theme', desc: 'Dark, light or follow the system', live: { text: () => cap(A().theme || 'dark'), change: cycle('theme', ['system', 'dark', 'light'], 'dark') } },
  { id: 'motion', label: 'Motion', desc: 'Animations: system, on or off', live: { text: () => cap(A().motion || 'system'), change: cycle('motion', ['system', 'on', 'off'], 'system') } },
  { id: 'density', label: 'Density', desc: 'Row height in the transfer list', live: { text: () => cap(A().density || 'comfortable'), change: cycle('density', ['comfortable', 'compact'], 'comfortable') } },
  { id: 'textsize', label: 'Text size', desc: 'Make text and controls larger or smaller, up to 200%', live: { text: () => `${clampText(A().textSize ?? 100)}%`, change: () => setAppearance({ textSize: nextTextSize(A().textSize ?? 100) }) } },
  { id: 'hc', label: 'High contrast', desc: 'Stronger borders and text colours', live: { toggle: true, on: () => !!A().highContrast, text: () => (A().highContrast ? 'On' : 'Off'), change: () => setAppearance({ highContrast: !A().highContrast }) } },
  { id: 'touch', label: 'Larger touch targets', desc: 'Bigger buttons and rows', live: { toggle: true, on: () => !!A().largeTargets, text: () => (A().largeTargets ? 'On' : 'Off'), change: () => setAppearance({ largeTargets: !A().largeTargets }) } },
  { id: 'seeding', label: 'Seeding', desc: 'Let finished torrents keep uploading', live: { toggle: true, on: () => $('#btn-seed').getAttribute('aria-pressed') === 'true', text: () => ($('#btn-seed').getAttribute('aria-pressed') === 'true' ? 'On' : 'Off'), change: () => $('#btn-seed').onclick() } },
  { id: 'alt', label: 'Alternative speed limits', desc: 'Switch to the alternative speed limits', live: { toggle: true, on: () => $('#btn-alt').getAttribute('aria-pressed') === 'true', text: () => ($('#btn-alt').getAttribute('aria-pressed') === 'true' ? 'On' : 'Off'), change: () => actions.toggleAlt() } },
];
const LIVE_TARGET = { theme: ['Appearance', 'Theme'], motion: ['Accessibility', 'Motion'], density: ['Appearance', 'Density'], textsize: ['Accessibility', 'Text size'], seeding: null, alt: null, hc: ['Accessibility', 'High contrast'], touch: ['Accessibility', 'Larger touch targets'] };

// ----- teleport to a Settings row -----
const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
async function gotoSetting(cardTitle, rowLabel) {
  await switchView('settings');
  await new Promise((r) => setTimeout(r, 30));
  settingsUi.reveal(settingsUi.findRow(cardTitle, rowLabel));
}
function settingsEntries() {
  const out = []; const seen = new Set();
  const liveNames = new Set(LIVE.map((l) => norm(l.label)));
  const root = $('#settings');
  root.querySelectorAll('.set-main .card').forEach((card) => {
    const title = card.dataset.card || card.querySelector(':scope > h2')?.firstChild?.textContent.trim();
    if (!title) return;
    const tab = card.closest('[data-panel]')?.querySelector('.set-title')?.textContent || '';
    const add = (id, label, path, hay, run) => { if (seen.has(id)) return; seen.add(id); out.push({ id, kind: 'setting', label, path, hay, run }); };
    add(`set:${title}`, title, `Settings › ${tab}`, card.querySelector(':scope > p')?.textContent || '', () => gotoSetting(title, null));
    card.querySelectorAll('[data-sid]').forEach((row) => {
      const lab = row.dataset.label;
      if (!lab || (liveNames.has(norm(lab)) && (title === 'Appearance' || title === 'Accessibility'))) return;
      const e = explanationById(row.dataset.sid);
      add(`set:${title}:${lab}`, lab, `Settings › ${tab} › ${title}`, `${row.querySelector('.help')?.textContent || ''} ${e ? e.does : ''}`, () => gotoSetting(title, lab));
    });
  });
  return out;
}
function paletteEntries() {
  const out = [];
  const keyOf = (id) => keysFor(id);
  for (const c of REGISTRY) {
    if (c.tab || c.id === 'palette' || !H[c.id]) continue;
    out.push({ id: `cmd:${c.id}`, kind: 'command', label: c.label, keys: keyOf(c.id), run: H[c.id], boost: c.keys ? 1 : 0 });
  }
  for (const v of tabsUi.available()) out.push({ id: `tab:${v}`, kind: 'tab', label: `Go to ${TAB_LABEL[v]}`, hay: DESTINATIONS[v]?.[1], keys: keyOf(tabCommandId(v)), run: () => switchView(v) });
  try { for (const [label, hint, fn] of [...featureCommands(FBASE), ...tourCommands(wizCtx)]) out.push({ id: `f:${label}`, kind: 'command', label, keys: hint || '', run: fn }); } catch { /* feature commands unavailable */ }
  FILTERS.forEach(([id, l]) => out.push({ id: `flt:${id}`, kind: 'command', label: `Show ${l}`, run: () => { S.filter = id; renderAll(true); switchView('transfers'); } }));
  out.push({ id: 'cmd:dock-bottom', kind: 'command', label: 'Dock the details panel at the bottom', run: () => panels.setDock('bottom') });
  out.push({ id: 'cmd:dock-right', kind: 'command', label: 'Dock the details panel on the right', run: () => panels.setDock('right') });
  out.push({ id: 'cmd:reset-panels', kind: 'command', label: 'Reset panel sizes', run: () => panels.reset() });
  out.push({ id: 'cmd:collapse-stats', kind: 'command', label: 'Collapse every statistics card', run: () => collapsibles.setAll(true) });
  out.push({ id: 'cmd:expand-stats', kind: 'command', label: 'Expand every statistics card', run: () => collapsibles.setAll(false) });
  out.push({ id: 'cmd:place-link', kind: 'command', label: 'Go to a place from a copied link', run: async () => { const t = await navigator.clipboard.readText().catch(() => ''); const ok = await teleportHash(t); if (!ok) notify('info', 'No place link on the clipboard', 'Use "Copy link to this place" from any right-click menu first.'); } });
  for (const f of FEATURES.filter((x) => x.render)) out.push({ id: `tool:${f.id}`, kind: 'tool', label: `Tools › ${f.title}`, hay: f.description || '', run: async () => { await switchView('tools'); renderTools($('#tools'), FBASE, f.id); } });
  for (const l of LIVE) {
    const t = LIVE_TARGET[l.id];
    out.push({ id: `live:${l.id}`, kind: 'live', label: l.label, hay: l.desc, live: l.live, boost: 5, run: () => (t ? gotoSetting(t[0], t[1]) : switchView('transfers')) });
  }
  return [...out, ...settingsEntries()];
}
const palette = createPalette({
  $, attachRegexBuilder, getEntries: paletteEntries,
  onOpen: () => { if (!$('#settings').children.length) renderSettings().then(() => palette.refresh()); },
});
function openPalette() { palette.isOpen() ? palette.close() : palette.open(); }
$('#btn-palette').onclick = openPalette;
$('#btn-a11y').onclick = () => a11y.open();

// ----- keyboard -----
const isTyping = (t) => !!t?.closest?.('input, textarea, select, [contenteditable="true"]');
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (e.target.closest?.('.rx-pop') || document.querySelector('.rx-pop')) return;
    for (const id of ['#add-scrim', '#rm-scrim', '#mv-scrim']) $(id).hidden = true;
    if (!$('#drawer').hidden) notifier.closeDrawer();
    return;
  }
  const t = e.target instanceof Element ? e.target : document.body;
  const cmd = findCommand(e, { typing: isTyping(t), modalOpen: anyModalOpen() || palette.isOpen(), listFocus: t === document.body || !!t.closest('#list'), has: hasCommand });
  if (!cmd) return;
  if (palette.isOpen() && cmd.id !== 'palette') return;
  e.preventDefault();
  runCommand(cmd.id);
});
function patchHelpKeyboard() {
  const h = [...$('#help').querySelectorAll('h2')].find((x) => x.textContent.trim() === 'Keyboard');
  const dl = h?.parentElement.querySelector('dl');
  if (dl) dl.innerHTML = helpRows().map(([k, d]) => `<dt>${esc(k)}</dt><dd>${esc(d)}</dd>`).join('');
}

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
$('#btn-dock').onclick = () => panels.setDock(panels.layout.details.dock === 'bottom' ? 'right' : 'bottom');
$('#btn-filters').onclick = () => setFiltersCollapsed(!filtersCollapsed);
$('#filter-note').addEventListener('click', (e) => { if (e.target.closest('#filter-show')) { setFiltersCollapsed(false); $('#search').focus(); } });
$('#btn-select-all').onclick = actions.selectAll;
$('#btn-select-menu').onclick = (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  const shownN = visible().length; const every = visible({ ignoreRail: true }).length;
  const filtered = S.filter !== 'all' || !!S.category || !!S.search;
  openMenu(r.left, r.bottom + 4, [
    { ...mi('selectAll', `Select all visible (${shownN})`, I.all) },
    ...(filtered ? [{ ...mi('selectEvery', `Select every match (${every}, ignoring the side filter)`, I.all) }] : []),
    mi('invertSelection', 'Invert selection', I.all), mi('selectNone', 'Select none', I.x),
  ], { label: 'Selection options', returnTo: e.currentTarget });
};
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
$('#btn-bell').onclick = () => notifier.toggleDrawer();

// ---------- views ----------
addEventListener('mqb:open-tool', async (e) => { await switchView('tools'); renderTools($('#tools'), FBASE, e.detail?.id); });
let MC = null;
let F = null;
function switchView(name) {
  return switchViewNow(name);
}
function switchViewNow(name) {
  tabsUi.ensureOpen(name);
  document.querySelectorAll('.tab[data-view]').forEach((t) => t.setAttribute('aria-selected', t.dataset.view === name));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  tabsUi.sync();
  let p;
  if (name === 'settings') p = renderSettings();
  if (name === 'activity') renderActivity();
  if (name === 'rss') F.renderRss();
  if (name === 'machines') MC.render();
  if (name === 'tools') renderTools($('#tools'), FBASE);
  if (name === 'searchv') F.renderSearch();
  if (name === 'log') F.renderLog();
  if (name === 'help') { F.renderHelp(); patchHelpKeyboard(); }
  return p;
}
F = setupFeatures({ api, notify, $, switchView, share: (id, name) => openShare(FBASE, { id, name }), refresh: () => refresh(), openEngine: () => actions['open-engine'](), rerenderSettings: () => renderSettings(), attachRegexBuilder });
$('#log-filter').addEventListener('input', () => F.renderLog());
MC = setupMachines({ api, notify, $ });
const engineListeners = [];
const confirmTwice = (btn, label = 'Press again to confirm') => { if (btn.dataset.armed === '1') { btn.dataset.armed = ''; return true; } btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = label; setTimeout(() => { btn.dataset.armed = ''; btn.textContent = old; }, 4000); return false; };
const FBASE = { api, notify, esc, $, switchView, share: (ch, a) => window.mqb.share(ch, a), onEvent: (fn) => { engineListeners.push(fn); return () => { const i = engineListeners.indexOf(fn); if (i >= 0) engineListeners.splice(i, 1); }; }, t: (x) => (window.__mqbT ? window.__mqbT(x) : x), confirmTwice, refresh: () => refresh(), rerenderSettings: () => renderSettings() };
// Tabs: every tab is open by default; closed tabs stay closed; see shell/tabs.js.
const tabsUi = createTabs({ $, switchView, notify, menu: menuUi, attachRegexBuilder });

// Settings tabs, panels, collapsible cards, update banner, quick add and deep links.
const panels = createPanels({ $, announce });
const settingsUi = createSettingsUi({ $, getSettings: () => S.settings, attachRegexBuilder, goto: (d) => (d === 'palette' ? openPalette() : switchView(d)), motion: () => document.documentElement.classList.contains('motion') });
guardNumbers($('#settings'));
const quickDeps = () => ({
  call: (ch, ...a) => api.call(ch, ...a), notify, torrents: () => S.torrents, selected: () => [...S.selected], hosted: api.hosted,
  pickFolder: () => api.torrents.pickFolder(), watchDir: () => S.watchDir || '', changed: () => { renderSettings(); },
  openTool: async (id, title) => {
    const host = document.createElement('div');
    const scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.id = 'qa-scrim';
    scrim.innerHTML = `<div class="dialog qa-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}" style="width:min(760px,100%);max-height:90vh;overflow:auto"><div id="qa-tool"></div><footer><button type="button" class="btn primary" id="qa-tool-done">Done</button></footer></div>`;
    document.body.appendChild(scrim);
    const opener = document.activeElement;
    const close = () => { scrim.remove(); opener?.focus?.(); renderSettings(); };
    scrim.querySelector('#qa-tool-done').onclick = close;
    scrim.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    scrim.querySelector('#qa-tool-done').focus();
    await renderTools(scrim.querySelector('#qa-tool'), FBASE, id);
    scrim.querySelector('#tools-back')?.closest('.row2')?.remove();
  },
});
async function teleport(w) {
  if (!w) return false;
  await switchView(w.view);
  if (w.anchor?.type === 'sid') { await new Promise((r) => setTimeout(r, 30)); return settingsUi.reveal(settingsUi.findSid(w.anchor.value)); }
  let el = null;
  for (let i = 0; i < 15 && !el; i++) { el = w.anchor ? document.getElementById(w.anchor.value) : document.getElementById(`view-${w.view}`); if (!el) await new Promise((r) => setTimeout(r, 100)); }
  if (!el) return false;
  el = walkPath(el, w.path);
  el.scrollIntoView({ block: 'center', behavior: document.documentElement.classList.contains('motion') ? 'smooth' : 'auto' });
  el.classList.remove('pulse-hit'); void el.offsetWidth; el.classList.add('pulse-hit');
  setTimeout(() => el.classList.remove('pulse-hit'), 3600);
  return true;
}
const teleportHash = (h) => teleport(parseWhere(h, { views: TAB_ORDER }));
addEventListener('hashchange', () => teleportHash(location.hash));
window.__mqbTeleport = teleportHash;
window.__mqbShell = { get settingsUi() { return settingsUi; }, get panels() { return panels; }, get updateBanner() { return updateBanner; } };
const collapsibles = setupCollapsibles({ announce, summaries: { 'act-session': () => `${S.torrents.length} torrents`, 'act-engine': () => (S.engine.ok ? `${S.engine.name} running` : S.engine.error || 'Starting') } });
const updateBanner = createUpdateBanner({
  $, feature: api.feature ? (id, action, ...args) => api.feature(id, action, ...args) : null, onEvent: (fn) => FBASE.onEvent(fn), notify, announce, confirmTwice,
  openUpdates: async () => { await switchView('tools'); renderTools($('#tools'), FBASE, 'auto-updates'); },
});
decorateEmptyStates({ $, clearNotifySearch: () => { const q = $('#drawer-q'); if (q) { q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); } }, go: (d) => { if (d.startsWith('settings:downloads')) { gotoSetting('Downloads', 'Notifications'); notifier.closeDrawer(); } else if (d === 'settings:machines') { switchView('settings').then(() => settingsUi.showTab('machines')); } else switchView(d); } });

// Onboarding wizard and guided tour (src/renderer/onboarding.js, tour.js).
const wizCtx = { api, notify, $, switchView, refresh: () => refresh(), t: (x) => (window.__mqbT ? window.__mqbT(x) : x), applyAppearance };
window.__mqbStartTour = (view) => startTour(wizCtx, view);
window.__mqbStartOnboarding = () => startOnboarding(wizCtx, { force: true });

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
const sw = (id, on, label) => `<button class="switch" role="switch" id="${id}" aria-checked="${!!on}" aria-label="${esc(label)}"></button>`;
const segHtml = (attrs, val, opts) => `<div class="seg" ${attrs} role="group">${opts.map(([v, l, dis]) => `<button type="button" data-v="${v}" aria-pressed="${val === v}" ${dis ? `disabled title="${esc(dis)}"` : ''}>${l}</button>`).join('')}</div>`;
const PROVIDER_NAMES = [['multipass', 'Multipass'], ['virtualbox', 'VirtualBox'], ['vmware', 'VMware'], ['hyperv', 'Hyper-V'], ['sandbox', 'Windows Sandbox']];
let settingsRun = Promise.resolve();
function renderSettings() { settingsRun = settingsRun.catch(() => {}).then(doRenderSettings); return settingsRun; }
async function listCounts() {
  const out = {};
  try { const r = await api.call('rss:get'); out.feeds = r.config.feeds.length; out.rules = r.config.rules.length; } catch { out.feeds = 0; out.rules = 0; }
  try { const r = await api.call('speed:get'); out.speed = r.rules.length; } catch { out.speed = 0; }
  try { out.watch = (await api.call('auto:get')).watchDir || ''; } catch { out.watch = ''; }
  try { out.scheduled = (JSON.parse(localStorage.getItem('mqb.f.scheduled-settings.rules') || '[]') || []).length; } catch { out.scheduled = 0; }
  S.watchDir = out.watch;
  out.cats = [...new Set(S.torrents.map((t) => t.category).filter(Boolean))];
  out.tags = [...new Set(S.torrents.flatMap((t) => t.tags || []))];
  return out;
}
async function doRenderSettings() {
  const s = S.settings = await api.settings.get();
  const a = s.appearance || {};
  const lim = (v) => (v > 0 ? Math.round(v / 1024) : 0);
  const ACCENTS = ['#7C5CFF', '#00B3A4', '#FF8A3D', '#3D7BFF', '#E0457B'];
  const ftp = await api.ftp.status().catch(() => null);
  const L = await listCounts();
  const prov = provenanceOf(S.info);
  const lay = panels.layout;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const listRow = (k, help) => { const m = LIST_KINDS.find((x) => x.kind === k); return `<div class="setting"><span class="lbl">${esc(m.label)}</span><p class="help">${help}</p><div class="ctl"><button type="button" class="btn plus" data-qa="${k}" aria-label="${esc(m.plus)}" title="${esc(m.plus)}">${icon('M12 5v14M5 12h14')}Add</button>${m.where ? `<button type="button" class="btn ghost" data-open="${m.where}">Open</button>` : ''}</div></div>`; };
  const mach = s.machines || {};
  let tools = null; if (!api.hosted && api.machines) { try { tools = await api.machines.tools(); } catch { tools = {}; } }
  const provOk = (p) => ({ multipass: tools?.multipass || tools?.autoInstall, virtualbox: tools?.virtualbox || tools?.autoInstall, vmware: tools?.vmware, hyperv: tools?.hyperv, sandbox: tools?.sandbox }[p]);
  const machineCard = !api.hosted && api.machines ? `<div class="card" data-tab="machines"><h2>Download machines</h2><p>Throwaway Ubuntu or Windows machines that run torrents so only finished files reach your computer. Changes apply to the next torrent you add.</p>
    <div class="setting"><span class="lbl">One machine or many</span><p class="help">One per download keeps torrents apart. A shared machine is faster for many small downloads.</p><div class="ctl">${segHtml('data-mc="mode"', mach.mode, [['per-download', 'One per download'], ['shared', 'One shared machine']])}</div></div>
    <div class="setting"><span class="lbl">System</span><p class="help">The operating system inside the machine.</p><div class="ctl">${segHtml('data-mc="os"', mach.os, [['ubuntu', 'Ubuntu'], ['windows', 'Windows 11', mach.provider === 'multipass' ? 'Multipass only makes Ubuntu machines' : '']])}</div></div>
    <div class="setting"><span class="lbl">After the download</span><p class="help">Disposable machines delete themselves once the files are copied out.</p><div class="ctl">${segHtml('data-mc="keep"', mach.disposable ? 'dispose' : 'keep', [['dispose', 'Delete it'], ['keep', 'Keep it', mach.provider === 'sandbox' ? 'Windows Sandbox is always wiped' : '']])}</div></div>
    <div class="setting"><span class="lbl">NordVPN inside the download machine</span><p class="help">Connects to a P2P server and turns on its kill switch.</p><div class="ctl">${sw('set-mc-vpn', mach.nordvpn, 'NordVPN inside the download machine')}</div></div>
    <div class="setting"><span class="lbl">Provider</span><p class="help">${provOk(mach.provider) ? 'Ready on this computer.' : 'This provider is not installed yet; some are installed for you.'}</p><div class="ctl">${segHtml('data-mc="provider"', mach.provider, PROVIDER_NAMES.map(([v, l]) => [v, l, provOk(v) ? '' : 'Not available on this computer']))}</div></div>
    <div class="setting"><span class="lbl">Download images automatically</span><p class="help">Fetches the system image in the background before your first download needs it.</p><div class="ctl">${sw('set-mc-prefetch', mach.prefetch !== false, 'Download images automatically')}</div></div>
    <div class="setting"><label for="set-mc-token">NordVPN access token</label><p class="help">${s.machineVpn?.hasToken ? 'A token is saved. Type to replace it.' : 'Nord Account, NordVPN, Access token. Used by every download machine, unless you choose an OpenVPN file in Download machines.'}</p><div class="ctl"><input class="field" id="set-mc-token" type="password" autocomplete="off" spellcheck="false"></div></div>
    <div class="setting" data-label="NordVPN service credentials"><span class="lbl">NordVPN service credentials</span><p class="help">${s.machineVpn?.hasService ? 'Saved. Type to replace them.' : 'Manual setup username and password. Used by Windows machines.'}</p><div class="ctl"><label class="sr-only" for="set-mc-suser">Service username</label><input class="field" id="set-mc-suser" autocomplete="off" placeholder="Username" style="min-width:150px"><label class="sr-only" for="set-mc-spass">Service password</label><input class="field" id="set-mc-spass" type="password" autocomplete="off" placeholder="Password" style="min-width:150px"></div></div>
    <div class="setting"><label for="set-mc-country">NordVPN country</label><p class="help">Optional. Empty uses the fastest P2P server.</p><div class="ctl"><input class="field" id="set-mc-country" value="${esc(s.machineVpn?.country || '')}" placeholder="Canada"><button class="btn primary" type="button" id="set-mc-save">Save</button></div></div>
  </div>` : '';
  $('#settings').innerHTML = `
  <div class="card" data-tab="general"><h2>General</h2><p>The name this app shows for itself.</p>
    <div class="setting"><label for="set-name">App name</label><p class="help">Shown in the title bar, window title, tray, notifications, About and the command palette. Empty means ${esc(SHIPPED)}.</p><div class="ctl"><input class="field" id="set-name" maxlength="60" value="${esc(a.displayName || '')}" placeholder="${esc(SHIPPED)}"><button class="btn" type="button" id="set-name-reset" ${a.displayName ? '' : 'disabled'}>Reset</button></div></div>
  </div>
  <div class="card"><h2>Downloads</h2><p>Where new torrents go and how they start.</p>
    <div class="setting"><label for="set-path">Default save folder</label><p class="help">Used for every new torrent. Typed and browsed paths are checked the same way.</p><div class="ctl"><input class="field" id="set-path" value="${esc(s.savePath)}">${api.hosted ? '' : '<button class="btn" id="set-path-browse">Browse</button>'}</div></div>
    <div class="setting"><span class="lbl">Add torrents paused</span><p class="help">Gives you time to pick files first.</p><div class="ctl">${sw('set-paused', s.addPaused, 'Add torrents paused')}</div></div>
    <div class="setting"><span class="lbl">Notifications</span><p class="help">Toasts in the window always appear.</p><div class="ctl">${sw('set-notify', s.notifications, 'Notifications')}</div></div>
  </div>
  <div class="card"><h2>Lists</h2><p>Everything Settings can point you at, with an Add button right here.</p>
    ${listRow('rss-feed', L.feeds ? plural(L.feeds, 'feed', 'feeds') + ' followed.' : 'No feeds yet. Add one to see new items.')}
    ${listRow('rss-rule', L.rules ? plural(L.rules, 'rule', 'rules') + ' saved.' : 'No download rules yet.')}
    ${listRow('speed-rule', L.speed ? plural(L.speed, 'rule', 'rules') + ' saved.' : 'No smart speed rules yet.')}
    ${listRow('category', L.cats.length ? `In use: ${esc(L.cats.slice(0, 5).join(', '))}${L.cats.length > 5 ? ' and more' : ''}.` : 'No categories yet. They come from your torrents.')}
    ${listRow('tag', L.tags.length ? `In use: ${esc(L.tags.slice(0, 5).join(', '))}${L.tags.length > 5 ? ' and more' : ''}.` : 'No tags yet.')}
    ${listRow('tracker', 'Added to a torrent you pick.')}
    ${listRow('watch-folder', L.watch ? `Watching <span class="mono">${esc(L.watch)}</span>.` : 'No watched folder set.')}
    ${listRow('scheduled', L.scheduled ? plural(L.scheduled, 'rule', 'rules') + ' saved.' : 'No scheduled rules yet.')}
  </div>
  <div class="card"><h2>Speed</h2><p>Global limits. The slider's left end, or an empty box, means unlimited.</p>
    <div class="setting"><label for="set-dl">Download limit (KB/s)</label><p class="help">Unlimited when empty.</p><div class="ctl">${limitControl({ id: 'set-dl', valueKb: lim(s.limits.dl), label: 'Download limit' })}</div></div>
    <div class="setting"><label for="set-up">Upload limit (KB/s)</label><p class="help">Unlimited when empty.</p><div class="ctl">${limitControl({ id: 'set-up', valueKb: lim(s.limits.up), label: 'Upload limit' })}<button class="btn primary" id="set-lim-save">Apply</button></div></div>
  </div>
  <div class="card" id="set-engine"><h2>Engine</h2><p>The built-in engine works out of the box. Or drive a qBittorrent (for example qbittorrent-nox built from this repository) through its Web API.</p>
    <div class="setting"><span class="lbl">Engine</span><p class="help">Now: ${esc(S.engine.name)}${S.engine.version ? ` ${esc(S.engine.version)}` : ''}</p><div class="ctl"><div class="seg" id="set-engine-seg"><button data-engine="builtin" aria-pressed="${s.engine === 'builtin'}">Built-in</button><button data-engine="qbittorrent" aria-pressed="${s.engine === 'qbittorrent'}">qBittorrent Web API</button></div></div></div>
    <div id="qbt-fields" ${s.engine === 'qbittorrent' ? '' : 'hidden'}>
      <div class="setting"><label for="qbt-url">Web UI address</label><p class="help">For example http://127.0.0.1:8080</p><div class="ctl"><input class="field" id="qbt-url" value="${esc(s.qbt.url)}"></div></div>
      <div class="setting"><label for="qbt-user">Username</label><p class="help">The Web UI account.</p><div class="ctl"><input class="field" id="qbt-user" value="${esc(s.qbt.username)}" autocomplete="username"></div></div>
      <div class="setting"><label for="qbt-pass">Password</label><p class="help">${s.qbt.hasPassword ? 'A password is saved. Type to replace it.' : 'Not saved yet.'}</p><div class="ctl"><input class="field" id="qbt-pass" type="password" autocomplete="current-password"></div></div>
      <div class="setting"><span class="lbl">Connection</span><p class="help" id="qbt-result"></p><div class="ctl"><button class="btn" id="qbt-test">Test connection</button><button class="btn primary" id="qbt-save">Save and connect</button></div></div>
    </div>
  </div>
  ${api.hosted ? `<div class="card" id="set-ftp"><h2>FTP harvest</h2><p>Download finished files from any device on your network with an FTP client.</p>
    ${ftp ? `<div class="setting"><span class="lbl">FTP server</span><p class="help">${ftp.running ? `Running at <span class="mono">${esc(ftp.url)}</span>` : 'Stopped'}</p><div class="ctl">${sw('ftp-on', ftp.enabled, 'FTP server')}</div></div>
    <div class="setting"><span class="lbl">Read only</span><p class="help">Recommended.</p><div class="ctl">${sw('ftp-ro', ftp.readOnly, 'Read only')}</div></div>
    <div class="setting"><label for="ftp-host">Address for FTP clients</label><p class="help">Detected: ${esc(ftp.detectedHost || 'not yet')}. Leave empty to use the detected address.</p><div class="ctl"><input class="field" id="ftp-host" style="min-width:180px" value="${esc(ftp.publicHost || '')}" placeholder="${esc(ftp.detectedHost || '192.168.1.20')}"><button class="btn" id="ftp-host-save">Apply</button></div></div>
    <div class="setting"><span class="lbl">Sign-in</span><p class="help">Use your owner account name and password. Passive ports ${esc(ftp.pasvRange)}.</p><div class="ctl"><button class="btn" id="ftp-copy">${icon(I.copy)}Copy FTP URL</button></div></div>` : '<p>FTP status is unavailable.</p>'}
  </div>` : `<div class="card"><h2>Magnet links</h2><p>Open magnet links from your browser straight into ${esc(brandName(a))}.</p>
    <div class="setting"><span class="lbl">Default app for magnet links</span><p class="help">${s.isMagnetHandler ? 'This app opens magnet links.' : 'Another app (or none) opens magnet links right now.'}</p><div class="ctl">${sw('set-magnet', s.isMagnetHandler, 'Default app for magnet links')}</div></div>
  </div>`}
  ${machineCard}
  <div class="card"><h2>Appearance</h2><p>Make it yours.</p>
    <div class="setting"><span class="lbl">Accent colour</span><p class="help">Used for buttons, progress and highlights.</p><div class="ctl"><div class="swatches">${ACCENTS.map((c) => `<button class="swatch" style="background:${c}" data-accent="${c}" aria-label="Accent ${c}" aria-pressed="${a.accent.toLowerCase() === c.toLowerCase()}"></button>`).join('')}<input type="color" id="set-accent-custom" value="${esc(a.accent)}" aria-label="Custom accent colour" style="width:44px;height:34px;border:0;background:none"></div></div></div>
    <div class="setting"><span class="lbl">Theme</span><p class="help">Follow the system, or pick one.</p><div class="ctl"><div class="seg" data-seg="theme">${['system', 'dark', 'light'].map((v) => `<button data-v="${v}" aria-pressed="${a.theme === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div></div>
    <div class="setting"><span class="lbl">Density</span><p class="help">Row height in the transfer list.</p><div class="ctl"><div class="seg" data-seg="density">${['comfortable', 'compact'].map((v) => `<button data-v="${v}" aria-pressed="${a.density === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div></div>
    <div class="setting"><span class="lbl">Panel layout</span><p class="help">Details panel: ${lay.details.dock === 'bottom' ? `bottom, ${lay.details.h} px tall` : `right, ${lay.details.w} px wide`}. Notification centre: ${lay.drawer.w} px wide. Drag a panel edge or use the arrow keys on it to resize.</p><div class="ctl"><div class="seg" data-dock>${[['right', 'Dock right'], ['bottom', 'Dock bottom']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${lay.details.dock === v}">${l}</button>`).join('')}</div><button class="btn" type="button" id="set-panels-reset">Reset sizes</button></div></div>
  </div>
  <div class="card"><h2>Accessibility</h2><p>Sizing, contrast, motion and sound.</p>
    <div class="setting"><label for="set-textsize">Text size</label><p class="help">Makes all text and controls larger or smaller, from 85% up to 200%.</p><div class="ctl">${rangeControl({ id: 'set-textsize', value: clampText(a.textSize ?? 100), min: 85, max: 200, step: 5, unit: '%', label: 'Text size' })}</div></div>
    <div class="setting"><span class="lbl">High contrast</span><p class="help">Uses brighter text and heavier outlines.</p><div class="ctl">${sw('set-hc', a.highContrast, 'High contrast')}</div></div>
    <div class="setting"><span class="lbl">Larger touch targets</span><p class="help">Good for touch screens and shaky hands.</p><div class="ctl">${sw('set-touch', a.largeTargets, 'Larger touch targets')}</div></div>
    <div class="setting"><span class="lbl">Motion</span><p class="help">Animations and transitions.</p><div class="ctl"><div class="seg" data-seg="motion">${['system', 'on', 'off'].map((v) => `<button data-v="${v}" aria-pressed="${a.motion === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div></div>
    <div class="setting"><span class="lbl">Sounds</span><p class="help">Short sounds for added, finished and failed.</p><div class="ctl">${sw('set-sounds', a.sounds !== false, 'Sounds')}${rangeControl({ id: 'set-volume', value: a.volume ?? 60, min: 0, max: 100, step: 5, unit: '%', label: 'Volume' })}</div></div>
  </div>
  <div class="card" data-tab="about"><h2>About</h2><dl class="kv"><dt>App</dt><dd data-brand>${esc(brandName(a))}</dd><dt>Version</dt><dd>${esc(prov.version || 'unavailable')}</dd><dt>Code name</dt><dd>${esc(prov.codeName || 'none recorded for this build')}</dd><dt>Build</dt><dd class="mono" title="${esc(prov.commitFull || '')}">${esc(prov.commit || 'local checkout, no build record')}</dd><dt>Updated</dt><dd>${esc(prov.updated || 'unavailable (development build)')}</dd><dt>Licence</dt><dd>GPL-2.0-or-later, based on qBittorrent</dd></dl><footer style="justify-content:flex-start"><button class="btn" type="button" id="about-copy">${icon(I.copy)}Copy build details</button></footer></div>`;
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
  vc.id = 'set-vocab';
  vc.dataset.tab = 'general';
  $('#settings').appendChild(vc);
  drawVocabCard();
  wireRich($('#settings'));
  guardExternal($('#settings'));
  settingsUi.organize($('#settings'));
  applyVocab($('#settings'));
}
// Validation for forms whose markup belongs to other modules (VPN, rotation).
function guardExternal(root) {
  const g = (fields, buttons) => guard({ root, fields, buttons });
  if (root.querySelector('#vpn-dns')) g([{ sel: '#vpn-dns', kind: 'dns', optional: true }], ['#vpn-dns-save']);
  if (root.querySelector('#vpn-subnet')) g([{ sel: '#vpn-subnet', kind: 'cidr', opts: { label: 'Subnet' } }], ['#vpn-subnet-add']);
  if (root.querySelector('#vpn-port')) g([{ sel: '#vpn-port', kind: 'port' }], ['#vpn-port-add']);
  if (root.querySelector('#vpn-token')) g([{ sel: '#vpn-token', kind: 'secret', opts: { label: 'The access token', min: 16 } }], ['#vpn-token-save']);
  for (const [id, max] of [['#rot-gb', 100000], ['#rot-min', 525600]]) { const el = root.querySelector(id); if (el) { el.min = 0; el.max = max; } }
}
// States: none (no file), loaded (N entries), invalid (why), confirm (replace?).
const vocabUi = { kind: 'none', reason: '', pending: null };
function vocabStateHtml() {
  const n = Object.keys(vocab.entries || {}).length;
  if (vocabUi.kind === 'invalid') return `<div class="vc-state bad" role="status"><b>Invalid file.</b> ${esc(vocabUi.reason)} Nothing changed${n ? `; your ${n} phrases are still applied` : ''}.</div>`;
  if (vocabUi.kind === 'confirm') return `<div class="vc-state confirm" role="alertdialog" aria-label="Replace personal wording"><b>Replace your personal wording?</b> The current file has ${n} entries; the new one has ${vocabUi.pending.count}.<div class="acts"><button class="btn primary" id="vc-replace">Replace</button><button class="btn" id="vc-keep">Keep current</button></div></div>`;
  if (n) return `<div class="vc-state ok" role="status">Loaded: ${n} ${n === 1 ? 'entry' : 'entries'} applied.</div>`;
  return '<div class="vc-state" role="status">No file loaded.</div>';
}
function drawVocabCard() {
  const vc = $('#set-vocab');
  if (!vc) return;
  const n = Object.keys(vocab.entries || {}).length;
  vc.innerHTML = `<h2>Personal wording</h2><p>Drop a personal wording file (JSON) anywhere on the window, or upload it here. It stays on this device. Limits: 256 KiB, 8 levels deep, phrases up to 160 characters, replacements up to 1000.</p>
    <div class="setting"><span class="lbl">Wording file</span><div class="help" id="vc-state">${vocabStateHtml()}</div><div class="ctl"><button class="btn" id="vc-up">${n ? 'Replace file' : 'Upload'}</button><button class="btn" id="vc-clear" ${n ? '' : 'disabled'}>Clear</button><input type="file" id="vc-file" accept=".json,application/json" hidden></div></div>`;
  $('#vc-up').onclick = () => $('#vc-file').click();
  $('#vc-file').onchange = async (e) => { const f = e.target.files[0]; if (f) await applyVocabFile(f); e.target.value = ''; };
  $('#vc-clear').onclick = () => { try { localStorage.removeItem('mqb.vocab'); } catch { /* storage off */ } location.reload(); };
  $('#vc-replace') && ($('#vc-replace').onclick = () => commitVocab(vocabUi.pending));
  $('#vc-keep') && ($('#vc-keep').onclick = () => { vocabUi.kind = vocab.entries ? 'loaded' : 'none'; vocabUi.pending = null; drawVocabCard(); $('#vc-up')?.focus(); });
}
function wireSettings() {
  const root = $('#settings');
  const set = async (patch) => { S.settings = await api.settings.set(patch); applyAppearance(S.settings.appearance); };
  const toggle = (id, fn) => { const b = $(`#${id}`); if (b) b.onclick = async () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); await fn(v); }; };
  // Path: typed or browsed, one rule. Saved only when valid.
  const path = $('#set-path');
  const savePath = (val) => { const r = checkField(path, 'path', { required: true, label: 'The save folder' }); if (r.ok) set({ savePath: val.trim() }).then(() => notify('ok', 'Save folder updated', val.trim())); };
  path.oninput = () => checkField(path, 'path', { required: true, label: 'The save folder' });
  path.onchange = (e) => savePath(e.target.value);
  $('#set-path-browse') && ($('#set-path-browse').onclick = async () => { const p = await api.torrents.pickFolder(); if (p) { path.value = p; savePath(p); } });
  toggle('set-paused', (v) => set({ addPaused: v }));
  toggle('set-notify', (v) => set({ notifications: v }));
  toggle('set-magnet', async (v) => { await set({ magnetHandler: v }); notify(S.settings.isMagnetHandler === v ? 'ok' : 'bad', v ? 'Magnet links registered' : 'Magnet links released', S.settings.isMagnetHandler === v ? 'Your system will use this choice.' : 'The system did not accept the change.'); renderSettings(); });
  toggle('ftp-on', async (v) => { const r = await api.ftp.set({ enabled: v }); notify(r?.running === v ? 'ok' : 'bad', v ? 'FTP server started' : 'FTP server stopped', r?.url || r?.error || ''); renderSettings(); });
  toggle('ftp-ro', (v) => api.ftp.set({ readOnly: v }));
  if ($('#ftp-host')) guard({ root, fields: [{ sel: '#ftp-host', kind: 'host', optional: true, opts: { label: 'The FTP address' } }], buttons: ['#ftp-host-save'] });
  $('#ftp-host-save') && ($('#ftp-host-save').onclick = async () => { const r = await api.ftp.set({ publicHost: $('#ftp-host').value.trim() }); notify(r?.running ? 'ok' : 'bad', 'FTP address saved', r?.url || r?.error || ''); renderSettings(); });
  $('#ftp-copy') && ($('#ftp-copy').onclick = async () => { const f = await api.ftp.status(); await navigator.clipboard.writeText(f.url).catch(() => {}); notify('ok', 'FTP URL copied', f.url); });
  guard({ root, fields: [{ sel: '#set-dl', kind: 'number', optional: true, opts: { ...RANGES.limitKb, label: 'The download limit' } }, { sel: '#set-up', kind: 'number', optional: true, opts: { ...RANGES.limitKb, label: 'The upload limit' } }], buttons: ['#set-lim-save'] });
  $('#set-dl').dataset.guarded = $('#set-up').dataset.guarded = '1';
  $('#set-lim-save').onclick = () => { const k = (id) => (+$(id).value > 0 ? +$(id).value * 1024 : -1); set({ limits: { dl: k('#set-dl'), up: k('#set-up') } }).then(() => notify('ok', 'Speed limits applied', '')); };
  $('#set-engine-seg').onclick = async (e) => {
    const b = e.target.closest('[data-engine]'); if (!b) return;
    if (b.dataset.engine === 'qbittorrent') { $('#qbt-fields').hidden = false; $('#set-engine-seg').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); return; }
    await set({ engine: 'builtin' }); notify('ok', 'Switched engine', 'Built-in engine'); refresh(); renderSettings();
  };
  const qbtVals = () => ({ url: $('#qbt-url').value.trim(), username: $('#qbt-user').value, password: $('#qbt-pass').value });
  guard({ root, fields: [{ sel: '#qbt-url', kind: 'url', opts: { label: 'The Web UI address' } }, { sel: '#qbt-user', kind: 'name', opts: { label: 'The username', max: 100 } }], buttons: ['#qbt-test', '#qbt-save'] });
  $('#qbt-test') && ($('#qbt-test').onclick = async () => { const r = await api.engine.testQbt(qbtVals()); const el = $('#qbt-result'); el.className = `help result ${r.ok ? 'ok' : 'bad'}`; el.textContent = r.ok ? `Connected to qBittorrent ${r.version}` : r.error; });
  $('#qbt-save') && ($('#qbt-save').onclick = async () => { await set({ engine: 'qbittorrent', qbt: qbtVals() }); refresh(); renderSettings(); });
  // Download machines, in place.
  root.querySelectorAll('[data-mc]').forEach((g) => (g.onclick = async (e) => {
    const b = e.target.closest('[data-v]'); if (!b || b.disabled) return;
    const k = g.dataset.mc; const v = b.dataset.v;
    await api.machines.setOptions(k === 'keep' ? { disposable: v === 'dispose' } : { [k]: v });
    renderSettings();
  }));
  toggle('set-mc-vpn', async (v) => { await api.machines.setOptions({ nordvpn: v }); renderSettings(); });
  toggle('set-mc-prefetch', (v) => api.images.prefetch(v));
  if ($('#set-mc-save')) {
    guard({ root, fields: [{ sel: '#set-mc-token', kind: 'secret', optional: true, opts: { label: 'The access token', min: 16 } }, { sel: '#set-mc-suser', kind: 'name', optional: true, opts: { label: 'The service username', max: 100 } }, { sel: '#set-mc-spass', kind: 'secret', optional: true, opts: { label: 'The service password', min: 8 } }, { sel: '#set-mc-country', kind: 'name', optional: true, opts: { label: 'The country', max: 60 } }], buttons: ['#set-mc-save'] });
    $('#set-mc-save').onclick = async () => { await api.machines.setVpn({ token: $('#set-mc-token').value, serviceUser: $('#set-mc-suser').value, servicePass: $('#set-mc-spass').value, country: $('#set-mc-country').value }); notify('ok', 'NordVPN details saved', 'New download machines connect automatically.'); renderSettings(); };
  }
  // Lists: quick add and open.
  root.addEventListener('click', (e) => {
    const q = e.target.closest('[data-qa]');
    if (q) return openQuickAdd(q.dataset.qa, quickDeps(), q);
    const o = e.target.closest('[data-open]');
    if (o) switchView(o.dataset.open);
  });
  document.querySelectorAll('[data-accent]').forEach((b) => (b.onclick = () => set({ appearance: { accent: b.dataset.accent } }).then(renderSettings)));
  $('#set-accent-custom').onchange = (e) => set({ appearance: { accent: e.target.value } }).then(renderSettings);
  document.querySelectorAll('[data-seg]').forEach((g) => (g.onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; g.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); set({ appearance: { [g.dataset.seg]: b.dataset.v } }); }));
  root.querySelector('[data-dock]').onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; panels.setDock(b.dataset.v); renderSettings(); };
  $('#set-panels-reset').onclick = () => { panels.reset(); renderSettings(); notify('ok', 'Panel sizes reset', 'The details panel is docked on the right at its default size.'); };
  // Text size: slider and number box, live preview, saved when valid.
  const ts = $('#set-textsize'); ts.dataset.guarded = '1';
  ts.oninput = (e) => { const r = checkField(ts, 'number', { ...RANGES.textSize, label: 'Text size', required: true }); if (r.ok) applyAppearance({ ...S.settings.appearance, textSize: r.value }); };
  ts.onchange = () => { const r = checkField(ts, 'number', { ...RANGES.textSize, label: 'Text size', required: true }); if (r.ok) set({ appearance: { textSize: r.value } }); };
  // App name: validated, applied everywhere, one-action reset.
  const nm = $('#set-name');
  nm.oninput = () => { checkField(nm, 'name', { required: false, max: 60, label: 'The name' }); };
  nm.onchange = () => { const r = checkField(nm, 'name', { required: false, max: 60, label: 'The name' }); if (r.ok) set({ appearance: { displayName: r.value } }).then(() => { notify('ok', r.value ? 'App name changed' : 'App name reset', r.value || SHIPPED); renderSettings(); }); };
  $('#set-name-reset').onclick = () => set({ appearance: { displayName: '' } }).then(() => { notify('ok', 'App name reset', SHIPPED); renderSettings(); });
  toggle('set-sounds', (v) => set({ appearance: { sounds: v } }));
  toggle('set-hc', (v) => set({ appearance: { highContrast: v } }));
  toggle('set-touch', (v) => set({ appearance: { largeTargets: v } }));
  const vol = $('#set-volume'); vol.dataset.guarded = '1';
  vol.onchange = (e) => { const r = checkField(vol, 'number', { ...RANGES.volume, label: 'Volume', required: true }); if (r.ok) set({ appearance: { volume: r.value } }).then(() => Sound.play('add')); };
  $('#about-copy').onclick = async () => { const p = provenanceOf(S.info); const t = [brandName(S.settings.appearance), p.version, p.codeName, p.commitFull && `build ${p.commitFull}`, `Updated ${p.updated || 'unavailable'}`].filter(Boolean).join('\n'); await navigator.clipboard.writeText(t).catch(() => {}); notify('ok', 'Build details copied', ''); };
}

// ---------- engine events ----------
api.onEngineEvent((e) => {
  for (const fn of engineListeners) { try { fn(e); } catch { /* feature listener */ } }
  if (e.type === 'vpn-rotating') notify('info', 'Changing NordVPN server', e.key === 'local' ? 'Torrents pause for a moment.' : e.key);
  if (e.type === 'vpn-rotated') notify(e.ok ? 'ok' : 'bad', e.ok ? 'New NordVPN server' : 'NordVPN server change failed', e.ok ? `${e.server || ''}${e.ip ? ` · ${e.ip}` : ''}` : e.error || '');
  if (e.type === 'goal-reached') { notify('ok', 'Download goal reached', `${e.name}: paused at ${e.goal}. Resume any time to finish the rest.`, { burst: true }); loadGoals().then(() => renderAll(false)); }
  if (e.type && e.type.startsWith('machine') && $('#view-machines').classList.contains('active')) MC.machineEvent();
  if (e.type === 'image' && $('#view-machines').classList.contains('active')) MC.imageEvent();
  if (e.type === 'machine-vpn-signin') { notify('info', 'NordVPN sign-in needed', 'Open Download machines and press "Sign in with NordVPN". Your download starts once the VPN is on.'); }
  if (e.type === 'machine-vpn') notify(e.error ? 'bad' : 'ok', e.error ? 'NordVPN sign-in failed' : e.state === 'connected' ? 'NordVPN connected in the download machine' : 'Signed in, connecting', e.error || '', { burst: e.state === 'connected' });
  if (e.type === 'image' && e.state === 'done') notify('ok', 'System image ready', 'Saved in the cache for every new download machine.');
  if (e.type === 'image' && e.state === 'failed' && !e.verb) notify('bad', 'System image download failed', e.error || ''); // a failed copy of your own ISO is reported where you added it
  if (e.type === 'moved') notify('ok', 'Moved to the download machine', `${e.name} now downloads in ${e.machine}.`, { burst: true });
  if (e.type === 'move-failed') notify('bad', 'The move did not work', `${e.name} stays on this computer. ${e.error}`);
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
  const pv = provenanceOf(S.info || {});
  const stv = $('#st-version');
  const line = `· ${statusLine(pv)}`;
  if (stv.textContent !== line) { stv.textContent = line; stv.title = pv.commitFull ? `Build ${pv.commitFull}` : 'No build record: this looks like a development build.'; }
  renderFilterNote();
  collapsibles.refresh();
  $('#st-dot').classList.toggle('bad', !S.engine.ok);
  drawSeries($('#spark'), 160, 26, [{ color: '--accent', data: S.history.slice(-60).map((h) => h.dl) }, { color: '--up', data: S.history.slice(-60).map((h) => h.up) }]);
  if ($('#view-activity').classList.contains('active')) renderActivity();
}

// ---------- personal wording file ----------
let vocab = {};
try { vocab = JSON.parse(localStorage.getItem('mqb.vocab') || '{}'); } catch { vocab = {}; }
let wording = makeReplacer();
vocabUi.kind = vocab.entries ? 'loaded' : 'none';
function buildVocab() { wording = makeReplacer(vocab.entries); }
const VOCAB_SKIP = 'input, textarea, script, style, .mono, #vocab-cele';
const VOCAB_ATTRS = ['title', 'aria-label', 'placeholder'];
// What was last written over each text, so the original is rewritten, never the replacement.
const worded = new WeakMap();
function reword(node, slot, current, write) {
  const slots = worded.get(node) || {};
  const from = slots[slot]?.to === current ? slots[slot].from : current;
  const to = wording.text(from);
  if (to === current) return;
  worded.set(node, { ...slots, [slot]: { from, to } });
  write(to);
}
const wordText = (n) => { if (!n.parentElement?.closest(VOCAB_SKIP)) reword(n, 'text', n.nodeValue, (t) => { n.nodeValue = t; }); };
// Labels people see or hear outside text nodes: tooltips, screen-reader names, placeholders.
const wordAttr = (el, a) => { const v = el.getAttribute?.(a); if (v) reword(el, a, v, (t) => el.setAttribute(a, t)); };
function applyVocab(root = document.body) {
  if (!wording.size) return;
  if (root.nodeType === 3) return wordText(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(wordText);
  for (const el of [root, ...root.querySelectorAll(VOCAB_ATTRS.map((a) => `[${a}]`).join(', '))]) for (const a of VOCAB_ATTRS) wordAttr(el, a);
  const title = document.querySelector('title')?.firstChild;
  if (title) wordText(title);
}
async function applyVocabFile(file) {
  let text = '';
  try { text = await file.text(); } catch { text = ''; }
  const r = checkVocabulary(text, file.size);
  if (!r.ok) {
    vocabUi.kind = 'invalid'; vocabUi.reason = r.reason; vocabUi.pending = null;
    Sound.play('invalid');
    notify('bad', 'That file is not a valid personal wording file', `${r.reason} Nothing changed.`);
    drawVocabCard();
    return;
  }
  if (vocab.entries && Object.keys(vocab.entries).length) {
    // Something is already loaded: ask before replacing it.
    vocabUi.kind = 'confirm'; vocabUi.pending = r;
    drawVocabCard();
    notify('warn', 'Replace your personal wording?', `The new file has ${r.count} entries.`, { actions: [{ label: 'Replace', run: () => commitVocab(r) }, { label: 'Keep current', run: () => { vocabUi.kind = 'loaded'; vocabUi.pending = null; drawVocabCard(); } }] });
    return;
  }
  commitVocab(r);
}
function commitVocab(r) {
  vocab = { schemaVersion: 1, entries: { ...r.entries } };
  vocabUi.kind = 'loaded'; vocabUi.pending = null; vocabUi.reason = '';
  try { localStorage.setItem('mqb.vocab', JSON.stringify(vocab)); } catch { /* storage off: applies for this session */ }
  buildVocab();
  applyVocab();
  Sound.play('tada');
  const headline = r.entries['private vocabulary'] || 'Personal wording applied';
  const cele = $('#vocab-cele');
  $('#vocab-cele-text').textContent = headline;
  $('#vocab-live').textContent = headline;
  cele.hidden = false;
  setTimeout(() => (cele.hidden = true), 3600);
  drawVocabCard();
}
buildVocab();
const vocabWatch = new MutationObserver((muts) => {
  if (!wording.size) return;
  for (const m of muts) {
    if (m.type === 'characterData') wordText(m.target);
    else if (m.type === 'attributes') wordAttr(m.target, m.attributeName);
    else for (const n of m.addedNodes) if (n.nodeType === 1 || n.nodeType === 3) applyVocab(n);
  }
});
vocabWatch.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: VOCAB_ATTRS });
if (document.querySelector('title')) vocabWatch.observe(document.querySelector('title'), { childList: true, subtree: true, characterData: true });

try { S.collapsed = JSON.parse(localStorage.getItem('mqb.collapsed') || '{}'); } catch { S.collapsed = {}; }

window.__mqbProbe = () => ({ torrents: S.torrents.length, engine: S.engine, motion: document.documentElement.classList.contains('motion'), theme: document.documentElement.dataset.theme, hosted: api.hosted, addOpen: !$('#add-scrim').hidden, addParse: $('#add-parse').textContent.trim().slice(0, 160) });

(async function boot() {
  S.info = await api.info();
  initFeatures(FBASE).catch(() => {});
  S.settings = await api.settings.get();
  applyAppearance(S.settings.appearance);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => applyAppearance(S.settings.appearance));
  if (api.hosted) document.documentElement.dataset.hosted = '1';
  if (api.hosted) { $('#tab-machines').remove(); document.querySelectorAll('[data-win]').forEach((b) => (b.hidden = true)); $('#btn-logout').hidden = false; $('#btn-logout').onclick = api.logout; }
  if (S.info.platform === 'darwin') document.querySelectorAll('[data-win]').forEach((b) => (b.hidden = true));
  tabsUi.init();
  await refresh();
  applyVocab();
  api.call('seeding:get').then((r) => drawSeed(r.seeding, r.stopped)).catch(() => {});
  api.call('auto:get').then((a) => $('#btn-alt').setAttribute('aria-pressed', !!(a?.altEnabled || a?.altActive))).catch(() => {});
  setInterval(refresh, 1000);
  if (api.hosted) { updateVpnBanner(api); setInterval(() => updateVpnBanner(api), 5000); document.getElementById('vpn-banner').addEventListener('click', (e) => { if (e.target.closest('[data-go-vpn]')) { switchView('settings'); setTimeout(() => document.getElementById('set-vpn')?.scrollIntoView({ behavior: 'smooth' }), 300); } }); }
  if (location.hash.includes('where=')) teleportHash(location.hash);
  const pending = await api.ready();
  for (const item of pending || []) (item.kind === 'magnet' ? magnetCaught(item) : addTorrentPath(item.path));
  if (!pending?.length) startOnboarding(wizCtx);
})();
