// Download machines (flagship): torrents run inside a separate Ubuntu or
// Windows machine; only finished files are copied into your download folder.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const seg = (id, val, opts) => `<div class="seg" id="${id}" role="group">${opts.map(([v, l, dis]) => `<button data-v="${v}" aria-pressed="${val === v}" ${dis ? 'disabled title="' + esc(dis) + '"' : ''}>${l}</button>`).join('')}</div>`;
const sw = (id, on, label) => `<button class="switch" role="switch" id="${id}" aria-checked="${!!on}" aria-label="${esc(label)}"></button>`;
const PROVIDERS = [
  ['multipass', 'Multipass', 'Ubuntu only. Fastest to set up.'],
  ['virtualbox', 'VirtualBox', 'Ubuntu or Windows 11, on Windows, Mac and Linux.'],
  ['vmware', 'VMware', 'Ubuntu or Windows 11 with VMware Workstation or Fusion.'],
  ['hyperv', 'Hyper-V', 'Ubuntu or Windows 11 on Windows Pro.'],
  ['sandbox', 'Windows Sandbox', 'Windows only, always wiped when it closes.'],
];

export function setupMachines({ api, notify, $ }) {
  let tools = null;
  async function render() {
    const host = $('#machines');
    if (!api.machines) { host.innerHTML = '<div class="card"><h2>Download machines</h2><p>Download machines are part of the desktop app.</p></div>'; return; }
    const [s, list] = await Promise.all([api.settings.get(), api.machines.list()]);
    tools ||= await api.machines.tools();
    const o = s.machines;
    const using = s.engine === 'machines';
    const avail = (p) => ({ multipass: tools.multipass || tools.autoInstall, virtualbox: tools.virtualbox || tools.autoInstall, vmware: tools.vmware, hyperv: tools.hyperv, sandbox: tools.sandbox }[p]);
    const missing = (p) => ({ multipass: !tools.multipass, virtualbox: !tools.virtualbox || !tools.vagrant, vmware: !tools.vmware || !tools.vagrant, hyperv: !tools.hyperv || !tools.vagrant, sandbox: !tools.sandbox }[p]);
    host.innerHTML = `
    <section class="hero-card card">
      <div class="hero-art" aria-hidden="true"><span class="vm v1"></span><span class="vm v2"></span><span class="vm v3"></span><span class="pipe"></span><span class="folder"></span></div>
      <div><span class="state ${using ? 'seeding' : 'paused'}">${using ? 'On for new torrents' : 'Off'}</span>
      <h2 style="font-size:34px;margin-top:8px">Download machines</h2>
      <p style="max-width:640px">Every torrent can run inside its own throwaway Ubuntu or Windows machine, or share one you keep. Your computer only ever receives the finished files, copied into <b>${esc(s.savePath)}</b>. Everything is set up for you, NordVPN included if you want it.</p>
      <div class="acts" style="display:flex;gap:10px;flex-wrap:wrap">${using ? '<button class="btn" id="mc-off">Turn off</button>' : '<button class="btn primary" id="mc-on" style="height:52px;padding:0 26px">Use download machines</button>'}<button class="btn" id="mc-new">Create a machine now</button></div></div>
    </section>
    <div class="card"><h2>How machines are used</h2><p>Changes apply to the next torrent you add.</p>
      <div class="setting"><span class="lbl">Machines per download</span><p class="help">One per download keeps every torrent apart. One shared machine is faster for many small downloads.</p><div class="ctl">${seg('mc-mode', o.mode, [['per-download', 'One per download'], ['shared', 'One shared machine']])}</div></div>
      <div class="setting"><span class="lbl">System</span><p class="help">The operating system inside the machine.</p><div class="ctl">${seg('mc-os', o.os, [['ubuntu', 'Ubuntu'], ['windows', 'Windows 11', o.provider === 'multipass' ? 'Multipass makes Ubuntu machines' : '']])}</div></div>
      <div class="setting"><span class="lbl">After the download</span><p class="help">Disposable machines delete themselves once the files are copied out.</p><div class="ctl">${seg('mc-keep', o.disposable ? 'dispose' : 'keep', [['dispose', 'Delete it'], ['keep', 'Keep it', o.provider === 'sandbox' ? 'Windows Sandbox is always wiped' : '']])}</div></div>
      <div class="setting"><span class="lbl">NordVPN inside the machine</span><p class="help">Installs NordVPN, connects to a P2P server and turns on its kill switch.</p><div class="ctl">${sw('mc-vpn', o.nordvpn, 'NordVPN inside the machine')}</div></div>
    </div>
    <div class="card"><h2>Machine provider</h2><p>Missing tools are installed for you where your system allows it.</p>
      <div class="providers">${PROVIDERS.map(([id, name, help]) => `<button class="engine-card prov" data-p="${id}" aria-pressed="${o.provider === id}" ${avail(id) ? '' : 'aria-disabled="true"'}><b>${name}</b><span>${help}</span><small class="${missing(id) ? (avail(id) ? 'warn' : 'bad') : 'ok'}">${missing(id) ? (avail(id) ? 'Installs automatically' : id === 'vmware' ? 'Needs VMware Workstation or Fusion' : id === 'hyperv' ? 'Needs Hyper-V turned on' : id === 'sandbox' ? 'Needs Windows Sandbox turned on' : 'Not available here') : 'Ready'}</small></button>`).join('')}</div>
    </div>
    <div class="card" ${o.nordvpn ? '' : 'hidden'}><h2>NordVPN details</h2><p>Saved encrypted on this computer and only sent into your own machines.</p>
      <div class="setting"><label for="mc-token">Access token (Ubuntu machines)</label><p class="help">${s.machineVpn.hasToken ? 'Saved. Type to replace it.' : 'Nord Account › NordVPN › Access token.'}</p><div class="ctl"><input class="field" id="mc-token" type="password" autocomplete="off"></div></div>
      <div class="setting"><label for="mc-suser">Service credentials (Windows machines)</label><p class="help">${s.machineVpn.hasService ? 'Saved. Type to replace them.' : 'Nord Account › NordVPN › Manual setup › Service credentials.'}</p><div class="ctl"><input class="field" id="mc-suser" placeholder="Username" autocomplete="off" style="min-width:160px"><input class="field" id="mc-spass" type="password" placeholder="Password" autocomplete="off" style="min-width:160px"></div></div>
      <div class="setting"><label for="mc-country">Country (optional)</label><p class="help">Leave empty for the fastest P2P server.</p><div class="ctl"><input class="field" id="mc-country" value="${esc(s.machineVpn.country)}" placeholder="Canada"><button class="btn primary" id="mc-vpn-save">Save</button></div></div>
    </div>
    <div class="card"><h2>Your machines</h2>
      ${list.length ? `<div class="machines">${list.map((m) => `<article class="machine ${esc(m.state)}" aria-label="${esc(m.name)}">
        <header><span class="os ${m.os}" aria-hidden="true">${m.os === 'windows' ? '<svg class="i" viewBox="0 0 24 24"><path d="M3 5l8-1v8H3zM13 4l8-1v9h-8zM3 13h8v7l-8-1zM13 13h8v8l-8-1z"/></svg>' : '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="5" r="1.6"/><circle cx="5.8" cy="15.5" r="1.6"/><circle cx="18.2" cy="15.5" r="1.6"/></svg>'}</span>
          <div style="flex:1;min-width:0"><b>${esc(m.name)}</b><small>${esc(m.provider)} · ${m.disposable ? 'disposable' : 'kept'}${m.nordvpn ? ' · NordVPN' : ''} · ${m.purpose === 'per-download' ? 'one download' : 'shared'}</small></div>
          <span class="state ${m.state === 'ready' ? 'seeding' : m.state === 'failed' ? 'error' : m.state === 'stopped' ? 'paused' : 'metadata'}">${esc(m.state)}</span></header>
        ${m.state === 'working' ? '<div class="bar active"><i style="width:60%"></i></div>' : ''}
        <p class="msg">${esc(m.message)}</p>
        <small style="color:var(--muted)">${m.copied || 0} item(s) copied out · ${m.cpus} CPU · ${m.memoryGb} GB</small>
        <footer>${m.provider !== 'sandbox' && m.state === 'ready' ? `<button class="btn" data-power="${esc(m.id)}" data-on="0">Stop</button>` : ''}${m.state === 'stopped' ? `<button class="btn" data-power="${esc(m.id)}" data-on="1">Start</button>` : ''}<button class="btn danger" data-del="${esc(m.id)}">Delete</button></footer>
      </article>`).join('')}</div>` : '<div class="empty"><div><h2 style="font-size:20px">No machines yet</h2><p>Add a torrent with download machines on, or create one now.</p></div></div>'}
    </div>`;

    const segWire = (id, fn) => { const g = $(`#${id}`); g.onclick = async (e) => { const b = e.target.closest('[data-v]'); if (!b || b.disabled) return; g.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); await fn(b.dataset.v); render(); }; };
    segWire('mc-mode', (v) => api.machines.setOptions({ mode: v }));
    segWire('mc-os', (v) => api.machines.setOptions({ os: v }));
    segWire('mc-keep', (v) => api.machines.setOptions({ disposable: v === 'dispose' }));
    $('#mc-vpn').onclick = async () => { const b = $('#mc-vpn'); const v = b.getAttribute('aria-checked') !== 'true'; await api.machines.setOptions({ nordvpn: v }); render(); };
    host.querySelectorAll('.prov').forEach((b) => (b.onclick = async () => {
      const p = b.dataset.p;
      if (b.getAttribute('aria-disabled') === 'true') return notify('info', 'Not available on this computer', b.querySelector('small').textContent);
      await api.machines.setOptions({ provider: p, ...(p === 'multipass' ? { os: 'ubuntu' } : p === 'sandbox' ? { os: 'windows' } : {}) });
      render();
    }));
    $('#mc-on') && ($('#mc-on').onclick = async () => { await api.machines.use(); notify('ok', 'Download machines are on', 'New torrents run inside machines.', { burst: true }); render(); });
    $('#mc-off') && ($('#mc-off').onclick = async () => { await api.settings.set({ engine: 'builtin' }); notify('ok', 'Download machines are off', 'New torrents use the built-in engine.'); render(); });
    $('#mc-new').onclick = async () => {
      const r = await api.machines.create({ os: o.os, provider: o.provider, disposable: o.disposable, nordvpn: o.nordvpn });
      notify(r.ok ? 'ok' : 'bad', r.ok ? 'Creating a machine' : 'Could not create a machine', r.error || 'It sets itself up; follow along here.');
      render();
    };
    $('#mc-vpn-save') && ($('#mc-vpn-save').onclick = async () => {
      await api.machines.setVpn({ token: $('#mc-token').value, serviceUser: $('#mc-suser').value, servicePass: $('#mc-spass').value, country: $('#mc-country').value });
      notify('ok', 'NordVPN details saved', 'New machines connect automatically.');
      render();
    });
    host.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Press again to delete'; setTimeout(() => { b.dataset.armed = ''; b.textContent = 'Delete'; }, 4000); return; }
      const r = await api.machines.destroy(b.dataset.del);
      notify(r.ok ? 'ok' : 'bad', r.ok ? 'Machine deleted' : 'Could not delete', r.note || r.error || 'Finished files were copied out first.');
      render();
    }));
    host.querySelectorAll('[data-power]').forEach((b) => (b.onclick = async () => { await api.machines.power({ id: b.dataset.power, on: b.dataset.on === '1' }); render(); }));
  }
  return { render };
}
