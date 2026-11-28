// Lock mode: a small lock toggle beside every button and switch that has an id.
import { injectStyles, LOCK_ICON } from './ui.js';
import { climbLadder } from './ladder.js';
import { superConfirm } from './confirm.js';

const SEL = 'button[id], [role=switch][id], input[type=checkbox][id]';
const exempt = (el) => el.closest('.mqb-safety, [data-mqb-nolock]') || el.classList.contains('mqb-lockbtn');

export function createLocks(ctx, { doc = document } = {}) {
  let mode = !!ctx.store.get('mode', false);
  let locks = new Set(ctx.store.get('locks', []));
  let observer = null; let busy = false;
  const save = () => ctx.store.set('locks', [...locks]);

  function apply(el) {
    if (exempt(el)) return;
    const locked = locks.has(el.id);
    if (locked) {
      if (!el.disabled) el.disabled = true;
      if (el.getAttribute('aria-disabled') !== 'true') el.setAttribute('aria-disabled', 'true');
      el.classList.add('mqb-locked'); el.dataset.mqbLocked = '1';
    } else if (el.dataset.mqbLocked) {
      el.disabled = false; el.removeAttribute('aria-disabled'); el.classList.remove('mqb-locked'); delete el.dataset.mqbLocked;
    }
    let btn = el.nextElementSibling;
    if (!btn || !btn.classList || !btn.classList.contains('mqb-lockbtn') || btn.dataset.for !== el.id) {
      btn = doc.createElement('button');
      btn.type = 'button'; btn.className = 'mqb-lockbtn'; btn.dataset.for = el.id; btn.innerHTML = LOCK_ICON;
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggle(el.id); });
      el.insertAdjacentElement('afterend', btn);
    }
    const label = locked ? `Unlock ${el.id}` : `Lock ${el.id}`;
    if (btn.getAttribute('aria-pressed') !== String(locked)) btn.setAttribute('aria-pressed', String(locked));
    if (btn.title !== label) { btn.title = label; btn.setAttribute('aria-label', label); }
  }

  function sweep() {
    if (busy) return; busy = true;
    try { doc.querySelectorAll(SEL).forEach(apply); } finally { busy = false; }
  }
  function clearDecor() {
    doc.querySelectorAll('.mqb-lockbtn').forEach((b) => b.remove());
    doc.querySelectorAll('[data-mqb-locked]').forEach((el) => { el.disabled = false; el.removeAttribute('aria-disabled'); el.classList.remove('mqb-locked'); delete el.dataset.mqbLocked; });
  }
  // Block anything that reaches a locked control some other way than a native click on a disabled button.
  const guard = (e) => {
    const t = e.target && e.target.closest ? e.target.closest('[data-mqb-locked]') : null;
    if (t) { e.preventDefault(); e.stopImmediatePropagation(); }
  };

  async function toggle(id) {
    if (!locks.has(id)) { locks.add(id); save(); sweep(); ctx.notify('ok', 'Locked', id); return; }
    const ok = await climbLadder(ctx, { what: id });
    if (!ok) return;
    locks.delete(id); save(); sweep(); ctx.notify('ok', 'Unlocked', id);
  }

  function setMode(on) {
    mode = !!on; ctx.store.set('mode', mode);
    if (mode) { injectStyles(); sweep(); start(); } else { stop(); clearDecor(); locks.size && sweep(); }
  }
  function start() {
    if (observer || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver(() => { if (!busy) sweep(); });
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'class', 'id'] });
  }
  function stop() { observer?.disconnect(); observer = null; }

  async function clearAll() {
    const ok = await superConfirm({ title: 'Clear all locks?', detail: `This removes all ${locks.size} lock(s) without the unlock steps. Use it only if you are locked out.`, phrase: 'clear locks' });
    if (!ok) return false;
    locks = new Set(); save(); sweep(); if (!mode) clearDecor();
    ctx.notify('ok', 'All locks cleared', ''); return true;
  }

  return {
    get mode() { return mode; }, get locks() { return [...locks]; },
    init() {
      injectStyles();
      doc.addEventListener('click', guard, true); doc.addEventListener('keydown', guard, true); doc.addEventListener('pointerdown', guard, true);
      if (mode || locks.size) { sweep(); start(); }
    },
    setMode, toggle, clearAll, sweep,
  };
}

let instance = null;
export const getLocks = (ctx) => (instance ||= createLocks(ctx));

export default {
  id: 'element-locks',
  title: 'Locks',
  icon: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  category: 'safety',
  description: 'Lock buttons and switches so they cannot be changed by accident. Just for fun, not security.',
  async init(ctx) {
    const L = getLocks(ctx);
    L.init();
    // Hook for the shell's "Lock this element" menu item: accepts an element id or the element itself.
    window.__mqbLocks = { toggle: (x) => { const id = typeof x === 'string' ? x : x?.id; return id ? L.toggle(id) : undefined; }, get mode() { return L.mode; } };
  },
  async settings(host, ctx) {
    const L = getLocks(ctx);
    host.innerHTML = `<div class="mqb-pane" data-mqb-nolock>
      <p class="mqb-note">Locks are just for fun and are not security. If you lock yourself out, use Clear all locks below, or delete the app's local data folder.</p>
      <label class="check"><input type="checkbox" data-mqb-nolock data-m> Lock mode (show a lock button beside every button and switch)</label>
      <div class="mqb-row"><span data-n></span><button class="btn danger" data-mqb-nolock data-c>Clear all locks</button></div></div>`;
    const m = host.querySelector('[data-m]'); const n = host.querySelector('[data-n]');
    const show = () => { n.textContent = `${L.locks.length} locked element(s)`; m.checked = L.mode; };
    show();
    m.onchange = () => { L.setMode(m.checked); show(); };
    host.querySelector('[data-c]').onclick = async () => { await L.clearAll(); show(); };
  },
  commands(ctx) {
    const L = getLocks(ctx);
    return [
      [ctx.t('Toggle lock mode'), '', () => L.setMode(!L.mode)],
      [ctx.t('Clear all locks'), '', () => L.clearAll()],
    ];
  },
};
