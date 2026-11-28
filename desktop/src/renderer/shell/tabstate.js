// Pure state logic for the tab strip: which tabs are open, closed, pinned and in what order,
// and which tabs the strip has ever offered. No DOM, no storage of its own.

export const TABS_KEY = 'mqb.tabs';
export const LEGACY_CLOSED_KEY = 'mqb.closedTabs';
export const HOME_TAB = 'transfers'; // the home tab has no close button

const uniq = (a) => [...new Set(a)];
const arr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

export function emptyState() { return { offered: [], closed: [], order: [], pinned: [] }; }

// storage: { getItem(key) }. A fresh install has neither key. An install from before this
// state existed has only the old closed list, and it was offered every tab it knew then.
export function loadState(storage, allTabs) {
  let raw = null;
  try { raw = JSON.parse(storage.getItem(TABS_KEY) || 'null'); } catch { raw = null; }
  if (raw && typeof raw === 'object') {
    return reconcile({ offered: arr(raw.offered), closed: arr(raw.closed), order: arr(raw.order), pinned: arr(raw.pinned) }, allTabs);
  }
  let legacy = null;
  try { legacy = JSON.parse(storage.getItem(LEGACY_CLOSED_KEY) || 'null'); } catch { legacy = null; }
  if (Array.isArray(legacy)) {
    return reconcile({ offered: [...allTabs], closed: arr(legacy), order: [], pinned: [] }, allTabs);
  }
  return reconcile(emptyState(), allTabs);
}

// Brings state in line with the tabs that exist now. A tab the strip has never offered opens
// (it is removed from the closed list). A tab the person closed before stays closed.
export function reconcile(state, allTabs) {
  const known = new Set(allTabs);
  const offeredBefore = new Set(state.offered);
  const closed = uniq(state.closed.filter((t) => known.has(t) && offeredBefore.has(t) && t !== HOME_TAB));
  const offered = uniq([...state.offered.filter((t) => known.has(t)), ...allTabs]);
  const pinned = uniq(state.pinned.filter((t) => known.has(t) && !closed.includes(t)));
  const order = uniq([...state.order.filter((t) => known.has(t)), ...allTabs]);
  return { offered, closed, order: normalizeOrder({ order, pinned }), pinned };
}

// Pinned tabs always come first, each group keeping its own relative order.
function normalizeOrder({ order, pinned }) {
  return [...order.filter((t) => pinned.includes(t)), ...order.filter((t) => !pinned.includes(t))];
}

export const isOpen = (s, id) => !s.closed.includes(id);
export const isPinned = (s, id) => s.pinned.includes(id);
export const openTabs = (s) => s.order.filter((t) => isOpen(s, t));
export const closedTabs = (s) => s.order.filter((t) => !isOpen(s, t));

export function canClose(s, id) { return id !== HOME_TAB && !isPinned(s, id) && isOpen(s, id); }

export function closeTab(s, id) {
  if (!canClose(s, id)) return s;
  return { ...s, closed: uniq([...s.closed, id]) };
}
export function openTab(s, id) { return { ...s, closed: s.closed.filter((t) => t !== id) }; }
export function openEvery(s) { return { ...s, closed: [] }; }

export function togglePin(s, id) {
  const pinned = isPinned(s, id) ? s.pinned.filter((t) => t !== id) : [...s.pinned, id];
  const next = { ...s, pinned, closed: s.closed.filter((t) => t !== id) };
  return { ...next, order: normalizeOrder({ order: s.order, pinned }) };
}

// Moves a tab among the open tabs of its own region (pinned or unpinned).
export function moveTab(s, id, delta) {
  const region = openTabs(s).filter((t) => isPinned(s, t) === isPinned(s, id));
  const from = region.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= region.length) return s;
  return placeBefore(s, id, region[to], delta > 0);
}

// Drag and drop: put `id` next to `target` (before it, or after when `after` is true).
export function placeBefore(s, id, target, after = false) {
  if (id === target) return s;
  if (isPinned(s, id) !== isPinned(s, target)) return s; // cannot cross the pinned boundary
  const order = s.order.filter((t) => t !== id);
  const at = order.indexOf(target);
  if (at < 0) return s;
  order.splice(after ? at + 1 : at, 0, id);
  return { ...s, order: normalizeOrder({ order, pinned: s.pinned }) };
}

export function serialize(s) { return JSON.stringify({ offered: s.offered, closed: s.closed, order: s.order, pinned: s.pinned }); }

// ---- search and bulk close ----
// mode: 'contains' | 'not-contains'. Returns { error, ids } where ids are the tabs that would close.
export function matchingTabs(s, labels, query, { regex = false, mode = 'contains' } = {}) {
  const q = String(query || '');
  if (!q.trim()) return { error: 'empty', ids: [] };
  let test;
  if (regex) {
    let re;
    try { re = new RegExp(q, 'i'); } catch { return { error: 'invalid', ids: [] }; }
    test = (text) => re.test(text);
  } else {
    const low = q.toLowerCase();
    test = (text) => text.toLowerCase().includes(low);
  }
  const ids = openTabs(s).filter((id) => canClose(s, id) && (test(labels[id] || id) === (mode === 'contains')));
  return { error: null, ids };
}

export function closeMany(s, ids) { return ids.reduce((acc, id) => closeTab(acc, id), s); }
