// Settings as tabs: a vertical tab list, its own search with the regex builder, per-tab counts,
// an info popover on every row, and teleport to a row (switch tab, scroll, pulse).
import { esc } from './dom.js';
import { TABS, tabForCard, explanationFor, fallbackExplanation, explanationById, provenance } from './explain.js';
import { openPopover, closePopover, explanationSections } from './popover.js';
import { checkNumber } from './validate.js';

const TAB_KEY = 'mqb.settingsTab';
const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
const INFO_PATH = 'M12 16v-5m0-3h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18';
const labelOf = (row) => row.querySelector(':scope > label, :scope > .lbl, :scope > legend, label, .lbl, legend') || row;
const textOf = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

export function createSettingsUi({ $, getSettings, attachRegexBuilder, goto, motion = () => false, store = globalThis.localStorage }) {
  const state = { tab: (() => { try { return store.getItem(TAB_KEY) || 'general'; } catch { return 'general'; } })(), q: '', regex: false };
  let root = null;
  let items = []; // { el, card, tab, label, hay, kind }

  const cardTitle = (card) => textOf(card.querySelector(':scope > h2')).replace(/\s+/g, ' ');
  const rowsOf = (card) => [...card.querySelectorAll('[data-sid], .setting')];

  function infoButton(entry, label) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'info';
    b.dataset.explain = entry.id;
    b.setAttribute('aria-label', `Explain: ${label}`);
    b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false');
    b.title = `About: ${label}`;
    b.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${INFO_PATH}"/></svg>`;
    return b;
  }

  // Every row gets one info button, an id and a haystack for search.
  function enhance(card, title) {
    const rows = rowsOf(card);
    for (const row of rows) {
      const lab = labelOf(row);
      const clone = lab.cloneNode(true); clone.querySelectorAll('.info, .opt').forEach((n) => n.remove());
      const label = row.dataset.label || textOf(clone);
      if (!label) continue;
      const help = textOf(row.querySelector('.help'));
      const entry = explanationFor(title, label) || fallbackExplanation({ card: title, label, help });
      row.dataset.sid = entry.id; row.dataset.label = label; row.dataset.card = title;
      if (entry.generic) row.dataset.unexplained = '1';
      lab.querySelectorAll('.info').forEach((n) => n.remove());
      lab.appendChild(document.createTextNode(' '));
      lab.appendChild(infoButton(entry, label));
    }
    // A card with no rows (for example About, or an extension card) gets one card-level info button.
    if (!rows.length) {
      const h = card.querySelector(':scope > h2');
      if (h && !h.querySelector('.info')) {
        const entry = explanationById(`${norm(title).replace(/[^a-z0-9]+/g, '-')}.card`) || fallbackExplanation({ card: title, label: title, help: textOf(card.querySelector(':scope > p')) });
        card.dataset.sid = entry.id; card.dataset.label = title; card.dataset.card = title;
        if (entry.generic) card.dataset.unexplained = '1';
        h.appendChild(document.createTextNode(' ')); h.appendChild(infoButton(entry, title));
      }
    }
  }

  function organize(host) {
    root = host;
    const scroller = host.closest('.view') || host;
    const scrollTop = scroller.scrollTop;
    const cards = [...host.querySelectorAll('.card')].filter((c) => !c.parentElement.closest('.card'));
    const shell = document.createElement('div');
    shell.className = 'set-shell';
    shell.innerHTML = `<div class="set-side"><div class="set-search"><label class="search"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span class="sr-only">Search settings</span><input id="set-q" type="search" placeholder="Search all settings" autocomplete="off" spellcheck="false" value="${esc(state.q)}"><button class="iconbtn" id="set-rx" type="button" aria-pressed="${state.regex}" aria-label="Use regular expression" title="Regular expression (Alt+R)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3v10M12.7 5.5l8.6 5M12.7 10.5l8.6-5M4 21a2 2 0 1 0 4 0 2 2 0 0 0-4 0"/></svg></button></label><p class="set-msg" id="set-msg" role="status" aria-live="polite"></p></div>
      <div class="set-tabs" role="tablist" aria-orientation="vertical" aria-label="Settings sections">${TABS.map(([id, label]) => `<button type="button" role="tab" id="stab-${id}" data-stab="${id}" aria-controls="spanel-${id}" aria-selected="false" tabindex="-1"><span class="t">${esc(label)}</span><span class="cnt" aria-hidden="true">0</span><span class="sr-only cnt-sr"></span></button>`).join('')}</div></div>
      <div class="set-main">${TABS.map(([id, label]) => `<div role="tabpanel" id="spanel-${id}" data-panel="${id}" aria-labelledby="stab-${id}" hidden tabindex="-1"><h2 class="set-title">${esc(label)}</h2></div>`).join('')}</div>`;
    const panels = Object.fromEntries(TABS.map(([id]) => [id, shell.querySelector(`[data-panel="${id}"]`)]));
    items = [];
    for (const card of cards) {
      const title = cardTitle(card);
      const tab = card.dataset.tab || tabForCard(title);
      enhance(card, title);
      panels[tab].appendChild(card);
    }
    // Wrappers that held cards are now empty.
    host.innerHTML = '';
    host.appendChild(shell);
    for (const [tab, panel] of Object.entries(panels)) {
      for (const card of panel.querySelectorAll(':scope > .card')) {
        const title = card.dataset.card || cardTitle(card);
        const rows = rowsOf(card);
        const own = rows.length ? rows : [card];
        for (const el of own) items.push({ el, card, tab, label: el.dataset.label || title, kind: rows.length ? 'row' : 'card' });
      }
    }
    for (const it of items) {
      const entry = explanationById(it.el.dataset.sid) || null;
      const help = textOf(it.el.querySelector?.('.help'));
      it.hay = norm(`${it.label} ${help} ${it.card.dataset.card || ''} ${entry ? `${entry.does} ${entry.when}` : ''} ${TABS.find(([i]) => i === it.tab)?.[1]}`);
      it.name = norm(it.label);
    }
    ensureEmpty(panels);
    wire(shell);
    applySearch({ keepTab: true });
    showTab(TABS.some(([id]) => id === state.tab) ? state.tab : 'general', { focus: false });
    scroller.scrollTop = scrollTop;
  }

  // Each tab with no card says so truthfully and offers a next step.
  function ensureEmpty(panels) {
    const hosted = !!document.documentElement.dataset.hosted;
    const fill = (tab, title, body, buttons) => {
      const p = panels[tab];
      if (p.querySelector(':scope > .card')) return;
      const d = document.createElement('div');
      d.className = 'empty'; d.dataset.emptyTab = tab;
      d.innerHTML = `<div><div class="art"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${INFO_PATH}"/></svg></div><h2>${esc(title)}</h2><p>${esc(body)}</p><div class="acts">${buttons}</div></div>`;
      p.appendChild(d);
    };
    fill('extras', 'No extensions add settings yet', 'Settings from extensions and optional tools appear here once they are installed and enabled.', '<button class="btn primary" type="button" data-go="tools">Open Tools</button>');
    fill('vpn', hosted ? 'NordVPN is not set up on this server' : 'The server VPN card is part of the hosted app', hosted ? 'Start the server with the VPN option to configure NordVPN here.' : 'This desktop app does not run a server VPN. NordVPN for torrents lives inside download machines instead.', '<button class="btn primary" type="button" data-stab-go="machines">Open download machine settings</button>');
    fill('machines', 'Download machines are part of the desktop app', 'There is nothing to configure here in the browser version.', '<button class="btn" type="button" data-stab-go="downloads">Go to Downloads</button>');
  }

  function showTab(id, { focus = true } = {}) {
    if (!root) return;
    state.tab = id;
    try { store.setItem(TAB_KEY, id); } catch { /* storage off */ }
    root.querySelectorAll('[data-stab]').forEach((b) => { const on = b.dataset.stab === id; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    root.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== id; });
    if (focus) root.querySelector(`[data-stab="${id}"]`)?.focus();
    paintSearchEmpty();
  }

  function matcher() {
    const q = state.q.trim();
    if (!q) return { on: false, test: () => true };
    const asRegex = state.regex || (q.startsWith('/') && q.length > 1);
    if (asRegex) {
      const src = state.regex || !q.startsWith('/') ? q : q.replace(/^\/(.*?)(\/[a-z]*)?$/s, '$1');
      try { const re = new RegExp(src, 'i'); return { on: true, test: (it) => re.test(it.name) || re.test(it.hay) }; } catch (e) { return { on: true, error: e.message, test: () => false }; }
    }
    const tokens = norm(q).split(' ').filter(Boolean);
    return { on: true, test: (it) => tokens.every((t) => it.hay.includes(t)) };
  }

  const counts = {};
  function applySearch({ keepTab = false } = {}) {
    if (!root) return;
    const m = matcher();
    const per = Object.fromEntries(TABS.map(([id]) => [id, 0]));
    const totals = Object.fromEntries(TABS.map(([id]) => [id, 0]));
    for (const it of items) {
      const hit = m.test(it);
      it.hit = hit;
      totals[it.tab]++;
      if (hit) per[it.tab]++;
      if (it.kind === 'row') it.el.classList.toggle('set-hidden', !hit);
    }
    for (const card of root.querySelectorAll('.set-main .card')) {
      const mine = items.filter((it) => it.card === card);
      const any = mine.some((it) => it.hit);
      card.classList.toggle('set-hidden', m.on && !any);
      // A card whose title matches but whose rows do not still shows its rows when it has none matching.
    }
    for (const [id] of TABS) {
      const b = root.querySelector(`[data-stab="${id}"]`);
      const n = m.on ? per[id] : totals[id];
      b.querySelector('.cnt').textContent = n;
      b.querySelector('.cnt-sr').textContent = m.on ? `, ${n} ${n === 1 ? 'match' : 'matches'}` : `, ${n} ${n === 1 ? 'setting' : 'settings'}`;
      b.classList.toggle('dim', m.on && !per[id]);
      counts[id] = per[id];
    }
    const total = Object.values(per).reduce((a, b) => a + b, 0);
    const msg = root.querySelector('#set-msg');
    msg.classList.toggle('bad', !!m.error);
    msg.textContent = m.error ? `Not a valid regular expression: ${m.error}` : m.on ? `${total} ${total === 1 ? 'setting matches' : 'settings match'}.` : '';
    if (m.on && !keepTab && !per[state.tab] && total) { const first = TABS.find(([id]) => per[id]); if (first) showTab(first[0], { focus: false }); }
    paintSearchEmpty();
  }

  function paintSearchEmpty() {
    if (!root) return;
    root.querySelectorAll('#set-empty').forEach((n) => n.remove());
    const m = state.q.trim();
    if (!m) return;
    const panel = root.querySelector(`[data-panel="${state.tab}"]`);
    if (!panel || counts[state.tab]) return;
    const others = TABS.filter(([id]) => counts[id] && id !== state.tab);
    const d = document.createElement('div');
    d.className = 'empty'; d.id = 'set-empty';
    d.innerHTML = `<div><div class="art"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></div><h2>${others.length ? 'Nothing here matches' : 'No setting matches'}</h2><p>${others.length ? `Nothing in ${esc(TABS.find(([i]) => i === state.tab)[1])} matches "${esc(m)}", but ${others.map(([id, l]) => `${counts[id]} in ${esc(l)}`).join(', ')} do.` : `No setting matches "${esc(m)}". Try fewer words, or search the command palette, which also covers tools and tabs.`}</p>
      <div class="acts">${others.slice(0, 2).map(([id, l]) => `<button class="btn primary" type="button" data-stab-go="${id}">Show ${esc(l)}</button>`).join('')}<button class="btn" type="button" id="set-clear">Clear search</button><button class="btn" type="button" data-go="palette">Open the command palette</button></div></div>`;
    panel.appendChild(d);
  }

  function wire(shell) {
    const q = shell.querySelector('#set-q'); const rx = shell.querySelector('#set-rx');
    q.addEventListener('input', () => { state.q = q.value; applySearch(); });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const first = items.find((it) => it.hit && it.kind === 'row') || items.find((it) => it.hit); if (first) reveal(first.el); }
      if (e.key === 'Escape' && q.value) { e.preventDefault(); e.stopPropagation(); q.value = ''; state.q = ''; applySearch({ keepTab: true }); }
    });
    rx.onclick = () => { state.regex = !state.regex; rx.setAttribute('aria-pressed', state.regex); applySearch(); };
    attachRegexBuilder?.(q, { sample: () => items.map((it) => it.label), onApply: () => { state.regex = true; rx.setAttribute('aria-pressed', 'true'); state.q = q.value; applySearch(); } });
    const tabs = shell.querySelector('.set-tabs');
    tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-stab]'); if (b) showTab(b.dataset.stab); });
    tabs.addEventListener('keydown', (e) => {
      const list = [...tabs.querySelectorAll('[data-stab]')]; const i = list.indexOf(document.activeElement);
      if (i < 0) return;
      let n = null;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') n = (i + 1) % list.length;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') n = (i - 1 + list.length) % list.length;
      else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = list.length - 1;
      if (n == null) return;
      e.preventDefault(); showTab(list[n].dataset.stab);
    });
    shell.addEventListener('click', (e) => {
      const info = e.target.closest('.info[data-explain]');
      if (info) { e.preventDefault(); explainButton(info); return; }
      if (e.target.closest('#set-clear')) { q.value = ''; state.q = ''; applySearch({ keepTab: true }); q.focus(); return; }
      const go = e.target.closest('[data-stab-go]'); if (go) { showTab(go.dataset.stabGo); return; }
      const g = e.target.closest('[data-go]'); if (g) goto?.(g.dataset.go);
    });
  }

  function explainButton(btn) {
    const row = btn.closest('[data-sid]');
    const entry = explanationById(btn.dataset.explain) || fallbackExplanation({ card: row?.dataset.card, label: row?.dataset.label, help: textOf(row?.querySelector('.help')) });
    openPopover(btn, { title: row?.dataset.label || entry.label, sections: explanationSections(entry), foot: provenance(entry, getSettings?.()), generic: !!entry.generic, id: entry.id });
  }
  // Used by the context menu: the explanation for the row around any element.
  function explainFor(el) {
    const row = el?.closest?.('[data-sid]');
    if (!row) return null;
    return () => explainButton(row.querySelector('.info[data-explain]') || row);
  }

  // Teleport: switch to the right tab, clear a search that hides the row, scroll and pulse it.
  function reveal(el) {
    if (!el || !root) return false;
    const panel = el.closest('[data-panel]');
    if (panel) showTab(panel.dataset.panel, { focus: false });
    if (el.classList.contains('set-hidden') || el.closest('.set-hidden')) { const q = root.querySelector('#set-q'); q.value = ''; state.q = ''; applySearch({ keepTab: true }); }
    el.scrollIntoView({ block: 'center', behavior: motion() ? 'smooth' : 'auto' });
    el.classList.remove('pulse-hit'); void el.offsetWidth; el.classList.add('pulse-hit');
    setTimeout(() => el.classList.remove('pulse-hit'), 3600);
    const f = el.querySelector('input:not([type=hidden]):not([type=range]), button:not(.info), select, textarea');
    if (f) f.focus({ preventScroll: true }); else { el.tabIndex = -1; el.focus({ preventScroll: true }); }
    return true;
  }
  function findRow(cardTitle2, rowLabel) {
    if (!root) return null;
    const card = [...root.querySelectorAll('.set-main .card')].find((c) => norm(c.dataset.card || cardTitle(c)) === norm(cardTitle2));
    if (!card) return null;
    if (!rowLabel) return card;
    return [...card.querySelectorAll('[data-sid]')].find((r) => norm(r.dataset.label) === norm(rowLabel)) || card;
  }
  const findSid = (sid) => root?.querySelector(`[data-sid="${CSS.escape(sid)}"]`) || null;

  // Rows the table does not know, for the audit in the app check.
  const unexplained = () => [...(root?.querySelectorAll('[data-unexplained="1"]') || [])].map((r) => `${r.dataset.card} > ${r.dataset.label}`);
  const rowCount = () => items.length;

  return { organize, showTab, reveal, findRow, findSid, explainFor, applySearch, unexplained, rowCount, state, get root() { return root; }, closePopover };
}

// Any number box in Settings gets its range checked inline, whether or not the page validates it in a form.
export function guardNumbers(host) {
  host.addEventListener('input', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.type !== 'number' || el.dataset.guarded) return;
    const r = checkNumber(el.value, { min: el.min !== '' ? +el.min : -Infinity, max: el.max !== '' ? +el.max : Infinity, label: 'This value' });
    let msg = el.closest('.ctl, .rc')?.nextElementSibling;
    if (!msg?.classList?.contains('field-msg')) { msg = document.createElement('p'); msg.className = 'field-msg'; msg.setAttribute('role', 'alert'); (el.closest('.ctl') || el.parentElement).insertAdjacentElement('afterend', msg); }
    el.setAttribute('aria-invalid', String(!r.ok)); el.classList.toggle('invalid', !r.ok);
    msg.hidden = r.ok; msg.textContent = r.ok ? '' : r.message;
  });
}
