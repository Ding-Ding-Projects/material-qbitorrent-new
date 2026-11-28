// Extensions page: list, enable, disable, install samples, and a consent dialog for permissions.
import { injectStyle } from './ui.js';

export default {
  id: 'extension-support',
  title: 'Extensions',
  icon: 'M10 4h4v3a2 2 0 1 1 0 4v3h-4v-3a2 2 0 1 0 0-4zM4 14h16v6H4z',
  category: 'system',
  description: 'Small add-ons that run beside the app, with permissions you control.',
  async init(ctx) {
    await ctx.call('start', {});
    ctx.onEvent(async (e) => {
      if (e.type === 'extension-notify') ctx.notify('info', e.title || e.name, e.body);
      // Pass torrent events on to extensions. The main process only forwards what their permissions allow.
      if (['metadata', 'finished', 'added', 'started'].includes(e.type)) {
        let ev = { type: e.type, id: e.id, name: e.name, size: e.size };
        if (ev.size == null && e.type !== 'finished') { try { const list = await ctx.api.torrents?.list?.(); const t = (Array.isArray(list) ? list : list?.torrents || []).find((x) => x.id === e.id); if (t) ev.size = t.size; } catch { /* size unknown */ } }
        ctx.call('event', { event: ev });
      }
    });
  },
  async render(host, ctx) {
    injectStyle();
    const { esc } = ctx; let filter = '';
    const consent = (ext, perms, desc) => new Promise((resolve) => {
      const d = document.createElement('div'); d.className = 'sys-dialog'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Allow permissions');
      const rows = (q) => Object.keys(desc).filter((p) => perms.includes(p) && (p + desc[p]).toLowerCase().includes(q.toLowerCase())).map((p) => `<label class="sys-row"><input type="checkbox" checked data-perm="${esc(p)}"> <b>${esc(p)}</b> <span class="sys-muted">${esc(desc[p])}</span></label>`).join('') || '<p class="sys-muted">No matching permission.</p>';
      d.innerHTML = `<div><h2>Allow ${esc(ext.name)}?</h2><p>${esc(ext.name)} asks for ${perms.length === ext.permissions.length ? 'these permissions' : 'new permissions'}. It only receives what you allow.</p><input class="field" placeholder="Search permissions" aria-label="Search permissions" style="width:100%"><div id="pl">${rows('')}</div><div class="sys-row"><button class="btn primary" data-ok>Allow and turn on</button><button class="btn" data-no>Cancel</button></div></div>`;
      const checked = new Set(perms);
      d.querySelector('input.field').oninput = (e) => { d.querySelector('#pl').innerHTML = rows(e.target.value); d.querySelectorAll('[data-perm]').forEach((c) => { c.checked = checked.has(c.dataset.perm); c.onchange = () => (c.checked ? checked.add(c.dataset.perm) : checked.delete(c.dataset.perm)); }); };
      d.querySelectorAll('[data-perm]').forEach((c) => (c.onchange = () => (c.checked ? checked.add(c.dataset.perm) : checked.delete(c.dataset.perm))));
      d.querySelector('[data-ok]').onclick = () => { d.remove(); resolve([...checked]); };
      d.querySelector('[data-no]').onclick = () => { d.remove(); resolve(null); };
      d.onkeydown = (e) => { if (e.key === 'Escape') { d.remove(); resolve(null); } };
      document.body.appendChild(d); d.querySelector('input.field').focus();
    });
    const draw = async () => {
      const r = await ctx.call('list', {});
      if (!r.ok) { host.innerHTML = `<div class="card"><p class="err-msg">${esc(r.error)}</p></div>`; return; }
      const all = r.extensions; const q = filter.toLowerCase();
      const shown = all.filter((e) => `${e.name} ${e.description}`.toLowerCase().includes(q));
      host.innerHTML = `<div class="card"><h2>Extensions</h2><p>Extensions are folders with a manifest, run as separate processes. They get five seconds to answer and can only see what you allow.</p>
        <div class="sys-row"><input class="field" id="ex-q" placeholder="Search extensions" aria-label="Search extensions" value="${esc(filter)}"><button class="btn" id="ex-samples">Install samples</button><button class="btn" id="ex-folder">Open folder</button></div>
        ${shown.map((e) => `<div class="sys-card" style="margin-top:10px"><h3>${esc(e.name)} <span class="sys-muted">${esc(e.version || '')}</span></h3>
          ${e.invalid ? `<p class="err-msg">${esc(e.errors.join(' '))}</p>` : `<p>${esc(e.description)}</p><p class="sys-muted">Permissions: ${e.permissions.length ? esc(e.permissions.join(', ')) : 'none'}${e.needsConsent ? ` · new: ${esc(e.newPermissions.join(', '))}` : ''}</p>
          <div class="sys-row"><button class="switch" role="switch" aria-checked="${e.enabled && !e.needsConsent}" data-id="${esc(e.id)}" aria-label="Turn ${esc(e.name)} on"></button><span>${e.running ? 'Running' : e.enabled ? (e.needsConsent ? 'Needs permission' : 'Stopped') : 'Off'}</span></div>
          ${e.logs.length ? `<details><summary>Recent activity</summary><div class="sys-log" style="height:90px">${esc(e.logs.join('\n'))}</div></details>` : ''}`}</div>`).join('') || '<p class="sys-muted">No extensions found. Use Install samples to try two.</p>'}</div>`;
      host.querySelector('#ex-q').oninput = (e) => { filter = e.target.value; draw().then(() => { const i = host.querySelector('#ex-q'); i.focus(); i.setSelectionRange(filter.length, filter.length); }); };
      host.querySelector('#ex-samples').onclick = async () => { const s = await ctx.call('installSamples', {}); ctx.notify(s.ok ? 'ok' : 'bad', s.ok ? 'Samples installed' : 'Could not install', s.ok ? s.installed.join(', ') : s.error); draw(); };
      host.querySelector('#ex-folder').onclick = () => ctx.call('openFolder', {});
      host.querySelectorAll('[data-id]').forEach((b) => (b.onclick = async () => {
        const ext = all.find((x) => x.id === b.dataset.id);
        if (b.getAttribute('aria-checked') === 'true') { await ctx.call('setEnabled', { id: ext.id, enabled: false }); return draw(); }
        let allow;
        const fresh = ext.permissions.filter((p) => !ext.granted.includes(p));
        if (fresh.length) { allow = await consent(ext, ext.permissions, r.permissions); if (!allow) return; }
        const s = await ctx.call('setEnabled', { id: ext.id, enabled: true, allow });
        if (!s.ok) ctx.notify('bad', 'Could not turn on', s.error);
        draw();
      }));
    };
    await draw();
  },
  commands(ctx) { return [['Install sample extensions', '', async () => { const s = await ctx.call('installSamples', {}); ctx.notify(s.ok ? 'ok' : 'bad', s.ok ? 'Samples installed' : 'Could not install', s.ok ? s.installed.join(', ') : s.error); }]]; },
};
