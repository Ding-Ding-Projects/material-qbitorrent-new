// Updates page, daily check, and the non-blocking "Update ready" banner.
import { bytes, injectStyle } from './ui.js';

const DAY = 24 * 3600 * 1000;
let banner = null;

function showBanner(ctx, { version, name }) {
  injectStyle();
  banner?.remove();
  banner = document.createElement('div');
  banner.className = 'sys-banner'; banner.setAttribute('role', 'status');
  banner.innerHTML = `<span>Update ${ctx.esc(version)} ready. Restart to install. <span class="sys-muted">The installer is not code-signed.</span></span><button class="btn primary" data-go>Restart to install</button><button class="btn ghost" data-later>Later</button>`;
  banner.querySelector('[data-later]').onclick = () => banner.remove();
  banner.querySelector('[data-go]').onclick = async (e) => { if (!ctx.confirmTwice(e.target, 'Press again: the app will close')) return; const r = await ctx.call('install', { name, quit: true }); if (!r.ok) ctx.notify('bad', 'Could not open the installer', r.error); };
  document.body.appendChild(banner);
}

async function check(ctx) {
  const r = await ctx.call('check', { channel: ctx.store.get('channel', 'stable') });
  ctx.store.set('lastCheck', Date.now());
  return r;
}

export default {
  id: 'auto-updates',
  title: 'Updates',
  icon: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  category: 'system',
  description: 'Check for new versions and install them.',
  async init(ctx) {
    ctx.onEvent((e) => { if (e.type === 'update-ready') showBanner(ctx, { version: e.version, name: e.name }); });
    const tick = async () => {
      if (ctx.store.get('auto', true) === false || Date.now() - ctx.store.get('lastCheck', 0) < DAY) return;
      const r = await check(ctx).catch(() => null);
      if (r?.ok && r.newer) ctx.notify('info', `Version ${r.latest} is available`, 'Open Tools > Updates to install it.');
    };
    setTimeout(tick, 15000);
    setInterval(tick, 3600 * 1000);
  },
  async settings(host, ctx) {
    const ch = ctx.store.get('channel', 'stable');
    host.innerHTML = `<div class="sys-row"><label><input type="checkbox" id="us-auto" ${ctx.store.get('auto', true) ? 'checked' : ''}> Check for updates every day</label><label>Channel <select class="field" id="us-chan" style="min-width:140px"><option value="stable" ${ch === 'stable' ? 'selected' : ''}>Stable</option><option value="prerelease" ${ch === 'prerelease' ? 'selected' : ''}>Pre-release</option></select></label></div><p class="sys-muted">Installers are not code-signed.</p>`;
    host.querySelector('#us-auto').onchange = (e) => ctx.store.set('auto', e.target.checked);
    host.querySelector('#us-chan').onchange = (e) => ctx.store.set('channel', e.target.value);
  },
  async render(host, ctx) {
    injectStyle();
    const { esc } = ctx;
    const info = await ctx.call('info', {});
    const channel = ctx.store.get('channel', 'stable');
    host.innerHTML = `<div class="card"><h2>Updates</h2><p>You have version ${esc(info.version || '?')}.</p>
      <div class="sys-row"><button class="btn primary" id="up-check">Check for updates</button>
        <label><input type="checkbox" id="up-auto" ${ctx.store.get('auto', true) ? 'checked' : ''}> Check automatically every day</label>
        <label>Channel <select class="field" id="up-chan" style="min-width:140px"><option value="stable" ${channel === 'stable' ? 'selected' : ''}>Stable</option><option value="prerelease" ${channel === 'prerelease' ? 'selected' : ''}>Pre-release</option></select></label></div>
      <p class="sys-warn">Installers are not code-signed. Your system may warn you when you open one. They are checked for size (and a SHA-256 checksum when GitHub provides one) before they open.</p>
      <div id="up-out" role="status"></div></div>`;
    const out = host.querySelector('#up-out');
    host.querySelector('#up-auto').onchange = (e) => ctx.store.set('auto', e.target.checked);
    host.querySelector('#up-chan').onchange = (e) => ctx.store.set('channel', e.target.value);
    ctx.onEvent((e) => { if (e.type === 'update-download' && host.isConnected) { const b = host.querySelector('#up-bar'); if (b) b.style.width = `${e.percent ?? 0}%`; const t = host.querySelector('#up-pct'); if (t) t.textContent = `${bytes(e.got)} of ${bytes(e.total)}`; } });
    host.querySelector('#up-check').onclick = async () => {
      out.textContent = 'Checking…';
      const r = await check(ctx);
      if (!r.ok) { out.innerHTML = `<p class="err-msg">${esc(r.error)}</p>`; return; }
      if (r.none) { out.innerHTML = '<p>No releases are published yet.</p>'; return; }
      if (r.comparable && !r.newer) { out.innerHTML = `<p>You are up to date (latest is ${esc(r.latest)}).</p>`; return; }
      out.innerHTML = `<h3>${r.comparable ? `Version ${esc(r.latest)} is available` : `The latest release is ${esc(r.latest)}`}${r.prerelease ? ' (pre-release)' : ''}</h3>${r.comparable ? '' : '<p>This copy has no build record, so it cannot be compared with the release.</p>'}${r.page ? `<p><a href="${esc(r.page)}" id="up-notes">Release notes</a></p>` : ''}
        ${r.assets.length ? r.assets.map((a) => `<div class="sys-row"><b>${esc(a.name)}</b><span class="sys-muted">${esc(bytes(a.size))}</span><button class="btn primary" data-dl="${esc(a.name)}">Download update</button></div>`).join('') : '<p>No installer for this system is attached to that release.</p>'}
        <div class="sys-bar"><i id="up-bar"></i></div><p class="sys-muted" id="up-pct"></p>`;
      const notes = out.querySelector('#up-notes'); if (notes) notes.onclick = (e) => { e.preventDefault(); ctx.call('openPage', { url: r.page }); };
      out.querySelectorAll('[data-dl]').forEach((b) => (b.onclick = async () => {
        b.disabled = true;
        const d = await ctx.call('download', { name: b.dataset.dl });
        if (!d.ok) { b.disabled = false; return ctx.notify('bad', 'Download failed', d.error); }
        // The same button now installs: the app has to close before its files can be replaced.
        ctx.notify('ok', 'Update downloaded', `Verified by ${d.verified}.`);
        b.textContent = 'Restart to install';
        b.disabled = false;
        b.onclick = async () => {
          if (!ctx.confirmTwice(b, 'Press again: the app will close')) return;
          const o = await ctx.call('install', { name: b.dataset.dl, quit: true });
          if (!o.ok) ctx.notify('bad', 'Could not open the installer', o.error);
        };
      }));
    };
  },
  commands(ctx) { return [['Check for updates', '', async () => { const r = await check(ctx); ctx.notify(r.ok && r.newer ? 'info' : 'ok', r.ok ? (r.newer ? `Version ${r.latest} is available` : 'You are up to date') : 'Update check failed', r.ok ? '' : r.error); }]]; },
};
