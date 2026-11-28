// The tab strip: roving tabindex, reorder, pin, overflow, the New tab catalogue and
// the offered/closed bookkeeping (pure logic lives in tabstate.js).
import * as TS from './tabstate.js';
import { TAB_ORDER, TAB_LABEL } from './shortcuts.js';
import { DESTINATIONS } from './destinations.js';
import { esc, svg, trapFocus } from './dom.js';
import { fuzzyScore } from './fuzzy.js';

const PIN = 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7';

export function createTabs({ $, switchView, notify, menu, attachRegexBuilder, storage = globalThis.localStorage }) {
  let state = TS.emptyState();
  let ready = false;
  const nav = () => $('.tabs');
  const tabEl = (id) => document.getElementById(`tab-${id}`);
  const available = () => TAB_ORDER.filter((id) => tabEl(id));
  const label = (id) => TAB_LABEL[id] || id;
  const currentId = () => document.querySelector('.tab[aria-selected="true"]')?.dataset.view || null;
  const save = () => { try { storage.setItem(TS.TABS_KEY, TS.serialize(state)); storage.setItem(TS.LEGACY_CLOSED_KEY, JSON.stringify(state.closed)); } catch { /* storage off */ } };
  const set = (next) => { if (next === state) return; state = next; save(); render(); };

  function render() {
    if (!ready) return;
    const n = nav();
    for (const id of state.order) {
      const t = tabEl(id);
      if (!t) continue;
      n.appendChild(t);
      const open = TS.isOpen(state, id);
      t.hidden = !open;
      const pinned = TS.isPinned(state, id);
      t.classList.toggle('pinned', pinned);
      t.draggable = true;
      t.setAttribute('aria-keyshortcuts', `Control+${TAB_ORDER.indexOf(id) + 1}`);
      let pin = t.querySelector('.tpin');
      if (pinned && !pin) { pin = document.createElement('span'); pin.className = 'tpin'; pin.setAttribute('aria-hidden', 'true'); pin.innerHTML = svg(PIN); t.insertBefore(pin, t.firstChild.nextSibling || null); }
      if (!pinned && pin) pin.remove();
      let x = t.querySelector('.tclose');
      if (TS.canClose(state, id) || (!pinned && id !== TS.HOME_TAB)) {
        if (!x) {
          x = document.createElement('span');
          x.className = 'tclose'; x.setAttribute('role', 'button'); x.tabIndex = -1; x.textContent = '×';
          t.appendChild(x);
        }
        x.setAttribute('aria-label', `Close ${label(id)} tab`);
      } else if (x) x.remove();
    }
    sync();
  }

  // Roving tabindex follows the selected tab.
  function sync() {
    const cur = currentId();
    nav().querySelectorAll('.tab').forEach((t) => {
      t.tabIndex = t.dataset.view === cur || (!cur && t === nav().querySelector('.tab:not([hidden])')) ? 0 : -1;
    });
    const el = cur && tabEl(cur);
    if (el && !el.hidden) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    updateOverflow();
  }

  function updateOverflow() {
    const b = $('#tab-overflow');
    if (!b) return;
    const n = nav();
    b.hidden = n.scrollWidth <= n.clientWidth + 1;
  }
  function hiddenTabs() {
    const r = nav().getBoundingClientRect();
    return state.order.filter((id) => {
      const t = tabEl(id);
      if (!t || t.hidden) return false;
      const tr = t.getBoundingClientRect();
      return tr.left < r.left - 1 || tr.right > r.right + 1;
    });
  }
  function openOverflow() {
    const b = $('#tab-overflow');
    const r = b.getBoundingClientRect();
    const list = hiddenTabs();
    menu.open(r.left, r.bottom + 4, list.length
      ? list.map((id) => ({ label: label(id), icon: tabIcon(id), run: () => switchView(id) }))
      : [{ label: 'No hidden tabs', disabled: true }], { label: 'Hidden tabs', returnTo: b });
  }
  const tabIcon = () => '';

  // ---- public operations ----
  const labels = () => Object.fromEntries(available().map((id) => [id, label(id)]));
  function close(id) {
    if (!TS.canClose(state, id)) {
      if (TS.isPinned(state, id)) notify('info', 'This tab is pinned', 'Unpin it first to close it.');
      return false;
    }
    const wasCurrent = currentId() === id;
    set(TS.closeTab(state, id));
    if (wasCurrent) switchView('transfers');
    return true;
  }
  const ensureOpen = (id) => { if (ready && !TS.isOpen(state, id)) set(TS.openTab(state, id)); };
  const openEvery = () => { set(TS.openEvery(state)); notify('ok', 'Every tab is open', ''); };
  const togglePin = (id = currentId()) => { if (id) set(TS.togglePin(state, id)); };
  function move(delta, id = currentId()) {
    if (!id) return;
    const next = TS.moveTab(state, id, delta);
    if (next === state) return;
    set(next);
    tabEl(id)?.focus({ preventScroll: false });
  }
  const closeCurrent = () => { const id = currentId(); if (id) close(id); };

  function tabMenu(id) {
    const pinned = TS.isPinned(state, id);
    return [
      { label: pinned ? 'Unpin tab' : 'Pin tab', icon: PIN, run: () => togglePin(id) },
      { label: 'Close tab', icon: 'M6 6l12 12M18 6 6 18', disabled: !TS.canClose(state, id), run: () => close(id) },
      null,
      { label: 'Move left', icon: 'M15 18l-6-6 6-6', run: () => move(-1, id) },
      { label: 'Move right', icon: 'M9 6l6 6-6 6', run: () => move(1, id) },
      null,
      { label: 'Open every tab', icon: 'M12 5v14M5 12h14', run: openEvery },
      { label: 'New tab catalogue', icon: 'M12 5v14M5 12h14', run: () => openCatalogue() },
    ];
  }

  // ---- events ----
  function wire() {
    const n = nav();
    n.addEventListener('click', (e) => {
      const t = e.target.closest('.tab');
      if (!t) return;
      if (e.target.closest('.tclose')) { e.stopPropagation(); close(t.dataset.view); return; }
      switchView(t.dataset.view);
    });
    n.addEventListener('auxclick', (e) => { const t = e.target.closest('.tab'); if (t && e.button === 1) close(t.dataset.view); });
    n.addEventListener('keydown', (e) => {
      const t = e.target.closest('.tab');
      if (!t || e.ctrlKey || e.metaKey || e.altKey) return;
      const vis = [...n.querySelectorAll('.tab:not([hidden])')];
      const i = vis.indexOf(t);
      let to = null;
      if (e.key === 'ArrowRight') to = vis[(i + 1) % vis.length];
      else if (e.key === 'ArrowLeft') to = vis[(i - 1 + vis.length) % vis.length];
      else if (e.key === 'Home') to = vis[0];
      else if (e.key === 'End') to = vis[vis.length - 1];
      else if (e.key === 'Delete') { e.preventDefault(); const nxt = vis[i + 1] || vis[i - 1]; if (close(t.dataset.view)) nxt?.focus(); return; }
      if (to) { e.preventDefault(); vis.forEach((x) => { x.tabIndex = -1; }); to.tabIndex = 0; to.focus(); }
    });
    // Drag to reorder.
    let dragId = null;
    const clearMarks = () => n.querySelectorAll('.drop-before, .drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
    n.addEventListener('dragstart', (e) => {
      const t = e.target.closest?.('.tab');
      if (!t) return;
      dragId = t.dataset.view;
      e.dataTransfer.setData('application/x-mqb-tab', dragId);
      e.dataTransfer.effectAllowed = 'move';
    });
    n.addEventListener('dragover', (e) => {
      if (!dragId) return;
      const t = e.target.closest('.tab');
      if (!t || t.dataset.view === dragId) return;
      if (TS.isPinned(state, t.dataset.view) !== TS.isPinned(state, dragId)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      clearMarks();
      const r = t.getBoundingClientRect();
      t.classList.add(e.clientX > r.left + r.width / 2 ? 'drop-after' : 'drop-before');
    });
    n.addEventListener('drop', (e) => {
      if (!dragId) return;
      const t = e.target.closest('.tab');
      if (!t) return;
      e.preventDefault();
      const r = t.getBoundingClientRect();
      set(TS.placeBefore(state, dragId, t.dataset.view, e.clientX > r.left + r.width / 2));
      clearMarks(); dragId = null;
    });
    n.addEventListener('dragend', () => { clearMarks(); dragId = null; });
    $('#tab-new').onclick = () => openCatalogue();
    $('#tab-overflow').onclick = openOverflow;
    n.addEventListener('scroll', updateOverflow, { passive: true });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(updateOverflow).observe(n);
  }

  function init() {
    state = TS.loadState(storage, available());
    ready = true;
    if (!init.wired) { wire(); init.wired = true; }
    save();
    render();
  }

  // ---- New tab catalogue ----
  let cat = null;
  function openCatalogue(opener = document.activeElement) {
    if (cat) return;
    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    scrim.id = 'tabcat-scrim';
    scrim.innerHTML = `<div class="dialog tabcat" role="dialog" aria-modal="true" aria-labelledby="tabcat-title">
      <h2 id="tabcat-title">New tab</h2><p class="lead" id="tabcat-lead">Every destination in the app. Pick one to open it.</p>
      <div class="tabcat-tools"><label class="search"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span class="sr-only">Search destinations</span><input id="tabcat-q" placeholder="Search destinations" autocomplete="off"><span class="bad" id="tabcat-bad" hidden>Invalid regex</span><button type="button" class="iconbtn" id="tabcat-rx" aria-pressed="false" aria-label="Use regular expression" title="Regex"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3v10M12.7 5.5l8.6 5M12.7 10.5l8.6-5M4 21a2 2 0 1 0 4 0 2 2 0 0 0-4 0"/></svg></button></label></div>
      <div class="sr-only" id="tabcat-live" aria-live="polite"></div>
      <ul class="tabcat-list" id="tabcat-list"></ul>
      <footer><button type="button" class="btn" id="tabcat-every">Open every tab</button><button type="button" class="btn" id="tabcat-cont">Close tabs containing…</button><button type="button" class="btn" id="tabcat-notc">Close tabs not containing…</button><button type="button" class="btn ghost" id="tabcat-close">Close</button></footer></div>`;
    document.body.appendChild(scrim);
    cat = { scrim, opener, mode: 'open', regex: false };
    const q = scrim.querySelector('#tabcat-q');
    const list = scrim.querySelector('#tabcat-list');
    const foot = scrim.querySelector('footer');
    trapFocus(scrim);
    const shut = () => { scrim.remove(); const o = cat?.opener; cat = null; if (o && document.contains(o)) o.focus(); };
    const draw = () => {
      const closing = cat.mode !== 'open';
      const labs = labels();
      const text = q.value;
      let rows; let error = null;
      if (closing) {
        const r = TS.matchingTabs(state, labs, text, { regex: cat.regex, mode: cat.mode });
        error = r.error;
        rows = r.ids.map((id) => ({ id }));
        scrim.querySelector('#tabcat-lead').textContent = error === 'empty' ? 'Type some text first. Nothing closes while the field is empty.' : error === 'invalid' ? 'That regular expression is not valid.' : `${rows.length} ${rows.length === 1 ? 'tab' : 'tabs'} would close. Pinned tabs and Transfers are never closed this way.`;
      } else {
        scrim.querySelector('#tabcat-lead').textContent = 'Every destination in the app. Pick one to open it.';
        let re = null;
        if (cat.regex && text) { try { re = new RegExp(text, 'i'); } catch { error = 'invalid'; } }
        rows = available().filter((id) => {
          if (!text || error) return true;
          const hay = `${label(id)} ${DESTINATIONS[id]?.[1] || ''}`;
          return re ? re.test(hay) : !!fuzzyScore(text, hay);
        }).map((id) => ({ id }));
      }
      scrim.querySelector('#tabcat-bad').hidden = error !== 'invalid';
      list.innerHTML = rows.map(({ id }) => `<li><button type="button" class="tabcat-item" data-id="${id}" ${closing ? 'disabled' : ''}><span class="tile" aria-hidden="true">${tabEl(id)?.querySelector('svg')?.outerHTML || ''}</span><span class="tcol"><b>${esc(label(id))}</b><span>${esc(DESTINATIONS[id]?.[1] || '')}</span></span><span class="tstate">${TS.isPinned(state, id) ? 'Pinned' : TS.isOpen(state, id) ? 'Open' : 'Closed'}</span></button></li>`).join('') || '<li class="tabcat-empty">Nothing matches.</li>';
      scrim.querySelector('#tabcat-live').textContent = `${rows.length} ${rows.length === 1 ? 'result' : 'results'}`;
      foot.innerHTML = closing
        ? `<button type="button" class="btn danger" id="tabcat-do" ${rows.length && !error ? '' : 'disabled'}>Close ${rows.length} ${rows.length === 1 ? 'tab' : 'tabs'}</button><button type="button" class="btn ghost" id="tabcat-back">Back</button>`
        : '<button type="button" class="btn" id="tabcat-every">Open every tab</button><button type="button" class="btn" id="tabcat-cont">Close tabs containing…</button><button type="button" class="btn" id="tabcat-notc">Close tabs not containing…</button><button type="button" class="btn ghost" id="tabcat-close">Close</button>';
      foot.querySelector('#tabcat-do')?.addEventListener('click', () => {
        const ids = TS.matchingTabs(state, labs, q.value, { regex: cat.regex, mode: cat.mode }).ids;
        if (!ids.length) return;
        const wasCurrent = ids.includes(currentId());
        set(TS.closeMany(state, ids));
        if (wasCurrent) switchView('transfers');
        notify('ok', `Closed ${ids.length} ${ids.length === 1 ? 'tab' : 'tabs'}`, '', { actions: [{ label: 'Undo', run: () => set(ids.reduce((s, id) => TS.openTab(s, id), state)) }] });
        shut();
      });
      foot.querySelector('#tabcat-back')?.addEventListener('click', () => { cat.mode = 'open'; draw(); q.focus(); });
      foot.querySelector('#tabcat-every')?.addEventListener('click', () => { openEvery(); draw(); });
      foot.querySelector('#tabcat-cont')?.addEventListener('click', () => { cat.mode = 'contains'; draw(); q.focus(); });
      foot.querySelector('#tabcat-notc')?.addEventListener('click', () => { cat.mode = 'not-contains'; draw(); q.focus(); });
      foot.querySelector('#tabcat-close')?.addEventListener('click', shut);
    };
    q.addEventListener('input', draw);
    scrim.querySelector('#tabcat-rx').onclick = (e) => { cat.regex = !cat.regex; e.currentTarget.setAttribute('aria-pressed', cat.regex); draw(); };
    attachRegexBuilder?.(q, { sample: () => Object.values(labels()), onApply: () => { cat.regex = true; scrim.querySelector('#tabcat-rx').setAttribute('aria-pressed', 'true'); draw(); } });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('.tabcat-item');
      if (!b || b.disabled) return;
      ensureOpen(b.dataset.id);
      shut();
      switchView(b.dataset.id);
    });
    scrim.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !document.querySelector('.rx-pop')) { e.stopPropagation(); if (cat.mode !== 'open') { cat.mode = 'open'; draw(); } else shut(); }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.closest('#tabcat-list, #tabcat-q')) {
        const items = [...list.querySelectorAll('.tabcat-item:not(:disabled)')];
        if (!items.length) return;
        e.preventDefault();
        const i = items.indexOf(document.activeElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      }
    });
    scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) shut(); });
    draw();
    q.focus();
  }
  const catalogueOpen = () => !!cat;

  return { init, sync, ensureOpen, close, closeCurrent, openEvery, togglePin, move, tabMenu, openCatalogue, catalogueOpen, available, labels, currentId, isPinned: (id) => TS.isPinned(state, id), getState: () => state, updateOverflow };
}
