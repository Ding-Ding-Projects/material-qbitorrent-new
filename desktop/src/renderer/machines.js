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
      <h2 style="font-size:34px;margin-top:8px">Keep torrents off your computer</h2>
      <p style="max-width:640px">Every torrent can run inside its own throwaway Ubuntu or Windows download machine, or share one you keep. Your computer only ever receives the finished files, copied into <b>${esc(s.savePath)}</b>. Everything is set up for you, NordVPN included if you want it.</p>
      <div class="acts" style="display:flex;gap:10px;flex-wrap:wrap">${using ? '<button class="btn" id="mc-off">Turn off</button>' : '<button class="btn primary" id="mc-on" style="height:52px;padding:0 26px">Use download machines</button>'}<button class="btn" id="mc-new">Create a download machine now</button></div></div>
    </section>
    <div class="card"><h2>How download machines are used</h2><p>Changes apply to the next torrent you add.</p>
      <div class="setting"><span class="lbl">One machine or many</span><p class="help">One per download keeps every torrent apart. One shared download machine is faster for many small downloads.</p><div class="ctl">${seg('mc-mode', o.mode, [['per-download', 'One per download'], ['shared', 'One shared download machine']])}</div></div>
      <div class="setting"><span class="lbl">System</span><p class="help">The operating system inside the download machine.</p><div class="ctl">${seg('mc-os', o.os, [['ubuntu', 'Ubuntu'], ['windows', 'Windows 11', o.provider === 'multipass' ? 'Multipass makes Ubuntu download machines' : '']])}</div></div>
      <div class="setting"><span class="lbl">After the download</span><p class="help">Disposable download machines delete themselves once the files are copied out.</p><div class="ctl">${seg('mc-keep', o.disposable ? 'dispose' : 'keep', [['dispose', 'Delete it'], ['keep', 'Keep it', o.provider === 'sandbox' ? 'Windows Sandbox is always wiped' : '']])}</div></div>
      <div class="setting"><span class="lbl">NordVPN inside the download machine</span><p class="help">Installs NordVPN, connects to a P2P server and turns on its kill switch.</p><div class="ctl">${sw('mc-vpn', o.nordvpn, 'NordVPN inside the download machine')}</div></div>
    </div>
    <div class="card"><h2>Download machine provider</h2><p>Missing tools are installed for you where your system allows it.</p>
      <div class="providers">${PROVIDERS.map(([id, name, help]) => `<button class="engine-card prov" data-p="${id}" aria-pressed="${o.provider === id}" ${avail(id) ? '' : 'aria-disabled="true"'}><b>${name}</b><span>${help}</span><small class="${missing(id) ? (avail(id) ? 'warn' : 'bad') : 'ok'}">${missing(id) ? (avail(id) ? 'Installs automatically' : id === 'vmware' ? 'Needs VMware Workstation or Fusion' : id === 'hyperv' ? 'Needs Hyper-V turned on' : id === 'sandbox' ? 'Needs Windows Sandbox turned on' : 'Not available here') : 'Ready'}</small></button>`).join('')}</div>
    </div>
    <div class="card" id="mc-images"></div>
    <div class="card" ${o.nordvpn ? '' : 'hidden'}><h2>NordVPN details</h2><p>Saved encrypted on this computer and only sent into your own download machines.</p>
      <div class="setting"><label for="mc-token">Access token (Ubuntu download machines)</label><p class="help">${s.machineVpn.hasToken ? 'Saved. Type to replace it.' : 'Nord Account › NordVPN › Access token.'}</p><div class="ctl"><input class="field" id="mc-token" type="password" autocomplete="off"></div></div>
      <div class="setting"><label for="mc-suser">Service credentials (Windows download machines)</label><p class="help">${s.machineVpn.hasService ? 'Saved. Type to replace them.' : 'Nord Account › NordVPN › Manual setup › Service credentials.'}</p><div class="ctl"><input class="field" id="mc-suser" placeholder="Username" autocomplete="off" style="min-width:160px"><input class="field" id="mc-spass" type="password" placeholder="Password" autocomplete="off" style="min-width:160px"></div></div>
      <div id="mc-rotation"></div>
      <div class="setting"><label for="mc-country">Country (optional)</label><p class="help">Leave empty for the fastest P2P server.</p><div class="ctl"><input class="field" id="mc-country" value="${esc(s.machineVpn.country)}" placeholder="Canada"><button class="btn primary" id="mc-vpn-save">Save</button></div></div>
    </div>
    <div class="card"><h2>Your download machines</h2>
      ${list.length ? `<div class="machines">${list.map((m) => `<article class="machine ${esc(m.state)}" aria-label="${esc(m.name)}">
        <header><span class="os ${m.os}" aria-hidden="true">${m.os === 'windows' ? '<svg class="i" viewBox="0 0 24 24"><path d="M3 5l8-1v8H3zM13 4l8-1v9h-8zM3 13h8v7l-8-1zM13 13h8v8l-8-1z"/></svg>' : '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="5" r="1.6"/><circle cx="5.8" cy="15.5" r="1.6"/><circle cx="18.2" cy="15.5" r="1.6"/></svg>'}</span>
          <div style="flex:1;min-width:0"><b>${esc(m.name)}</b><small>${esc(m.provider)} · ${m.disposable ? 'disposable' : 'kept'}${m.nordvpn ? ' · NordVPN' : ''} · ${m.purpose === 'per-download' ? 'one download' : 'shared'}</small></div>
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
        </div>` : ''}
        <footer>${m.provider !== 'sandbox' && m.state === 'ready' ? `<button class="btn" data-power="${esc(m.id)}" data-on="0">Stop</button>` : ''}${m.state === 'stopped' ? `<button class="btn" data-power="${esc(m.id)}" data-on="1">Start</button>` : ''}<button class="btn danger" data-del="${esc(m.id)}">Delete</button></footer>
      </article>`).join('')}</div>` : '<div class="empty"><div><h2 style="font-size:20px">No download machines yet</h2><p>Add a torrent with download machines on, or create one now.</p></div></div>'}
    </div>`;

    if ($('#mc-rotation')) { const { renderRotation } = await import('./rotation.js'); await renderRotation($('#mc-rotation'), { api, notify, keys: ['*', ...list.filter((m) => m.nordvpn && m.state === 'ready').map((m) => m.id)], title: 'Change server in each machine automatically' }); }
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
    $('#mc-on') && ($('#mc-on').onclick = async () => { await api.machines.use(); notify('ok', 'Download machines are on', 'New torrents run inside download machines.', { burst: true }); render(); });
    $('#mc-off') && ($('#mc-off').onclick = async () => { await api.settings.set({ engine: 'builtin' }); notify('ok', 'Download machines are off', 'New torrents use the built-in engine.'); render(); });
    $('#mc-new').onclick = async () => {
      const r = await api.machines.create({ os: o.os, provider: o.provider, disposable: o.disposable, nordvpn: o.nordvpn });
      notify(r.ok ? 'ok' : 'bad', r.ok ? 'Creating a download machine' : 'Could not create a download machine', r.error || 'It sets itself up; follow along here.');
      render();
    };
    $('#mc-vpn-save') && ($('#mc-vpn-save').onclick = async () => {
      await api.machines.setVpn({ token: $('#mc-token').value, serviceUser: $('#mc-suser').value, servicePass: $('#mc-spass').value, country: $('#mc-country').value });
      notify('ok', 'NordVPN details saved', 'New download machines connect automatically.');
      render();
    });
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
    host.querySelectorAll('[data-power]').forEach((b) => (b.onclick = async () => { await api.machines.power({ id: b.dataset.power, on: b.dataset.on === '1' }); render(); }));
  }
  const bytes = (n) => { n = +n || 0; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return `${n.toFixed(i > 1 ? 1 : 0)} ${u[i]}`; };
  async function renderImages() {
    const box = $('#mc-images');
    if (!box || !api.images) return;
    const [s, list] = await Promise.all([api.settings.get(), api.images.list()]);
    const o = s.machines;
    const pvMap = { virtualbox: 'virtualbox', vmware: 'vmware_desktop', hyperv: 'hyperv' };
    const relevant = list.filter((i) => i.kind === 'file' || i.provider === pvMap[o.provider] || i.cached || i.job);
    box.innerHTML = `<h2>System images</h2><p>Download machines start from images that are downloaded once, checked, and kept on this computer.</p>
      <div class="setting"><span class="lbl">Download images automatically</span><p class="help">Fetches the image for your chosen system and provider in the background, before your first download needs it.</p><div class="ctl">${sw('mc-prefetch', o.prefetch !== false, 'Download images automatically')}</div></div>
      ${relevant.map((i) => {
        const j = i.job;
        const dur = (sec) => (sec == null ? '…' : sec < 60 ? `${sec}s` : sec < 3600 ? `${Math.floor(sec / 60)}m ${sec % 60}s` : `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`);
        const busy = j && ['downloading', 'verifying'].includes(j.state);
        const st = j && j.state !== 'done' ? (j.state === 'failed' ? `<span style="color:var(--err)">${esc(j.error || 'Failed')}</span>` : `${j.state === 'verifying' ? 'Checking' : 'Downloading'} ${j.pct ?? 0}%`) : i.cached ? `Cached${i.size ? ` · ${bytes(i.size)}` : ''}${i.at ? ` · ${new Date(i.at).toLocaleDateString()}` : ''}${j?.detail ? ` · ${esc(j.detail)}` : ''}` : (i.kind === 'box' && !i.available ? 'Needs Vagrant (installed automatically with the provider)' : 'Not downloaded yet');
        const details = busy ? `<dl class="kv dl-details">
          ${j.total ? `<dt>Downloaded</dt><dd>${bytes(j.bytes)} of ${bytes(j.total)}</dd><dt>Remaining</dt><dd>${bytes(Math.max(0, j.total - j.bytes))}</dd>` : ''}
          ${j.speed != null ? `<dt>Speed</dt><dd>${bytes(j.speed)}/s now · ${bytes(j.avgSpeed || 0)}/s average</dd>` : j.rateText ? `<dt>Speed</dt><dd>${esc(j.rateText)}</dd>` : ''}
          ${j.eta != null ? `<dt>Time left</dt><dd>${dur(j.eta)}</dd>` : j.etaText ? `<dt>Time left</dt><dd>${esc(j.etaText)}</dd>` : ''}
          ${j.elapsed != null ? `<dt>Elapsed</dt><dd>${dur(j.elapsed)}</dd>` : ''}
          ${j.resumedFrom ? `<dt>Resumed</dt><dd>from ${bytes(j.resumedFrom)}</dd>` : ''}
          ${j.source ? `<dt>From</dt><dd>${esc(j.source)}</dd>` : ''}
          ${j.detail ? `<dt>Step</dt><dd>${esc(j.detail)}</dd>` : ''}</dl>` : '';
        return `<div class="item" style="display:flex;gap:12px;align-items:center;margin-bottom:6px"><span style="flex:1;min-width:0"><b>${esc(i.name)}</b><br><small style="color:var(--muted)">${st}</small>${busy ? `<div class="bar active" style="margin-top:6px" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${j.pct || 0}"><i style="width:${j.pct || 0}%"></i></div>${details}` : ''}</span>
          ${i.cached ? `<button class="btn" data-imgdel="${esc(i.id)}">Delete</button>` : `<button class="btn" data-imgget="${esc(i.id)}" ${j && ['downloading', 'verifying'].includes(j.state) ? 'disabled' : ''}>Download now</button>`}</div>`;
      }).join('')}`;
    $('#mc-prefetch').onclick = async () => { const b = $('#mc-prefetch'); const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); await api.images.prefetch(v); };
    box.querySelectorAll('[data-imgget]').forEach((b) => (b.onclick = () => {
      const i = relevant.find((x) => x.id === b.dataset.imgget);
      api.images.download(i.kind === 'file' ? { provider: 'multipass' } : { os: i.os, provider: i.provider });
      setTimeout(renderImages, 300);
    }));
    box.querySelectorAll('[data-imgdel]').forEach((b) => (b.onclick = async () => {
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Press again'; setTimeout(() => { b.dataset.armed = ''; b.textContent = 'Delete'; }, 4000); return; }
      await api.images.remove(b.dataset.imgdel); renderImages();
    }));
  }
  let imgTimer = null;
  function imageEvent() { clearTimeout(imgTimer); imgTimer = setTimeout(renderImages, 400); }
  return { render: async () => { await render(); await renderImages(); }, imageEvent };
}
