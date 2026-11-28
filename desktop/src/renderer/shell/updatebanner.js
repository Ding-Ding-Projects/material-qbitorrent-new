// Slim title-bar banner for the self-updater: update found, detailed download progress, then "Restart to update".
// It listens to the events of features/system/updates.js (update-download, update-ready) and, at most every six
// hours, asks that module's own "check" action whether a newer version exists. It never installs by itself.
import { esc } from './dom.js';
import { createProgress, describe, fmtBytes } from './updateprogress.js';

const STORE = 'mqb.f.auto-updates.';
const getStore = (k, d) => { try { const v = localStorage.getItem(STORE + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const setStore = (k, v) => { try { localStorage.setItem(STORE + k, JSON.stringify(v)); } catch { /* storage off */ } };
const SIX_HOURS = 6 * 3600 * 1000;

export function createUpdateBanner({ $, feature, onEvent, openUpdates, confirmTwice, notify, announce = () => {} }) {
  const el = () => $('#update-banner');
  const prog = createProgress();
  let st = { kind: 'none' };
  let dismissed = '';

  function paint() {
    const b = el(); if (!b) return;
    const key = `${st.kind}:${st.version || ''}`;
    if (st.kind === 'none' || dismissed === key) { b.hidden = true; b.innerHTML = ''; document.documentElement.classList.remove('has-update-banner'); return; }
    const unsigned = '<span class="ub-note">Installers are not code-signed, so your system may warn you.</span>';
    let html = '';
    if (st.kind === 'available') html = `<b>Update coming soon</b><span>Version ${esc(st.version)} is published.</span>${unsigned}<button type="button" class="btn primary" data-ub="open">See the update</button><button type="button" class="btn ghost" data-ub="later">Later</button>`;
    else if (st.kind === 'downloading') {
      const p = st.p; const pct = p.percent == null ? null : Math.round(p.percent);
      html = `<b>Downloading the update</b><span class="ub-detail" id="ub-detail">${esc(describe(p))}</span><span class="ub-bar" role="progressbar" aria-label="Update download" aria-valuemin="0" aria-valuemax="100" ${pct == null ? '' : `aria-valuenow="${pct}"`} aria-valuetext="${esc(describe(p))}"><i style="width:${pct == null ? 30 : pct}%"${pct == null ? ' class="ind"' : ''}></i></span>${unsigned}`;
    } else if (st.kind === 'ready') html = `<b>Update ready</b><span>Version ${esc(st.version)} is downloaded (${esc(fmtBytes(st.size || 0))}).</span>${unsigned}<button type="button" class="btn primary" data-ub="restart">Restart to update</button><button type="button" class="btn ghost" data-ub="later">Later</button>`;
    else if (st.kind === 'failed') html = `<b>Update problem</b><span>${esc(st.error || 'The update could not be downloaded.')}</span><button type="button" class="btn" data-ub="open">Open updates</button><button type="button" class="btn ghost" data-ub="later">Dismiss</button>`;
    b.innerHTML = html; b.hidden = false;
    document.documentElement.classList.add('has-update-banner');
  }
  function set(next, say) { st = next; paint(); if (say) announce(say); }

  el()?.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-ub]')?.dataset.ub; if (!a) return;
    if (a === 'later') { dismissed = `${st.kind}:${st.version || ''}`; paint(); }
    if (a === 'open') openUpdates?.();
    if (a === 'restart') {
      if (!confirmTwice(e.target.closest('button'), 'Press again: the app will close')) return;
      const r = await feature('auto-updates', 'install', { name: st.name, quit: true });
      if (r && r.ok === false) notify('bad', 'Could not open the installer', r.error || '');
    }
  });

  onEvent((e) => {
    if (e.type === 'update-download') {
      const p = prog.push({ got: e.got, total: e.total });
      const first = st.kind !== 'downloading';
      st = { kind: 'downloading', p, version: st.version, name: e.name };
      if (first) { dismissed = ''; announce('Downloading the update'); }
      paint();
    } else if (e.type === 'update-ready') {
      prog.reset();
      set({ kind: 'ready', version: e.version, name: e.name, size: st.p?.total }, `Update ${e.version} is ready. Restart to update.`);
      dismissed = '';
    } else if (e.type === 'update-failed' || (e.type === 'update-error')) set({ kind: 'failed', error: e.error || e.message }, 'The update failed');
  });

  async function check() {
    if (!feature) return;
    if (Date.now() - getStore('lastCheck', 0) < SIX_HOURS) return;
    try {
      const r = await feature('auto-updates', 'check', { channel: getStore('channel', 'stable') });
      setStore('lastCheck', Date.now());
      if (r?.ok && r.newer && st.kind === 'none') set({ kind: 'available', version: r.latest }, `Update coming soon: version ${r.latest}`);
    } catch { /* offline: say nothing */ }
  }
  setTimeout(check, 30_000);
  setInterval(check, 3 * 3600 * 1000);
  return { get state() { return st; }, set, check, paint };
}
