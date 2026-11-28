// Command palette (Ctrl+Shift+F). Entries come from the app: commands, tabs, settings rows,
// tools pages and live controls. Fuzzy matching with highlights, /regex/ mode, listbox ARIA.
import { rank, highlight, parseRegexQuery } from './fuzzy.js';
import { esc } from './dom.js';

const KIND_LABEL = { command: 'Command', tab: 'Tab', setting: 'Setting', tool: 'Tool', live: 'Live' };
const MAX_SHOWN = 80;

// entry: { id, kind, label, hay?, keys?, run(), live?: { text(), change(), on?() }, boost? }
export function createPalette({ $, getEntries, attachRegexBuilder, onOpen }) {
  let entries = [];
  let shown = [];
  let sel = 0;
  let opener = null;
  let built = false;
  const scrim = () => $('#pal-scrim');
  const input = () => $('#pal-input');
  const list = () => $('#pal-list');
  const isOpen = () => !scrim().hidden;

  function build() {
    if (built) return;
    built = true;
    const inp = input();
    attachRegexBuilder?.(inp, {
      sample: () => entries.map((e) => e.label),
      onApply: (p) => { inp.value = `/${p}/`; render(); },
    });
    inp.addEventListener('input', () => { sel = 0; render(); });
    inp.addEventListener('keydown', onKey);
    list().addEventListener('click', (e) => {
      const li = e.target.closest('[data-i]');
      if (!li) return;
      sel = +li.dataset.i;
      const en = shown[sel]?.item;
      if (!en) return;
      if (en.live && e.target.closest('.pal-ctl')) return changeLive(en);
      activate(en, e.shiftKey);
    });
    $('#pal-scrim').addEventListener('mousedown', (e) => { if (e.target === $('#pal-scrim')) close(); });
  }

  function open() {
    build();
    opener = document.activeElement;
    entries = getEntries();
    onOpen?.();
    scrim().hidden = false;
    input().value = '';
    sel = 0;
    render();
    input().focus();
  }
  function close({ restore = true } = {}) {
    if (!isOpen()) return;
    document.querySelector('.rx-pop')?.remove();
    scrim().hidden = true;
    if (restore && opener && document.contains(opener) && opener !== document.body) opener.focus();
    opener = null;
  }
  // Called when the app finishes indexing something new (for example the Settings page).
  function refresh() { if (!isOpen()) return; entries = getEntries(); render(); }

  function render() {
    const q = input().value;
    const rx = parseRegexQuery(q);
    const msg = $('#pal-msg');
    msg.textContent = '';
    let ranked;
    if (rx) {
      if (rx.error) { msg.textContent = `Not a valid regular expression: ${rx.error}`; ranked = []; }
      else if (rx.empty) { ranked = []; msg.textContent = 'Type a pattern after the slash.'; }
      else ranked = rank(entries, q, { regex: rx, limit: MAX_SHOWN });
    } else {
      const text = q.trim();
      ranked = text ? rank(entries, text, { limit: MAX_SHOWN }) : entries.slice().sort((a, b) => (b.boost || 0) - (a.boost || 0)).slice(0, MAX_SHOWN).map((item) => ({ item, indices: [] }));
    }
    shown = ranked;
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    list().innerHTML = shown.map(({ item, indices }, i) => rowHtml(item, indices, i)).join('');
    if (!shown.length && !msg.textContent) msg.textContent = 'No matches.';
    else if (shown.length) msg.textContent = `${shown.length} ${shown.length === 1 ? 'result' : 'results'}`;
    paintSelection();
  }

  function rowHtml(item, indices, i) {
    const live = item.live ? `<span class="pal-ctl" data-live="${esc(item.id)}" ${item.live.toggle ? `role="switch" aria-checked="${item.live.on()}"` : ''}>${esc(item.live.text())}</span>` : '';
    const name = `${item.label}${item.live ? `, ${item.live.text()}` : ''}`;
    return `<li role="option" id="pal-o${i}" data-i="${i}" aria-selected="false" aria-label="${esc(name)}${item.keys ? `, ${esc(item.keys)}` : ''}${item.path ? `, ${esc(item.path)}` : ''}">
      <span class="pal-kind">${KIND_LABEL[item.kind] || ''}</span><span class="pal-text"><span class="pal-label">${highlight(item.label, indices)}</span>${item.path ? `<span class="pal-path">${esc(item.path)}</span>` : ''}</span>${live}${item.keys ? `<kbd>${esc(item.keys)}</kbd>` : ''}</li>`;
  }

  function paintSelection() {
    const opts = list().querySelectorAll('[role="option"]');
    opts.forEach((o, i) => { o.setAttribute('aria-selected', i === sel); });
    const cur = opts[sel];
    if (cur) { input().setAttribute('aria-activedescendant', cur.id); cur.scrollIntoView({ block: 'nearest' }); }
    else input().removeAttribute('aria-activedescendant');
  }

  async function changeLive(en) {
    try { await en.live.change(); } catch (e) { console.error(e); }
    const el = list().querySelector(`[data-live="${CSS.escape(en.id)}"]`);
    if (el) {
      el.textContent = en.live.text();
      if (en.live.toggle) el.setAttribute('aria-checked', en.live.on());
      const li = el.closest('li');
      li.setAttribute('aria-label', `${en.label}, ${en.live.text()}`);
    }
    $('#pal-msg').textContent = `${en.label}: ${en.live.text()}`;
  }

  function activate(en, alt = false) {
    if (en.live && !alt) return changeLive(en);
    close({ restore: false });
    try { Promise.resolve(en.run?.()).catch((e) => console.error(e)); } catch (e) { console.error(e); }
  }

  function onKey(e) {
    const n = shown.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (n) { sel = (sel + 1) % n; paintSelection(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) { sel = (sel - 1 + n) % n; paintSelection(); } }
    else if (e.key === 'Home' && !input().value) { e.preventDefault(); sel = 0; paintSelection(); }
    else if (e.key === 'End' && !input().value) { e.preventDefault(); sel = Math.max(0, n - 1); paintSelection(); }
    else if (e.key === 'PageDown') { e.preventDefault(); sel = Math.min(n - 1, sel + 8); paintSelection(); }
    else if (e.key === 'PageUp') { e.preventDefault(); sel = Math.max(0, sel - 8); paintSelection(); }
    else if (e.key === 'Enter') { e.preventDefault(); const en = shown[sel]?.item; if (en) activate(en, e.shiftKey); }
    else if (e.key === ' ' && !input().value) { const en = shown[sel]?.item; if (en?.live) { e.preventDefault(); changeLive(en); } }
    else if (e.key === 'Escape') { if (document.querySelector('.rx-pop')) return; e.preventDefault(); e.stopPropagation(); close(); }
  }

  return { open, close, refresh, isOpen };
}
