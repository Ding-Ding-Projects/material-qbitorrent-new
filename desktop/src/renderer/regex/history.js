// The last 30 patterns, kept in localStorage.
export const HISTORY_KEY = 'mqb.regex.history';
export const HISTORY_MAX = 30;

export function pushHistory(list, entry, max = HISTORY_MAX) {
  if (!entry || !entry.pattern) return list;
  const flags = [...new Set(entry.flags || '')].sort().join('');
  const next = { pattern: String(entry.pattern), flags, replacement: String(entry.replacement || ''), at: entry.at || Date.now() };
  const rest = list.filter((h) => !(h.pattern === next.pattern && h.flags === next.flags));
  return [next, ...rest].slice(0, max);
}

export function loadHistory(storage = globalThis.localStorage) {
  try {
    const v = JSON.parse(storage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(v) ? v.filter((h) => h && typeof h.pattern === 'string').slice(0, HISTORY_MAX) : [];
  } catch { return []; }
}

export function saveHistory(list, storage = globalThis.localStorage) {
  try { storage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX))); } catch { /* storage off */ }
}

export function clearHistory(storage = globalThis.localStorage) { try { storage.removeItem(HISTORY_KEY); } catch { /* storage off */ } }
