// Download machines (flagship): torrents run inside a separate Ubuntu or
// Windows machine; only finished files are copied into your download folder.
import { morph, throttled } from './morph.js';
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
  const shown = new Map(); // machine id -> its sign-in, while the user looks at it
  function signInBox(id) {
    const d = shown.get(id);
    const row = (label, value) => (value ? `<dt>${label}</dt><dd class="mono">${esc(value)}</dd><dd><button class="btn" data-copy="${esc(value)}" aria-label="Copy the ${label.toLowerCase()}">Copy</button></dd>` : '');
    return `<div class="signin"><dl>${row('User', d.user)}${row('Password', d.password)}${row('SSH', d.ssh)}</dl><span>${esc(d.note || '')}</span></div>`;
  }
  async function render() {
    const host = $('#machines');
    if (!api.machines) { host.innerHTML = '<div class="card"><h2>Download machines</h2><p>Download machines are part of the desktop app.</p></div>'; return; }
    const [s, list, images] = await Promise.all([api.settings.get(), api.machines.list(), api.images?.list() ?? []]);
    tools ||= await api.machines.tools();
    const o = s.machines;
    // Installing from an ISO is a VirtualBox choice; the system then comes from the ISO.
    const isos = images.filter((i) => i.kind === 'iso' && (i.cached || !i.custom));
    const iso = o.provider === 'virtualbox' ? isos.find((i) => i.id === o.iso) : null;
    const system = iso?.os || o.os;
    const openvpn = s.machineVpn.method === 'openvpn';
    const using = s.engine === 'machines';
    const avail = (p) => ({ multipass: tools.multipass || tools.autoInstall, virtualbox: tools.virtualbox || tools.autoInstall, vmware: tools.vmware, hyperv: tools.hyperv, sandbox: tools.sandbox }[p]);
    const missing = (p) => ({ multipass: !tools.multipass, virtualbox: !tools.virtualbox || (!tools.vagrant && !iso), vmware: !tools.vmware || !tools.vagrant, hyperv: !tools.hyperv || !tools.vagrant, sandbox: !tools.sandbox }[p]);
    morph(host, `
    <section class="hero-card card">
      <div class="hero-art" aria-hidden="true"><span class="vm v1"></span><span class="vm v2"></span><span class="vm v3"></span><span class="pipe"></span><span class="folder"></span></div>
      <div><span class="state ${using ? 'seeding' : 'paused'}">${using ? 'On for new torrents' : 'Off'}</span>
      <h2 style="font-size:34px;margin-top:8px">Keep torrents off your computer</h2>
      <p style="max-width:640px">Every torrent can run inside its own throwaway Ubuntu or Windows download machine, or share one you keep. Your computer only ever receives the finished files, copied into <b>${esc(s.savePath)}</b>. Everything is set up for you, NordVPN included if you want it.</p>
      <div class="acts" style="display:flex;gap:10px;flex-wrap:wrap">${using ? '<button class="btn" id="mc-off">Turn off</button>' : '<button class="btn primary" id="mc-on" style="height:52px;padding:0 26px">Use download machines</button>'}<button class="btn" id="mc-new">Create a download machine now</button></div></div>
    </section>
    <div class="card"><h2>How download machines are used</h2><p>Changes apply to the next torrent you add.</p>
      <div class="setting"><span class="lbl">One machine or many</span><p class="help">One per download keeps every torrent apart. One shared download machine is faster for many small downloads.</p><div class="ctl">${seg('mc-mode', o.mode, [['per-download', 'One per download'], ['shared', 'One shared download machine']])}</div></div>
      <div class="setting"><span class="lbl">System</span><p class="help">${iso ? 'The system comes from the chosen ISO.' : 'The operating system inside the download machine.'}</p><div class="ctl">${seg('mc-os', system, [['ubuntu', 'Ubuntu', iso ? 'Set by the chosen ISO' : ''], ['windows', 'Windows 11', iso ? 'Set by the chosen ISO' : o.provider === 'multipass' ? 'Multipass makes Ubuntu download machines' : '']])}</div></div>
      <div class="setting"><span class="lbl">After the download</span><p class="help">Disposable download machines delete themselves once the files are copied out.</p><div class="ctl">${seg('mc-keep', o.disposable ? 'dispose' : 'keep', [['dispose', 'Delete it'], ['keep', 'Keep it', o.provider === 'sandbox' ? 'Windows Sandbox is always wiped' : '']])}</div></div>
      <div class="setting"><span class="lbl">NordVPN inside the download machine</span><p class="help">Installs NordVPN, connects to a P2P server and turns on its kill switch.</p><div class="ctl">${sw('mc-vpn', o.nordvpn, 'NordVPN inside the download machine')}</div></div>
    </div>
    <div class="card"><h2>Download machine provider</h2><p>Missing tools are installed for you where your system allows it.</p>
      <div class="providers">${PROVIDERS.map(([id, name, help]) => `<button class="engine-card prov" data-p="${id}" aria-pressed="${o.provider === id}" ${avail(id) ? '' : 'aria-disabled="true"'}><b>${name}</b><span>${help}</span><small class="${missing(id) ? (avail(id) ? 'warn' : 'bad') : 'ok'}">${missing(id) ? (avail(id) ? 'Installs automatically' : id === 'vmware' ? 'Needs VMware Workstation or Fusion' : id === 'hyperv' ? 'Needs Hyper-V turned on' : id === 'sandbox' ? 'Needs Windows Sandbox turned on' : 'Not available here') : 'Ready'}</small></button>`).join('')}</div>
      ${o.provider === 'virtualbox' && api.images ? `<div class="setting"><label for="mc-iso">Install from</label><p class="help">A ready-made image starts fastest. An ISO installs the whole system with no questions, which takes 10 to 40 minutes for each new machine. Add your own Ubuntu, Debian, Windows 10 or Windows 11 installer here, or drop the .iso file on the window.</p><div class="ctl"><select class="field" id="mc-iso"><option value="">Ready-made image</option>${isos.map((i) => `<option value="${esc(i.id)}" ${i.id === iso?.id ? 'selected' : ''}>${esc(i.name)}${i.cached ? '' : ' (downloaded automatically)'}</option>`).join('')}</select><button class="btn" id="mc-iso-add">Add your own ISO…</button></div></div>` : ''}
    </div>
    ${api.machines.setLogin ? `<div class="card"><h2>Sign-in to your download machines</h2><p>Every new machine gets the account <b class="mono">mqb</b>. Ubuntu machines have SSH on, reachable from this computer only. Leave a password empty and each new machine gets its own random one, shown with <b>Sign-in details</b> on its card.</p>
      ${[['ubuntu', 'Ubuntu', s.machineLogin?.hasUbuntu], ['windows', 'Windows', s.machineLogin?.hasWindows]].map(([os, label, saved]) => `<div class="setting"><label for="mc-pw-${os}">${label} password</label><p class="help">${saved ? 'Saved encrypted on this computer. Type to replace it.' : 'At least 8 characters.'}</p><div class="ctl"><input class="field" id="mc-pw-${os}" type="password" autocomplete="new-password"><button class="btn primary" data-pwsave="${os}">Save</button>${saved ? `<button class="btn" data-pwclear="${os}">Remove</button>` : ''}</div></div>`).join('')}
    </div>` : ''}
    <div class="card" id="mc-images" data-keep></div>
    <div class="card" ${o.nordvpn ? '' : 'hidden'}><h2>NordVPN details</h2><p>Saved encrypted on this computer and only sent into your own download machines.</p>
      <div class="setting"><span class="lbl">How download machines sign in</span><p class="help">${openvpn ? 'Every new machine connects with your OpenVPN file and your service username and password.' : 'Every machine uses NordVPN with your access token. Windows machines use the service login, or get it with the token.'}</p><div class="ctl">${seg('mc-vpn-method', openvpn ? 'openvpn' : 'app', [['app', 'Access token'], ['openvpn', 'OpenVPN file and login']])}</div></div>
      <div class="setting" ${openvpn ? '' : 'hidden'}><span class="lbl">OpenVPN file</span><p class="help">${s.machineVpn.hasOvpn ? `Saved: ${esc(s.machineVpn.ovpnName)}. Its server is the one your machines use.` : 'In your Nord Account, open NordVPN, then Manual setup, and download the .ovpn file of a P2P server. Add it here or drop it on the window.'}</p><div class="ctl"><button class="btn" id="mc-ovpn-add">${s.machineVpn.hasOvpn ? 'Replace file…' : 'Add .ovpn file…'}</button>${s.machineVpn.hasOvpn ? '<button class="btn" id="mc-ovpn-remove">Remove</button>' : ''}</div></div>
      <div class="setting" ${openvpn ? 'hidden' : ''}><label for="mc-token">Access token (every download machine)</label><p class="help">${s.machineVpn.hasToken ? 'Saved on this computer and used by every download machine. Type to replace it.' : 'Nord Account › NordVPN › Access token. Save it once and every download machine signs in with it. Choose a token that does not expire.'}</p><div class="ctl"><input class="field" id="mc-token" type="password" autocomplete="off"></div></div>
      <div class="setting"><label for="mc-suser">Service username and password (${openvpn ? 'every new machine' : 'Windows download machines'})</label><p class="help">${s.machineVpn.hasService ? 'Saved. Type to replace them.' : 'Nord Account › NordVPN › Manual setup › Service credentials.'}</p><div class="ctl"><input class="field" id="mc-suser" placeholder="Username" autocomplete="off" style="min-width:160px"><input class="field" id="mc-spass" type="password" placeholder="Password" autocomplete="off" style="min-width:160px"></div></div>
      <div id="mc-rotation" data-keep></div>
      <div class="setting"><label for="mc-country">Country (optional, not used with an OpenVPN file)</label><p class="help">Leave empty for the fastest P2P server.</p><div class="ctl"><input class="field" id="mc-country" value="${esc(s.machineVpn.country)}" placeholder="Canada"><button class="btn primary" id="mc-vpn-save">Save</button></div></div>
    </div>
    <div class="card"><h2>Your download machines</h2>
      ${list.length ? `<div class="machines">${list.map((m) => `<article class="machine ${esc(m.state)}" data-key="${esc(m.id)}" aria-label="${esc(m.name)}">
        <header><span class="os ${m.os}" aria-hidden="true">${m.os === 'windows' ? '<svg class="i" viewBox="0 0 24 24"><path d="M3 5l8-1v8H3zM13 4l8-1v9h-8zM3 13h8v7l-8-1zM13 13h8v8l-8-1z"/></svg>' : '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="5" r="1.6"/><circle cx="5.8" cy="15.5" r="1.6"/><circle cx="18.2" cy="15.5" r="1.6"/></svg>'}</span>
          <div style="flex:1;min-width:0"><b>${esc(m.name)}</b><small>${esc(m.provider)} · ${m.disposable ? 'disposable' : 'kept'}${m.nordvpn ? ' · NordVPN' : ''} · ${m.purpose === 'per-download' ? 'one download' : 'shared'}${m.isoName ? ` · from ${esc(m.isoName)}` : ''}</small></div>
          <span class="state ${m.state === 'ready' ? 'seeding' : m.state === 'failed' ? 'error' : m.state === 'stopped' ? 'paused' : 'metadata'}">${esc(m.state)}</span></header>
        ${m.state === 'working' ? '<div class="bar active"><i style="width:60%"></i></div>' : ''}
        <p class="msg">${esc(m.message)}</p>
        ${(m.steps || []).length ? `<details class="steps-detail" ${m.state === 'working' || m.state === 'failed' ? 'open' : ''}><summary>Setup steps (${m.steps.length})</summary><ol>${m.steps.map((st) => `<li class="${st.failed ? 'failed' : st.end ? 'done' : 'active'}"><span>${esc(st.label)}</span><small>${st.end ? `${Math.max(1, Math.round((st.end - st.start) / 1000))}s` : 'now'}</small></li>`).join('')}</ol></details>` : ''}
        <small style="color:var(--muted)">${m.copied || 0} item(s) copied out · ${m.cpus} CPU · ${m.memoryGb} GB${m.nordvpn ? ` · NordVPN ${esc((m.vpnState || 'starting').replace(/-/g, ' '))}` : ''}</small>
        ${m.nordvpn && ['needs-sign-in', 'waiting-for-browser'].includes(m.vpnState) ? `<div class="vpn-sign">
          <b>Sign in to NordVPN to start downloading</b>
          <span>Your torrents wait, and the kill switch blocks everything until NordVPN is connected.</span>
          <button class="btn primary" data-vpnsign="${esc(m.id)}">${m.vpnState === 'waiting-for-browser' ? 'Open the sign-in page again' : 'Sign in with NordVPN'}</button>
          <label class="sr-only" for="cb-${esc(m.id)}">Continue link</label>
          <div class="row2" style="margin:0"><input class="field mono" id="cb-${esc(m.id)}" placeholder="If nothing happens: paste the nordvpn://login?… Continue link" style="flex:1 1 220px;min-width:0"><button class="btn" data-vpncb="${esc(m.id)}">Finish</button></div>
          <span>Or sign in once for every machine: save a NordVPN access token on this computer. A browser sign-in counts for this machine only.</span>
          <label class="sr-only" for="tk-${esc(m.id)}">NordVPN access token</label>
          <div class="row2" style="margin:0"><input class="field mono" id="tk-${esc(m.id)}" type="password" autocomplete="off" placeholder="NordVPN access token" style="flex:1 1 220px;min-width:0"><button class="btn" data-vpntoken="${esc(m.id)}">Save and use for all</button></div>
        </div>` : ''}
        ${shown.has(m.id) ? signInBox(m.id) : ''}
        <footer>${api.machines.signIn ? `<button class="btn" data-signin="${esc(m.id)}" aria-expanded="${shown.has(m.id)}">${shown.has(m.id) ? 'Hide sign-in' : 'Sign-in details'}</button>` : ''}${m.provider !== 'sandbox' && m.state === 'ready' ? `<button class="btn" data-power="${esc(m.id)}" data-on="0">Stop</button>` : ''}${m.state === 'stopped' ? `<button class="btn" data-power="${esc(m.id)}" data-on="1">Start</button>` : ''}<button class="btn danger" data-del="${esc(m.id)}">Delete</button></footer>
      </article>`).join('')}</div>` : '<div class="empty"><div><h2 style="font-size:20px">No download machines yet</h2><p>Add a torrent with download machines on, or create one now.</p></div></div>'}
    </div>`);

    if ($('#mc-rotation')) { const { renderRotation } = await import('./rotation.js'); await renderRotation($('#mc-rotation'), { api, notify, keys: ['*', ...list.filter((m) => m.nordvpn && m.state === 'ready').map((m) => m.id)], title: 'Change server in each machine automatically' }); }
    const segWire = (id, fn) => { const g = $(`#${id}`); g.onclick = async (e) => { const b = e.target.closest('[data-v]'); if (!b || b.disabled) return; g.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); await fn(b.dataset.v); render(); }; };
    segWire('mc-mode', (v) => api.machines.setOptions({ mode: v }));
    segWire('mc-os', (v) => api.machines.setOptions({ os: v }));
    segWire('mc-vpn-method', (v) => api.machines.setVpn({ method: v }));
    $('#mc-ovpn-add') && ($('#mc-ovpn-add').onclick = () => addVpnFile());
    $('#mc-ovpn-remove') && ($('#mc-ovpn-remove').onclick = async () => { await api.machines.setVpn({ clearOvpn: true }); notify('ok', 'OpenVPN file removed', 'Machines already made keep their connection.'); render(); });
    segWire('mc-keep', (v) => api.machines.setOptions({ disposable: v === 'dispose' }));
    $('#mc-vpn').onclick = async () => { const b = $('#mc-vpn'); const v = b.getAttribute('aria-checked') !== 'true'; await api.machines.setOptions({ nordvpn: v }); render(); };
    host.querySelectorAll('.prov').forEach((b) => (b.onclick = async () => {
      const p = b.dataset.p;
      if (b.getAttribute('aria-disabled') === 'true') return notify('info', 'Not available on this computer', b.querySelector('small').textContent);
      await api.machines.setOptions({ provider: p, ...(p === 'multipass' ? { os: 'ubuntu' } : p === 'sandbox' ? { os: 'windows' } : {}) });
      render();
    }));
    $('#mc-on') && ($('#mc-on').onclick = async () => { await api.machines.use(); notify('ok', 'Download machines are on', 'New torrents run inside download machines.', { burst: true }); render(); });
    $('#mc-off') && ($('#mc-off').onclick = async () => { await api.settings.set({ engine: 'builtin' }); notify('ok', 'Download machines are off', 'New torrents use the built-in engine.'); render(); });
    $('#mc-iso') && ($('#mc-iso').onchange = async (e) => { await api.machines.setOptions({ iso: e.target.value }); render(); renderImages(); });
    $('#mc-iso-add') && ($('#mc-iso-add').onclick = () => addIso());
    $('#mc-new').onclick = async () => {
      const r = await api.machines.create({ os: system, provider: o.provider, disposable: o.disposable, nordvpn: o.nordvpn, iso: iso?.id || '' });
      notify(r.ok ? 'ok' : 'bad', r.ok ? 'Creating a download machine' : 'Could not create a download machine', r.error || 'It sets itself up; follow along here.');
      render();
    };
    $('#mc-vpn-save') && ($('#mc-vpn-save').onclick = async () => {
      await api.machines.setVpn({ token: $('#mc-token').value, serviceUser: $('#mc-suser').value, servicePass: $('#mc-spass').value, country: $('#mc-country').value });
      notify('ok', 'NordVPN details saved', 'New download machines connect automatically.');
      render();
    });
    host.querySelectorAll('[data-signin]').forEach((b) => (b.onclick = async () => {
      const id = b.dataset.signin;
      if (shown.has(id)) shown.delete(id);
      else { const r = await api.machines.signIn(id); if (!r.ok) return notify('bad', 'Sign-in details', r.error); shown.set(id, r); }
      render();
    }));
    host.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = async () => { await navigator.clipboard.writeText(b.dataset.copy).catch(() => {}); notify('ok', 'Copied', ''); }));
    host.querySelectorAll('[data-pwsave]').forEach((b) => (b.onclick = async () => {
      const os = b.dataset.pwsave; const field = $(`#mc-pw-${os}`);
      if (!field.value) return notify('info', 'Type a password first', '');
      const r = await api.machines.setLogin({ [os]: field.value });
      if (!r.ok) return notify('bad', 'Password not saved', r.error);
      field.value = '';
      notify('ok', 'Password saved', 'New download machines use it.');
      render();
    }));
    host.querySelectorAll('[data-pwclear]').forEach((b) => (b.onclick = async () => { await api.machines.setLogin({ clear: b.dataset.pwclear }); notify('ok', 'Password removed', 'New machines get a random password again.'); render(); }));
    host.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Press again to delete'; setTimeout(() => { b.dataset.armed = ''; b.textContent = 'Delete'; }, 4000); return; }
      const r = await api.machines.destroy(b.dataset.del);
      notify(r.ok ? 'ok' : 'bad', r.ok ? 'Download machine deleted' : 'Could not delete', r.note || r.error || 'Finished files were copied out first.');
      render();
    }));
    host.querySelectorAll('[data-vpnsign]').forEach((b) => (b.onclick = async () => {
      const r = await api.machines.vpnSignin(b.dataset.vpnsign);
      if (!r.ok) return notify('bad', 'NordVPN sign-in', r.error);
      if (r.already) return notify('ok', 'Already signed in to NordVPN', 'Connecting now.');
      notify('info', 'Sign in to NordVPN in your browser', r.autoCatch ? 'When you press Continue, the sign-in comes back here by itself.' : 'After signing in, right-click Continue, copy the link and paste it on the download machine card.');
      render();
    }));
    host.querySelectorAll('[data-vpncb]').forEach((b) => (b.onclick = async () => {
      const r = await api.machines.vpnCallback({ id: b.dataset.vpncb, callback: $(`#cb-${b.dataset.vpncb}`).value.trim() });
      notify(r.ok ? 'ok' : 'bad', r.ok ? (r.connected ? 'NordVPN connected' : 'Signed in, connecting') : 'NordVPN sign-in failed', r.error || 'Your download starts as soon as the VPN is on.', { burst: !!r.connected });
      render();
    }));
    host.querySelectorAll('[data-vpntoken]').forEach((b) => (b.onclick = async () => {
      const token = $(`#tk-${b.dataset.vpntoken}`).value.trim();
      if (token.length < 16) return notify('bad', 'That is not an access token', 'Copy the whole token from your Nord Account.');
      await api.machines.setVpn({ token });
      notify('ok', 'Access token saved', 'Signing in every machine that is waiting for NordVPN.');
      render();
    }));
    host.querySelectorAll('[data-power]').forEach((b) => (b.onclick = async () => { await api.machines.power({ id: b.dataset.power, on: b.dataset.on === '1' }); render(); }));
  }
  async function addVpnFile(path) {
    const r = await api.machines.vpnFile(path);
    if (r.canceled) return;
    if (!r.ok) return notify('bad', 'Could not use that OpenVPN file', r.error);
    notify('ok', 'OpenVPN file saved', 'New download machines connect with it. Save your service username and password too.');
    await render(); await renderImages();
  }
  // path: a file dropped on the window; without it the app opens a file dialog.
  async function addIso(path) {
    const pending = api.images.addIso(path);
    if (path) notify('info', 'Adding your ISO', 'A copy is kept with the other system images.');
    const r = await pending;
    if (r.canceled) return;
    if (!r.ok) return notify('bad', 'Could not add the ISO', r.error);
    await api.machines.setOptions({ provider: 'virtualbox', iso: r.id });
    notify('ok', r.already ? 'That ISO was already added' : 'ISO added', 'New download machines are installed from it.');
    await render(); await renderImages();
  }
  const bytes = (n) =>{ n = +n || 0; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return `${n.toFixed(i > 1 ? 1 : 0)} ${u[i]}`; };
  async function renderImages() {
    const box = $('#mc-images');
    if (!box || !api.images) return;
    const [s, list] = await Promise.all([api.settings.get(), api.images.list()]);
    const o = s.machines;
    const pvMap = { virtualbox: 'virtualbox', vmware: 'vmware_desktop', hyperv: 'hyperv' };
    const relevant = list.filter((i) => i.kind === 'file' || i.provider === pvMap[o.provider] || (i.kind === 'iso' && o.provider === 'virtualbox') || i.cached || i.job);
    morph(box, `<h2>System images</h2><p>Download machines start from images that are downloaded once, checked, and kept on this computer.</p>
      <div class="setting"><span class="lbl">Download images automatically</span><p class="help">Fetches the image for your chosen system and provider in the background, before your first download needs it.</p><div class="ctl">${sw('mc-prefetch', o.prefetch !== false, 'Download images automatically')}</div></div>
      ${relevant.map((i) => {
        const j = i.job;
        const dur = (sec) => (sec == null ? '…' : sec < 60 ? `${sec}s` : sec < 3600 ? `${Math.floor(sec / 60)}m ${sec % 60}s` : `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`);
        const busy = j && ['downloading', 'verifying'].includes(j.state);
        const st = j && j.state !== 'done' ? (j.state === 'failed' ? `<span style="color:var(--err)">${esc(j.error || 'Failed')}</span>` : `${j.state === 'verifying' ? 'Checking' : esc(j.verb || 'Downloading')} ${j.pct ?? 0}%`) : i.cached ? `Cached${i.size ? ` · ${bytes(i.size)}` : ''}${i.at ? ` · ${new Date(i.at).toLocaleDateString()}` : ''}${j?.detail ? ` · ${esc(j.detail)}` : ''}` : (i.kind === 'box' && !i.available ? 'Needs Vagrant (installed automatically with the provider)' : 'Not downloaded yet');
        const details = busy ? `<dl class="kv dl-details">
          ${j.total ? `<dt>${j.verb ? 'Copied' : 'Downloaded'}</dt><dd>${bytes(j.bytes)} of ${bytes(j.total)}</dd><dt>Remaining</dt><dd>${bytes(Math.max(0, j.total - j.bytes))}</dd>` : ''}
          ${j.speed != null ? `<dt>Speed</dt><dd>${bytes(j.speed)}/s now · ${bytes(j.avgSpeed || 0)}/s average</dd>` : j.rateText ? `<dt>Speed</dt><dd>${esc(j.rateText)}</dd>` : ''}
          ${j.eta != null ? `<dt>Time left</dt><dd>${dur(j.eta)}</dd>` : j.etaText ? `<dt>Time left</dt><dd>${esc(j.etaText)}</dd>` : ''}
          ${j.elapsed != null ? `<dt>Elapsed</dt><dd>${dur(j.elapsed)}</dd>` : ''}
          ${j.resumedFrom ? `<dt>Resumed</dt><dd>from ${bytes(j.resumedFrom)}</dd>` : ''}
          ${j.source ? `<dt>From</dt><dd>${esc(j.source)}</dd>` : ''}
          ${j.detail ? `<dt>Step</dt><dd>${esc(j.detail)}</dd>` : ''}</dl>` : '';
        return `<div class="item" data-key="${esc(i.id)}" style="display:flex;gap:12px;align-items:center;margin-bottom:6px"><span style="flex:1;min-width:0"><b>${esc(i.name)}</b><br><small style="color:var(--muted)">${st}</small>${busy ? `<div class="bar active" style="margin-top:6px" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${j.pct || 0}"><i style="width:${j.pct || 0}%"></i></div>${details}` : ''}</span>
          ${i.cached ? `<button class="btn" data-imgdel="${esc(i.id)}">Delete</button>` : i.custom ? '' : `<button class="btn" data-imgget="${esc(i.id)}" ${j && ['downloading', 'verifying'].includes(j.state) ? 'disabled' : ''}>Download now</button>`}</div>`;
      }).join('')}`);
    $('#mc-prefetch').onclick = async () => { const b = $('#mc-prefetch'); const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); await api.images.prefetch(v); };
    box.querySelectorAll('[data-imgget]').forEach((b) => (b.onclick = () => {
      const i = relevant.find((x) => x.id === b.dataset.imgget);
      api.images.download(i.kind === 'file' ? { provider: 'multipass' } : i.kind === 'iso' ? { iso: i.id } : { os: i.os, provider: i.provider });
      setTimeout(renderImages, 300);
    }));
    box.querySelectorAll('[data-imgdel]').forEach((b) => (b.onclick = async () => {
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Press again'; setTimeout(() => { b.dataset.armed = ''; b.textContent = 'Delete'; }, 4000); return; }
      const r = await api.images.remove(b.dataset.imgdel);
      if (r && !r.ok) notify('bad', 'Could not delete the image', r.error);
      await render(); await renderImages();
    }));
  }
  // Progress arrives many times a second while images download and machines are set up.
  const imageEvent = throttled(renderImages);
  const machineEvent = throttled(render);
  // Opening the page looks for the tools again: one may have been installed since.
  return { render: async () => { tools = null; await render(); await renderImages(); }, imageEvent, machineEvent, addIso, addVpnFile };
}
