// Guided "Take a tour": an anchored coach card with a highlight ring on the
// real element. One tour per view plus an overview. Pure helpers are exported
// for unit tests; the DOM part is below.

export const TOUR_KEY = 'mqb.tour';

// Each step: sel (CSS selector; commas allowed), title, body, optional view to switch to first.
export const TOURS = {
  overview: { title: 'Overview', view: 'transfers', steps: [
    { sel: '#btn-add', title: 'Add torrents', body: 'Paste a magnet link, an info hash or a link to a .torrent file. You can also drop files on the window.', view: 'transfers' },
    { sel: '#tab-machines', title: 'Download machines', body: 'Run each torrent inside its own throwaway machine so only finished files reach your computer.' },
    { sel: '#tab-tools', title: 'Tools', body: 'Handy local tools, all offline.' },
    { sel: '#tab-rss', title: 'RSS', body: 'Follow feeds and let rules download new items for you.' },
    { sel: '#tab-settings', title: 'Settings', body: 'Engine, automation, appearance and backups. Every setting explains itself.' },
    { sel: '.status', title: 'Status', body: 'Live speeds, DHT, limits and the engine at a glance.' },
  ] },
  transfers: { title: 'Transfers', view: 'transfers', steps: [
    { sel: '#btn-add', title: 'Add torrents', body: 'Paste a magnet link, an info hash or a link to a .torrent file. You can also drop files on the window.' },
    { sel: '#rail', title: 'Filters', body: 'Narrow the list by state, category or tag. Counts update live.' },
    { sel: '#search', title: 'Search the list', body: 'Type to filter by name, hash or tag. The regex button switches to regular expressions.' },
    { sel: '#list', title: 'Your torrents', body: 'Click to select, Ctrl or Shift to select more, right-click for every action.' },
    { sel: '#details', title: 'Details', body: 'Files with priorities, peers, trackers, category, tags and more for the selected torrent. Turn the panel on with the button in the toolbar.' },
    { sel: '#btn-seed', title: 'Seeding', body: 'Choose whether finished torrents keep seeding.' },
  ] },
  machines: { title: 'Download machines', view: 'machines', steps: [
    { sel: '#mc-on, #mc-off', title: 'Turn it on or off', body: 'Use download machines for new torrents, or switch back to another engine.' },
    { sel: '#mc-mode', title: 'One machine or many', body: 'One per download keeps torrents apart. A shared machine is faster for many small downloads.' },
    { sel: '#mc-os', title: 'System', body: 'Choose Ubuntu or Windows 11 for new download machines.' },
    { sel: '.providers', title: 'Provider', body: 'Pick the virtualization tool. Each card says whether it is ready on this computer.' },
    { sel: '#mc-images', title: 'System images', body: 'Images are fetched ahead of time and cached so new machines start quickly.' },
  ] },
  activity: { title: 'Activity', view: 'activity', steps: [
    { sel: '#act-dl', title: 'Download speed', body: 'Live speed across every torrent.' },
    { sel: '#chart', title: 'Speed chart', body: 'The last five minutes of download and upload speed.' },
    { sel: '#act-session', title: 'Session', body: 'Totals for this session.' },
    { sel: '#act-engine', title: 'Engine', body: 'Which engine is running and its state.' },
  ] },
  tools: { title: 'Tools', view: 'tools', steps: [
    { sel: '#tools section', title: 'Tool groups', body: 'Tools are grouped by purpose. Everything runs offline on this computer.' },
    { sel: '#tools .tool-card', title: 'Open a tool', body: 'Choose a card to open that tool. The All tools button brings you back.' },
    { sel: '#tab-tools', title: 'Always one click away', body: 'This tab keeps the tool list. The command palette (Ctrl+Shift+F) finds any tool by name.' },
  ] },
  rss: { title: 'RSS', view: 'rss', steps: [
    { sel: '#rss-url', title: 'Feed address', body: 'Paste the address of an RSS or Atom feed.' },
    { sel: '#rss-add', title: 'Add the feed', body: 'The feed is checked and its items listed below.' },
    { sel: '#rss-every', title: 'How often', body: 'How many minutes between feed refreshes.' },
    { sel: '#rr-name', title: 'Download rules', body: 'Rules match new items with regular expressions and download them for you.' },
  ] },
  searchv: { title: 'Search', view: 'searchv', steps: [
    { sel: '#sr-q', title: 'Search', body: 'Searches with the qBittorrent search plugins you have installed.' },
    { sel: '#sr-cat', title: 'Category', body: 'Limit the search to one kind of content.' },
    { sel: '#sr-results', title: 'Results', body: 'Pick a result to add it as a torrent.' },
  ] },
  log: { title: 'Log', view: 'log', steps: [
    { sel: '#log-filter', title: 'Filter the log', body: 'Type a regular expression to show only matching lines.' },
    { sel: '#log-list', title: 'What happened', body: 'Automation, RSS, VPN and engine events with the reason for each.' },
    { sel: '#tab-log', title: 'Log tab', body: 'Come back here whenever you want to know why the app did something.' },
  ] },
  help: { title: 'Help', view: 'help', steps: [
    { sel: '#help-tour', title: 'Take a tour', body: 'Start this guided tour again at any time.' },
    { sel: '#help .grid2', title: 'Keyboard and how it works', body: 'Shortcuts, engines, magnet links and automation explained.' },
    { sel: '#help .card:last-child', title: 'What is new', body: 'The changes in each version.' },
  ] },
  settings: { title: 'Settings', view: 'settings', steps: [
    { sel: '#set-path', title: 'Download folder', body: 'New torrents are saved here unless you pick another folder when adding.' },
    { sel: '#set-engine', title: 'Engine', body: 'Choose the built-in engine, download machines or a qBittorrent you run.' },
    { sel: '#set-auto', title: 'Automation', body: 'Share limits, the queue, alternative speeds and a watched folder.' },
    { sel: '#set-accent-custom', title: 'Appearance', body: 'Accent colour, theme, motion and text size.' },
    { sel: '#set-rerun-setup', title: 'Run setup again', body: 'Open the first-run wizard again to change the basics.' },
  ] },
};

// ---------- pure logic ----------

const defaultVisible = (el) => {
  if (!el) return false;
  if (typeof el.getBoundingClientRect !== 'function') return true;
  const r = el.getBoundingClientRect();
  return r.width > 0 || r.height > 0;
};

/** Split steps into those whose target exists now and those that do not. */
export function filterSteps(steps, query, visible = defaultVisible) {
  const present = [], missing = [];
  for (const s of steps) (visible(query(s.sel)) ? present : missing).push(s);
  return { present, missing };
}

/** First usable step from `from` going `dir` (+1/-1). Missing targets are skipped and reported. */
export function resolveStep(steps, from, dir, query, visible = defaultVisible) {
  const skipped = [];
  for (let i = from; i >= 0 && i < steps.length; i += dir) {
    if (visible(query(steps[i].sel))) return { index: i, skipped };
    skipped.push(steps[i].title);
  }
  return { index: -1, skipped };
}

export const tourKeys = () => Object.keys(TOURS);

export function serializeTour(state) {
  return JSON.stringify({ v: 1, active: state.active ?? null, last: state.last ?? {}, done: state.done ?? {} });
}
export function parseTour(raw) {
  const empty = { active: null, last: {}, done: {} };
  try {
    const o = JSON.parse(raw);
    if (!o || o.v !== 1) return empty;
    const last = {};
    for (const [k, v] of Object.entries(o.last ?? {})) if (TOURS[k] && Number.isInteger(v) && v >= 0 && v < TOURS[k].steps.length) last[k] = v;
    const done = {};
    for (const k of Object.keys(o.done ?? {})) if (TOURS[k] && o.done[k]) done[k] = true;
    return { active: TOURS[o.active] ? o.active : null, last, done };
  } catch { return empty; }
}

/** Card position: below the target, above if it does not fit, clamped to the window. */
export function placeCard(r, vw, vh, cw = 360, ch = 240) {
  const left = Math.min(Math.max(12, r.left), Math.max(12, vw - cw - 12));
  let top = r.bottom + 16;
  if (top + ch > vh) top = r.top - ch - 16 >= 12 ? r.top - ch - 16 : Math.max(12, vh - ch - 12);
  return { left, top };
}

// ---------- DOM ----------

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = () => { try { return globalThis.localStorage; } catch { return null; } };
const load = () => parseTour(store()?.getItem(TOUR_KEY));
const persist = (s) => { try { store()?.setItem(TOUR_KEY, serializeTour(s)); } catch { /* storage unavailable */ } };
const query = (sel) => { try { return document.querySelector(sel); } catch { return null; } };
let current = null; // the running tour's teardown

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function settle(sel) {
  for (let i = 0; i < 12; i++) { if (defaultVisible(query(sel))) return; await wait(60); }
}

export async function startTour(ctx, view, { restart = false } = {}) {
  current?.();
  const t = (s) => ctx.t?.(s) ?? s;
  const state = load();
  const key = TOURS[view] ? view : (state.active && TOURS[state.active] ? state.active : 'overview');
  const tour = TOURS[key];
  let i = restart ? 0 : state.last[key] ?? 0;
  const resumed = i > 0;
  const prevFocus = document.activeElement;
  const motion = document.documentElement.classList.contains('motion');

  const ring = document.createElement('div'); ring.id = 'tour-ring'; ring.setAttribute('aria-hidden', 'true');
  if (!motion) ring.style.animation = 'none';
  if (!motion) ring.style.transition = 'none';
  const card = document.createElement('div'); card.id = 'tour';
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'tour-title'); card.setAttribute('aria-describedby', 'tour-body'); card.tabIndex = -1;
  document.body.append(ring, card);

  let target = null;
  const remember = (extra = {}) => persist({ ...state, active: key, last: { ...state.last, [key]: i }, ...extra });

  function place() {
    if (!target) return;
    const r = target.getBoundingClientRect();
    Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px`, display: '' });
    const p = placeCard(r, innerWidth, innerHeight, 360, card.offsetHeight || 240);
    Object.assign(card.style, { left: `${p.left}px`, top: `${p.top}px`, width: '360px' });
  }

  function end(done) {
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place, true);
    ring.remove(); card.remove();
    if (done) { const s = load(); const last = { ...s.last }; delete last[key]; persist({ active: null, last, done: { ...s.done, [key]: true } }); }
    else remember();
    current = null;
    try { prevFocus?.focus?.(); } catch { /* element gone */ }
  }

  async function show(from, dir, note = '') {
    const steps = tour.steps;
    // Switch to the step's view first (steps may name one; the tour itself has a default).
    const stepAt = steps[Math.min(Math.max(from, 0), steps.length - 1)];
    const v = stepAt.view || tour.view;
    if (v) { ctx.switchView?.(v); await settle(stepAt.sel); }
    const r = resolveStep(steps, from, dir, query);
    if (r.index < 0) {
      // Nothing left in this direction: finish on a forward walk, stay put on a backward one.
      if (dir > 0) { renderEnd(r.skipped); return; }
      return show(from + 1, 1, r.skipped.length ? `${t('Skipped, not on screen')}: ${r.skipped.join(', ')}.` : '');
    }
    i = r.index;
    const miss = r.skipped.length ? `${t('Skipped, not on screen')}: ${r.skipped.join(', ')}.` : note;
    const s = steps[i];
    const sv = s.view || tour.view;
    if (sv && sv !== v) { ctx.switchView?.(sv); await settle(s.sel); }
    target = query(s.sel);
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' });
    remember();
    draw(s, miss);
  }

  function draw(s, miss) {
    const total = tour.steps.length;
    const stepText = t('Step {n} of {m}').replace('{n}', i + 1).replace('{m}', total);
    card.innerHTML = `<small style="color:var(--muted)" id="tour-step">${esc(stepText)}</small>
      <h3 id="tour-title" style="margin:4px 0;font:700 19px var(--display)">${esc(t(s.title))}</h3>
      <p id="tour-body" style="margin:0 0 12px;color:var(--muted)">${esc(t(s.body))}</p>
      ${miss ? `<p class="help" id="tour-note" role="status" style="margin:0 0 10px;font-size:12px">${esc(miss)}</p>` : ''}
      ${resumed && i === (state.last[key] ?? 0) && !miss ? `<p class="help" style="margin:0 0 10px;font-size:12px">${esc(t('Resumed where you left off.'))} <button class="btn ghost" id="tour-restart" style="height:28px;padding:0 10px">${esc(t('Start over'))}</button></p>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="tour-close" aria-label="${esc(t('Close tour'))}">${esc(t('Close'))}</button><button class="btn" id="tour-back" ${i ? '' : 'hidden'}>${esc(t('Back'))}</button><button class="btn" id="tour-skip">${esc(t('Skip this step'))}</button><button class="btn primary" id="tour-next">${esc(i === total - 1 ? t('Done') : t('Next'))}</button></div>
      <div class="sr-only" aria-live="polite">${esc(`${stepText}. ${t(s.title)}. ${t(s.body)} ${miss}`)}</div>`;
    card.querySelector('#tour-close').onclick = () => end(false);
    card.querySelector('#tour-back').onclick = back;
    card.querySelector('#tour-skip').onclick = fwd;
    card.querySelector('#tour-next').onclick = fwd;
    const rs = card.querySelector('#tour-restart');
    if (rs) rs.onclick = () => show(0, 1);
    place();
    card.querySelector('#tour-next').focus({ preventScroll: true });
  }

  function renderEnd(skipped) {
    ring.style.display = 'none';
    card.innerHTML = `<h3 id="tour-title" style="margin:4px 0;font:700 19px var(--display)">${esc(t('Tour finished'))}</h3><p id="tour-body" style="margin:0 0 12px;color:var(--muted)">${esc(t('You can take this tour again from Help, Settings or the command palette.'))}${skipped?.length ? ` ${esc(t('Skipped, not on screen'))}: ${esc(skipped.join(', '))}.` : ''}</p><div style="display:flex;gap:8px"><button class="btn primary" id="tour-next">${esc(t('Done'))}</button></div>`;
    card.querySelector('#tour-next').onclick = () => end(true);
    card.querySelector('#tour-next').focus({ preventScroll: true });
  }

  const fwd = () => (i >= tour.steps.length - 1 ? end(true) : show(i + 1, 1));
  const back = () => (i > 0 ? show(i - 1, -1) : undefined);
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); return; }
    const tag = e.target?.tagName;
    if (e.target?.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); fwd(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  current = () => end(false);
  await show(i, 1);
}

/** Visible offer after onboarding: a small card with Take a tour / Not now. */
export function offerTourAfterOnboarding(ctx) {
  const t = (s) => ctx.t?.(s) ?? s;
  if (store()?.getItem('mqb.tourOffered')) return;
  try { store()?.setItem('mqb.tourOffered', '1'); } catch { /* storage unavailable */ }
  const card = document.createElement('div');
  card.id = 'tour-offer'; card.className = 'card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'tour-offer-t');
  Object.assign(card.style, { position: 'fixed', right: '20px', bottom: '56px', width: '320px', zIndex: 91 });
  card.innerHTML = `<h2 id="tour-offer-t">${esc(t('Want a quick tour?'))}</h2><p>${esc(t('A short walk through the main screens. You can start it again from Help, Settings or Ctrl+Shift+F.'))}</p><footer style="justify-content:flex-start"><button class="btn primary" id="tour-offer-go">${esc(t('Take a tour'))}</button><button class="btn ghost" id="tour-offer-no">${esc(t('Not now'))}</button></footer>`;
  document.body.appendChild(card);
  const close = () => { card.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey, true);
  card.querySelector('#tour-offer-go').onclick = () => { close(); startTour(ctx, 'overview', { restart: true }); };
  card.querySelector('#tour-offer-no').onclick = close;
  card.querySelector('#tour-offer-go').focus();
}

/** Palette commands in the app's [label, hint, run] shape. */
export function tourCommands(ctx) {
  return [
    ['Take a tour', 'Guided overview', () => startTour(ctx, 'overview')],
    ...Object.entries(TOURS).filter(([k]) => k !== 'overview').map(([k, v]) => [`Tour: ${v.title}`, 'Guided tour of this page', () => startTour(ctx, k)]),
  ];
}
