// Version history: every settings change is recorded locally, with a diff and a restore.
import { injectStyles, esc } from './ui.js';
import { stripSecrets } from './redact.js';

export const MAX_ENTRIES = 200;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Computes the keys a patch actually changes: { key: [old, new] }. Secret-looking keys are skipped.
export function diffPatch(before, patch, after = null) {
  const b = stripSecrets(before || {}); let p = stripSecrets(patch || {}); const out = {};
  if (after) { const a = stripSecrets(after); p = Object.fromEntries(Object.keys(p).filter((k) => k in a).map((k) => [k, a[k]])); }
  for (const k of Object.keys(p)) if (!same(b[k], p[k])) out[k] = [b[k], p[k]];
  return out;
}

export function recordChange(store, before, patch, now = Date.now(), after = null) {
  const changes = diffPatch(before, patch, after);
  if (!Object.keys(changes).length) return null;
  const entry = { at: now, changes };
  const list = [...store.get('entries', []), entry].slice(-MAX_ENTRIES);
  store.set('entries', list);
  return entry;
}

let wrapped = false;
export function wrapSettings(ctx) {
  const s = ctx.api.settings;
  if (wrapped || !s || s.__mqbWrapped) return;
  const original = s.set.bind(s);
  const set = async (patch, ...rest) => {
    let before = null;
    try { before = await s.get(); } catch { before = null; }
    const result = await original(patch, ...rest);
    // Compare with the state before the call; history must never break a save.
    try { if (before && !(result && result.ok === false)) { let after = null; try { after = await s.get(); } catch { after = null; } recordChange(ctx.store, before, patch, Date.now(), after); } } catch { /* ignore */ }
    return result;
  };
  // The bridge object may be frozen, so replace the whole settings object on the shared api.
  const next = { ...s, set, __mqbWrapped: true };
  try { ctx.api.settings = next; wrapped = true; } catch { /* api is read-only: history stays off */ }
}

const show = (v) => (v === undefined ? 'unset' : JSON.stringify(v));

export async function renderHistory(host, ctx) {
  injectStyles();
  host.innerHTML = '<div class="card mqb-pane"><h2>Version history</h2><p>Every settings change made in this app, newest first. Secret values are never recorded.</p><div class="mqb-list" data-list></div></div>';
  const list = host.querySelector('[data-list]');
  const draw = () => {
    const entries = ctx.store.get('entries', []);
    list.innerHTML = entries.length ? entries.map((e, i) => ({ e, i })).reverse().map(({ e, i }) => `<div class="mqb-item"><header><b>${esc(new Date(e.at).toLocaleString())}</b><button class="btn" data-restore="${i}">Restore this version</button></header><div class="mqb-diff">${Object.entries(e.changes).map(([k, [o, n]]) => `<b>${esc(k)}</b>: ${esc(show(o))} &rarr; ${esc(show(n))}`).join('<br>')}</div></div>`).join('') : '<p class="mqb-note">No changes recorded yet.</p>';
    list.querySelectorAll('[data-restore]').forEach((b) => (b.onclick = async () => {
      const e = ctx.store.get('entries', [])[Number(b.dataset.restore)]; if (!e) return;
      const patch = {};
      for (const [k, [o]] of Object.entries(e.changes)) if (o !== undefined) patch[k] = o;
      if (!Object.keys(patch).length) { ctx.notify('warn', 'Nothing to restore', 'Those settings had no earlier value.'); return; }
      await ctx.api.settings.set(patch);
      ctx.notify('ok', 'Version restored', Object.keys(patch).join(', ')); draw();
    }));
  };
  draw();
}

export default {
  id: 'local-history',
  title: 'Version history',
  icon: 'M12 8v5l3 2M4 12a8 8 0 1 0 3-6.2M4 4v4h4',
  category: 'safety',
  description: 'See every settings change and restore an earlier value.',
  async init(ctx) { wrapSettings(ctx); },
  async render(host, ctx) { await renderHistory(host, ctx); },
  commands(ctx) { return [[ctx.t('Open Version history'), '', () => ctx.switchView('tools')]]; },
};
