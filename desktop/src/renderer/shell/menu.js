// Context menu with a filter field, arrow-key navigation and focus return.
import { fuzzyScore } from './fuzzy.js';
import { ariaKeys } from './shortcuts.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const svg = (d) => (d ? `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>` : '<span class="i" aria-hidden="true"></span>');

// item: { label, icon, keys (display text), keyspec (for aria-keyshortcuts), run, disabled } or null for a separator.
export function createMenu({ $ }) {
  let opener = null;
  let current = [];
  let justOpened = false;
  const menu = () => $('#menu');
  const isOpen = () => !menu().hidden;
  const items = () => [...menu().querySelectorAll('[role="menuitem"]:not([hidden])')];

  function close({ restore = false } = {}) {
    const m = menu();
    if (m.hidden) return;
    m.hidden = true;
    m.innerHTML = '';
    current = [];
    if (restore && opener && document.contains(opener)) opener.focus();
    if (restore) opener = null;
  }

  function open(x, y, list, { filter = true, label = 'Context menu', returnTo } = {}) {
    const m = menu();
    opener = returnTo || document.activeElement;
    current = list.filter((it) => it !== undefined);
    m.setAttribute('aria-label', label);
    m.innerHTML = `${filter ? `<div class="menu-filter"><input type="search" id="menu-q" aria-label="Filter menu items" placeholder="Filter" autocomplete="off" spellcheck="false"></div>` : ''}<div class="menu-items" role="none">${current.map((it, i) => (it
      ? `<button type="button" role="menuitem" tabindex="-1" data-i="${i}" ${it.disabled ? 'aria-disabled="true"' : ''} ${it.keyspec ? `aria-keyshortcuts="${esc(ariaKeys(it.keyspec))}"` : ''}>${svg(it.icon)}<span class="ml">${esc(it.label)}</span>${it.keys ? `<kbd>${esc(it.keys)}</kbd>` : ''}</button>`
      : '<hr role="separator">')).join('')}</div><div class="sr-only" id="menu-live" aria-live="polite"></div><p class="menu-none" id="menu-none" hidden>No matching items.</p>`;
    m.hidden = false;
    justOpened = true; setTimeout(() => { justOpened = false; }, 0);
    const r = m.getBoundingClientRect();
    m.style.left = `${Math.max(4, Math.min(x, innerWidth - r.width - 8))}px`;
    m.style.top = `${Math.max(4, Math.min(y, innerHeight - r.height - 8))}px`;
    const q = m.querySelector('#menu-q');
    (q || items()[0])?.focus();
  }

  function applyFilter() {
    const m = menu();
    const q = m.querySelector('#menu-q')?.value.trim() || '';
    let shown = 0;
    m.querySelectorAll('.menu-items > *').forEach((el, i) => {
      if (el.tagName === 'HR') { el.hidden = !!q; return; }
      const it = current[+el.dataset.i];
      const hit = !q || !!fuzzyScore(q, it.label);
      el.hidden = !hit;
      if (hit) shown++;
    });
    m.querySelector('#menu-none').hidden = shown > 0;
    m.querySelector('#menu-live').textContent = shown ? `${shown} ${shown === 1 ? 'item' : 'items'}` : 'No matching items';
  }

  function activate(btn) {
    if (!btn) return;
    const it = current[+btn.dataset.i];
    if (!it || it.disabled) return;
    close({ restore: true }); // restore first so a dialog opened by the action can take focus
    it.run?.();
  }

  function focusMove(delta, from) {
    const list = items();
    if (!list.length) return;
    const i = list.indexOf(from);
    const next = i < 0 ? (delta > 0 ? 0 : list.length - 1) : (i + delta + list.length) % list.length;
    list[next].focus();
  }

  document.addEventListener('keydown', (e) => {
    if (!isOpen() || !menu().contains(document.activeElement)) return;
    const el = document.activeElement;
    const inFilter = el.id === 'menu-q';
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (inFilter && el.value) { el.value = ''; applyFilter(); } else close({ restore: true });
    } else if (e.key === 'ArrowDown') { e.preventDefault(); focusMove(1, inFilter ? null : el); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusMove(-1, inFilter ? null : el); }
    else if (e.key === 'Home' && !inFilter) { e.preventDefault(); items()[0]?.focus(); }
    else if (e.key === 'End' && !inFilter) { e.preventDefault(); const l = items(); l[l.length - 1]?.focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); activate(inFilter ? items()[0] : el); }
    else if (e.key === ' ' && !inFilter) { e.preventDefault(); activate(el); }
    else if (e.key === 'Tab') { e.preventDefault(); close({ restore: true }); }
    else if (!inFilter && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { const q = menu().querySelector('#menu-q'); if (q) q.focus(); }
  }, true);
  document.addEventListener('input', (e) => { if (e.target.id === 'menu-q') applyFilter(); });
  document.addEventListener('click', (e) => {
    if (!isOpen() || justOpened) return;
    const b = e.target.closest('#menu [role="menuitem"]');
    if (b) return activate(b);
    if (!e.target.closest('#menu')) close();
  });
  addEventListener('blur', () => close());
  addEventListener('resize', () => close());
  return { open, close, isOpen };
}
