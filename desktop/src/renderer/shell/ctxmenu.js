// The generic context menu: for any element that has no menu of its own.
import { buildWhere, pathBetween } from './where.js';

const SAFE_ID = /^[A-Za-z][A-Za-z0-9_.:-]*$/;
const DYNAMIC_ID = /^(n[0-9a-z]{8,}|f[0-9a-z]{5}|cb-)/;

export function textFor(el, sel = globalThis.getSelection?.()?.toString() || '') {
  if (sel && sel.trim()) return sel.trim().slice(0, 20000);
  if (!el) return '';
  if ('value' in el && typeof el.value === 'string' && el.type !== 'password') return el.value.slice(0, 20000);
  if (el.type === 'password') return '';
  return (el.innerText || el.textContent || '').replace(/\s+\n/g, '\n').trim().slice(0, 20000);
}

// Link to a place: a settings row by its id, otherwise the nearest element with a stable id plus a child path.
export function whereFor(el) {
  const view = el.closest('.view')?.id?.replace(/^view-/, '') || 'transfers';
  const row = el.closest('[data-sid]');
  if (row) return buildWhere({ view: 'settings', anchor: `sid:${row.dataset.sid}` });
  let a = el.closest('[id]');
  while (a && (!SAFE_ID.test(a.id) || DYNAMIC_ID.test(a.id) || a.id.startsWith('view-'))) a = a.parentElement?.closest('[id]') || null;
  if (!a) return buildWhere({ view });
  const path = pathBetween(a, el) || [];
  return buildWhere({ view, anchor: `id:${a.id}`, path });
}

// deps: { el, x, y, mi(id,label,icon) for command items, icons, copy(text), notify, explain, tell }
export function genericItems({ el, icons, copy, notify, explain, link, mi }) {
  const items = [];
  const text = textFor(el);
  items.push({ label: 'Copy text', icon: icons.copy, disabled: !text, run: async () => { await copy(textFor(el, '') || text); notify('ok', 'Text copied', text.length > 80 ? `${text.slice(0, 80)}…` : text); } });
  items.push({ label: 'Copy link to this place', icon: icons.link, run: async () => { const l = link(el); await copy(l); notify('ok', 'Link to this place copied', 'Paste it into the command palette, or open it in this app, to jump back here.'); } });
  items.push({ label: explain ? 'Explain this' : 'Explain this (nothing to explain here)', icon: icons.info, disabled: !explain, run: () => explain?.() });
  if (typeof window !== 'undefined' && window.__mqbAppearancePick) items.push({ label: 'Edit appearance of this element', icon: icons.edit, run: () => window.__mqbAppearancePick(el) });
  if (typeof window !== 'undefined' && window.__mqbLocks?.toggle) items.push({ label: 'Lock this element', icon: icons.lock, run: () => window.__mqbLocks.toggle(el.closest('[id]')?.id || el.id || el) });
  return items;
}
