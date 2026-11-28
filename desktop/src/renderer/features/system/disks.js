// Virtual disks page (Windows only).
import { bytes, injectStyle } from './ui.js';

export default {
  id: 'virtual-disk-manager',
  title: 'Virtual disks',
  icon: 'M4 7h16v10H4zM8 12h.01M12 12h4',
  category: 'system',
  description: 'Create, mount and unmount VHDX virtual disks (Windows).',
  async render(host, ctx) {
    injectStyle();
    const { esc } = ctx;
    const info = await ctx.call('info', {});
    if (!info.windows) { host.innerHTML = `<div class="card"><h2>Virtual disks</h2><p>Virtual disks need Windows. This computer runs another system, so this page has nothing to manage here.</p></div>`; return; }
    const draw = async () => {
      const r = await ctx.call('list', {});
      host.innerHTML = `<div class="sys-stack">
        <div class="card"><h2>Mounted virtual disks</h2>${r.ok ? ((r.disks || []).length ? r.disks.map((d) => `<div class="sys-row"><b>Disk ${esc(d.number)}</b><span class="sys-muted">${esc(d.path)} · ${esc(bytes(d.size))}</span><button class="btn" data-un="${esc(d.path)}">Unmount</button></div>`).join('') : '<p class="sys-muted">No virtual disks are mounted.</p>') : `<p class="err-msg">${esc(r.error)}</p>`}</div>
        <div class="card"><h2>Mount a disk file</h2><div class="sys-row"><button class="btn" id="vd-pick">Choose file…</button><span id="vd-file" class="sys-muted">None chosen</span><button class="btn primary" id="vd-mount">Mount</button></div></div>
        <div class="card"><h2>Create a VHDX</h2>
          <div class="sys-row"><button class="btn" id="vd-path">Choose where to save…</button><span id="vd-newpath" class="sys-muted">None chosen</span></div>
          <div class="sys-row"><label>Size (GB) <input class="field" type="number" id="vd-size" min="1" max="65536" value="10" style="min-width:90px"></label>
            <label>File system <select class="field" id="vd-fs"><option value="ntfs">NTFS</option><option value="exfat">exFAT</option><option value="fat32">FAT32 (up to 32 GB)</option></select></label>
            <label>Label <input class="field" id="vd-label" maxlength="32" placeholder="Optional"></label></div>
          <div class="sys-row"><button class="btn primary" id="vd-create">Create and mount</button></div>
          <p class="sys-warn">Windows will ask for permission to change disks. The disk grows as you fill it. An existing file is never overwritten.</p><p class="err-msg" id="vd-err" hidden></p></div></div>`;
      const q = (s) => host.querySelector(s); let mountFile = ''; let newPath = '';
      const fail = (m) => { const e = q('#vd-err'); e.hidden = false; e.textContent = m; };
      q('#vd-pick').onclick = async () => { const p = await ctx.call('pickExisting', {}); if (p.ok) { mountFile = p.path; q('#vd-file').textContent = p.path; } };
      q('#vd-mount').onclick = async () => { if (!mountFile) return ctx.notify('info', 'Choose a file first', ''); const m = await ctx.call('mount', { path: mountFile }); if (m.ok) { ctx.notify('ok', 'Mounted', mountFile); draw(); } else fail(m.error); };
      host.querySelectorAll('[data-un]').forEach((b) => (b.onclick = async () => { const m = await ctx.call('unmount', { path: b.dataset.un }); if (m.ok) draw(); else fail(m.error); }));
      q('#vd-path').onclick = async () => { const p = await ctx.call('pickPath', {}); if (p.ok) { newPath = p.path; q('#vd-newpath').textContent = p.path; } };
      q('#vd-create').onclick = async () => {
        const m = await ctx.call('create', { path: newPath, sizeMB: Math.round(+q('#vd-size').value * 1024), fileSystem: q('#vd-fs').value, label: q('#vd-label').value.trim() });
        if (m.ok) { ctx.notify('ok', 'Virtual disk created', m.path); draw(); } else fail(m.error);
      };
    };
    await draw();
  },
  commands(ctx) { return [['Open virtual disks', '', () => ctx.switchView?.('tools')]]; },
};
