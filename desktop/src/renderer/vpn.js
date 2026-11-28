// NordVPN settings card (hosted forms): GUI-assisted sign-in, full
// configuration, kill switches, and the transfers banner.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const info = (t) => `<button class="info" type="button" aria-label="About this setting" title="${esc(t)}" data-info="${esc(t)}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16v-5m0-3h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18"/></svg></button>`;
const sw = (id, on, label) => `<button class="switch" role="switch" id="${id}" aria-checked="${!!on}" aria-label="${esc(label)}"></button>`;
const onOff = (v) => /enabled|on|true/i.test(String(v || ''));

let signInMode = 'browser';
// Two-key confirmation: the first press arms the button, the second press within 4 s acts.
function confirmTwice(btn) {
  if (btn.dataset.armed === '1') { btn.dataset.armed = ''; return true; }
  btn.dataset.armed = '1';
  const old = btn.textContent;
  btn.textContent = 'Press again to confirm';
  setTimeout(() => { btn.dataset.armed = ''; btn.textContent = old; }, 4000);
  return false;
}
let cache = { countries: null, groups: null, cities: {} };

export async function renderVpnCard(host, api, notify, rerender) {
  const st = await api.vpn.status();
  const card = document.createElement('div');
  card.className = 'card';
  card.id = 'set-vpn';
  if (!st.available) {
    card.innerHTML = `<h2>VPN</h2><p>NordVPN with a kill switch is included when this server is started with the VPN option (host.bat --vpn, or the deployer's "Behind NordVPN" switch). Nothing to configure here until then.</p>`;
    host.appendChild(card);
    return;
  }
  const set = st.settings || {};
  const hero = `<div class="vpn-hero ${st.connected ? 'on' : st.loggedIn ? 'off' : 'out'}">
    <span class="shield" aria-hidden="true"><svg class="i" viewBox="0 0 24 24"><path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z"/>${st.connected ? '<path d="m8.5 12 2.5 2.5 4.5-5"/>' : '<path d="M12 8v5m0 3h.01"/>'}</svg></span>
    <div><div class="big" style="font-size:30px">${st.connected ? 'Protected' : st.loggedIn ? 'Not connected' : 'Sign in to NordVPN'}</div>
    <div style="color:var(--muted)">${st.connected ? `${esc(st.server)} · ${esc([st.country, st.city].filter(Boolean).join(' · '))} · IP ${esc(st.ip)} · ${esc(st.technology)} · up ${esc(st.uptime)}` : esc(st.state)}</div>
    ${st.autoPaused ? `<div style="color:var(--err);font-weight:600">${st.autoPaused} torrents paused by the kill switch</div>` : ''}</div>
    <div class="acts" style="margin-left:auto;display:flex;gap:8px">${st.loggedIn ? (st.connected ? '<button class="btn" id="vpn-disconnect">Disconnect</button>' : '<button class="btn primary" id="vpn-connect">Connect</button>') : ''}</div></div>`;

  let body = '';
  if (!st.loggedIn) {
    body = `<div class="seg" role="tablist" style="margin:16px 0"><button data-mode="browser" aria-pressed="${signInMode === 'browser'}">Sign in with browser</button><button data-mode="token" aria-pressed="${signInMode === 'token'}">Use an access token</button></div>
    ${signInMode === 'browser' ? `<ol class="vpn-steps"><li><b>Open the NordVPN sign-in page.</b> It opens in a new tab.<div class="row2"><button class="btn primary" id="vpn-open-login">Sign in with NordVPN</button></div></li>
      <li><b>Copy the Continue link.</b> After you sign in, NordVPN shows a Continue button. Right-click it and choose Copy link. The link starts with <span class="mono">nordvpn://login?</span></li>
      <li><b>Paste it here.</b><div class="row2"><label class="sr-only" for="vpn-callback">Continue link</label><input class="field" id="vpn-callback" placeholder="nordvpn://login?..." autocomplete="off" spellcheck="false"><button class="btn primary" id="vpn-finish" disabled>Finish sign-in</button></div><p class="help" id="vpn-cb-msg"></p></li></ol>`
    : `<div class="row2"><label class="sr-only" for="vpn-token">Access token</label><input class="field" id="vpn-token" type="password" placeholder="NordVPN access token" autocomplete="off"><button class="btn primary" id="vpn-token-save">Sign in</button></div><p class="help">Create one in your Nord Account under NordVPN › Access token. It is sent once to the VPN container and never shown or logged.</p>`}`;
  } else {
    if (!cache.countries) [cache.countries, cache.groups] = await Promise.all([api.vpn.countries().then((r) => r.items || []), api.vpn.groups().then((r) => r.items || [])]);
    const tech = (set.technology || 'NORDLYNX').toUpperCase();
    const row = (label, help, ctl, tip) => `<div class="setting"><span class="lbl">${label} ${tip ? info(tip) : ''}</span><p class="help">${help}</p><div class="ctl">${ctl}</div></div>`;
    body = `
    ${row('Server location', 'Pick a country and city, or leave both on Fastest.', `<select class="field" id="vpn-country" aria-label="Country" style="min-width:180px"><option value="">Fastest</option>${cache.countries.map((c) => `<option>${esc(c)}</option>`).join('')}</select><select class="field" id="vpn-city" aria-label="City" style="min-width:160px"><option value="">Any city</option></select>`, 'NordVPN connects to the best server in the place you choose.')}
    ${row('Server group', 'P2P servers are made for torrents.', `<select class="field" id="vpn-group" aria-label="Server group" style="min-width:200px">${['', ...cache.groups].map((g) => `<option value="${esc(g)}" ${g === 'P2P' ? 'selected' : ''}>${g ? esc(g.replace(/_/g, ' ')) : 'Any'}</option>`).join('')}</select><button class="btn primary" id="vpn-connect2">Connect here</button>`, 'Groups limit the servers to a kind, like P2P or Double VPN.')}
    ${row('Technology', 'NordLynx is fastest. OpenVPN works on more networks.', `<div class="seg" data-vpnset="technology">${['NORDLYNX', 'OPENVPN'].map((v) => `<button data-v="${v}" aria-pressed="${tech === v}">${v === 'NORDLYNX' ? 'NordLynx' : 'OpenVPN'}</button>`).join('')}</div>`, 'Changes take effect on the next connect.')}
    ${tech === 'OPENVPN' ? row('Protocol', 'UDP is faster, TCP gets through strict firewalls.', `<div class="seg" data-vpnset="protocol">${['UDP', 'TCP'].map((v) => `<button data-v="${v}" aria-pressed="${String(set.protocol || 'UDP').toUpperCase() === v}">${v}</button>`).join('')}</div>`) : ''}
    ${row('Kill switch', 'Blocks all internet traffic from this server if the VPN drops.', sw('vpn-ks', onOff(set.kill_switch), 'Kill switch'), 'Enforced by NordVPN with firewall rules. Your LAN stays reachable.')}
    ${row('App kill switch', 'Pauses every torrent while the VPN is down and resumes them when it is back.', sw('vpn-appks', st.appKillSwitch, 'App kill switch'), 'A second safety net on top of the NordVPN kill switch.')}
    ${row('Threat Protection Lite', 'Blocks known malicious and ad domains through DNS.', sw('vpn-tpl', onOff(set.threat_protection_lite), 'Threat Protection Lite'))}
    ${tech === 'OPENVPN' ? row('Obfuscate', 'Hides that you use a VPN. OpenVPN only.', sw('vpn-obf', onOff(set.obfuscate), 'Obfuscate')) : ''}
    ${row('Auto-connect', 'Connects automatically when the server starts.', sw('vpn-auto', onOff(set.auto_connect), 'Auto-connect'))}
    ${row('Custom DNS', 'Up to three addresses separated by spaces. Empty uses NordVPN DNS.', `<input class="field" id="vpn-dns" placeholder="103.86.96.100" value="${esc(/disabled/i.test(set.dns || '') ? '' : set.dns || '')}"><button class="btn" id="vpn-dns-save">Apply</button>`)}
    ${row('LAN access', 'Subnets that bypass the VPN so the web UI and FTP stay reachable at home.', `<input class="field" id="vpn-subnet" placeholder="192.168.1.0/24"><button class="btn" id="vpn-subnet-add">Allow</button>`, 'Private ranges are allowed by default.')}
    ${row('Post-quantum encryption', 'Quantum-resistant key exchange. NordLynx only.', sw('vpn-pq', onOff(set.post_quantum_vpn || set['post-quantum_vpn'] || set.post_quantum), 'Post-quantum encryption'))}
    ${row('Virtual locations', 'Allow servers that are physically elsewhere but give an IP in your chosen country.', sw('vpn-vl', onOff(set.virtual_location), 'Virtual locations'))}
    ${row('LAN discovery', 'Lets devices on your home network find this server while the VPN is on.', sw('vpn-lan', onOff(set.lan_discovery), 'LAN discovery'))}
    ${row('Meshnet', 'Reach this server privately from your other NordVPN devices, anywhere.', `${sw('vpn-mesh', onOff(set.meshnet), 'Meshnet')}<button class="btn" id="vpn-mesh-peers">Peers</button>`, 'Meshnet peers can reach the web UI and FTP through NordVPN without opening ports.')}
    ${row('Firewall', 'NordVPN manages firewall rules. Needed for the kill switch.', sw('vpn-fw', onOff(set.firewall), 'Firewall'))}
    ${row('Routing', 'Send traffic through the VPN routes. Turn off only for troubleshooting.', sw('vpn-route', onOff(set.routing ?? 'enabled'), 'Routing'))}
    ${row('IPv6', 'Tunnel IPv6 too. Off is safest unless your network needs it.', sw('vpn-ipv6', onOff(set.ipv6), 'IPv6'))}
    ${row('Notifications', 'NordVPN connection notices.', sw('vpn-notify', onOff(set.notify), 'Notifications'))}
    ${row('Allow a port', 'Lets a port bypass the VPN, for example the FTP port when harvesting from outside the LAN.', `<input class="field" id="vpn-port" type="number" min="1" max="65535" style="min-width:110px" placeholder="2121"><div class="seg" id="vpn-port-proto"><button data-v="" aria-pressed="true">Both</button><button data-v="TCP" aria-pressed="false">TCP</button><button data-v="UDP" aria-pressed="false">UDP</button></div><button class="btn" id="vpn-port-add">Allow</button>`)}
    ${row('Allow-list now', esc([set.allowlisted_subnets, set.allowlisted_ports].filter(Boolean).join(' · ') || 'Private LAN ranges'), '')}
    ${row('Reset', 'Puts every NordVPN setting back to its default. The kill switch is turned back on right after.', '<button class="btn" id="vpn-defaults">Reset to defaults</button>')}
    <div id="vpn-rotation"></div>
    ${row('Account', esc(st.account || 'Signed in') + (st.expires ? ` · ${esc(st.expires)}` : ''), '<button class="btn danger" id="vpn-logout">Sign out</button>')}`;
  }
  card.innerHTML = `<h2>VPN</h2><p>NordVPN protects every torrent connection from this server.</p>${hero}${body}`;
  host.appendChild(card);

  const $ = (s) => card.querySelector(s);
  if ($('#vpn-rotation')) { const { renderRotation } = await import('./rotation.js'); await renderRotation($('#vpn-rotation'), { api, notify, keys: ['local'] }); }
  const after = (r, okMsg) => { notify(r?.ok ? 'ok' : 'bad', r?.ok ? okMsg : 'NordVPN', r?.ok ? (r.message || '') : (r?.error || r?.message || 'It did not work.')); cache.countries = null; rerender(); };
  card.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { signInMode = b.dataset.mode; rerender(); }));
  $('#vpn-open-login') && ($('#vpn-open-login').onclick = async () => {
    const r = await api.vpn.loginUrl();
    if (r.ok) { window.open(r.url, '_blank', 'noopener'); notify('info', 'NordVPN sign-in opened', 'Finish in the new tab, then copy the Continue link.'); $('#vpn-callback').focus(); }
    else notify('bad', 'Could not start sign-in', r.error);
  });
  $('#vpn-callback') && ($('#vpn-callback').oninput = (e) => {
    const ok = /^nordvpn:\/\/login\?\S{10,}$/.test(e.target.value.trim());
    $('#vpn-finish').disabled = !ok;
    $('#vpn-cb-msg').textContent = e.target.value && !ok ? 'That is not the Continue link yet. It starts with nordvpn://login?' : '';
  });
  $('#vpn-finish') && ($('#vpn-finish').onclick = async () => after(await api.vpn.loginCallback({ callback: $('#vpn-callback').value.trim() }), 'Signed in to NordVPN'));
  $('#vpn-token-save') && ($('#vpn-token-save').onclick = async () => { const t = $('#vpn-token').value.trim(); $('#vpn-token').value = ''; after(await api.vpn.loginToken({ token: t }), 'Signed in to NordVPN'); });
  const connect = async () => {
    const target = [$('#vpn-country')?.value, $('#vpn-city')?.value].filter(Boolean);
    notify('info', 'Connecting…', target.join(' ') || 'Fastest server');
    after(await api.vpn.connect({ target, group: $('#vpn-group')?.value || 'P2P' }), 'VPN connected');
  };
  $('#vpn-connect') && ($('#vpn-connect').onclick = connect);
  $('#vpn-connect2') && ($('#vpn-connect2').onclick = connect);
  $('#vpn-disconnect') && ($('#vpn-disconnect').onclick = async () => after(await api.vpn.disconnect(), 'VPN disconnected'));
  $('#vpn-logout') && ($('#vpn-logout').onclick = async () => after(await api.vpn.logout(), 'Signed out of NordVPN'));
  $('#vpn-country') && ($('#vpn-country').onchange = async (e) => {
    const c = e.target.value;
    const items = c ? (cache.cities[c] ||= (await api.vpn.cities({ country: c })).items || []) : [];
    $('#vpn-city').innerHTML = '<option value="">Any city</option>' + items.map((x) => `<option>${esc(x)}</option>`).join('');
  });
  card.querySelectorAll('[data-vpnset]').forEach((g) => (g.onclick = async (e) => { const b = e.target.closest('[data-v]'); if (b) after(await api.vpn.set({ key: g.dataset.vpnset, value: b.dataset.v }), 'Setting saved'); }));
  const tog = (id, key) => { const b = $(id); if (b) b.onclick = async () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); after(await api.vpn.set({ key, value: v ? 'on' : 'off' }), 'Setting saved'); }; };
  tog('#vpn-pq', 'post-quantum'); tog('#vpn-vl', 'virtual-location'); tog('#vpn-lan', 'lan-discovery'); tog('#vpn-mesh', 'meshnet'); tog('#vpn-fw', 'firewall'); tog('#vpn-route', 'routing'); tog('#vpn-ipv6', 'ipv6'); tog('#vpn-notify', 'notify');
  $('#vpn-port-proto') && ($('#vpn-port-proto').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) $('#vpn-port-proto').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); });
  $('#vpn-port-add') && ($('#vpn-port-add').onclick = async () => after(await api.vpn.allowlistPort({ port: $('#vpn-port').value, protocol: $('#vpn-port-proto [aria-pressed="true"]').dataset.v }), 'Port allowed'));
  $('#vpn-defaults') && ($('#vpn-defaults').onclick = async () => { if (!confirmTwice($('#vpn-defaults'))) return; const r = await api.vpn.defaults(); await api.vpn.set({ key: 'killswitch', value: 'on' }); after(r, 'NordVPN settings reset'); });
  $('#vpn-mesh-peers') && ($('#vpn-mesh-peers').onclick = async () => { const r = await api.vpn.meshnetPeers(); notify(r.ok ? 'info' : 'bad', 'Meshnet peers', r.ok ? (r.text || 'No peers yet.') : (r.error || r.text || 'Meshnet is off.')); });
  tog('#vpn-ks', 'killswitch'); tog('#vpn-tpl', 'threatprotectionlite'); tog('#vpn-obf', 'obfuscate'); tog('#vpn-auto', 'autoconnect');
  $('#vpn-appks') && ($('#vpn-appks').onclick = async () => { const b = $('#vpn-appks'); const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); await api.vpn.appKillswitch(v); notify('ok', v ? 'App kill switch on' : 'App kill switch off', ''); });
  $('#vpn-dns-save') && ($('#vpn-dns-save').onclick = async () => after(await api.vpn.set({ key: 'dns', value: $('#vpn-dns').value }), 'DNS saved'));
  $('#vpn-subnet-add') && ($('#vpn-subnet-add').onclick = async () => after(await api.vpn.allowlist({ subnet: $('#vpn-subnet').value.trim() }), 'Subnet allowed'));
}

export async function updateVpnBanner(api) {
  const el = document.getElementById('vpn-banner');
  if (!el || !api.vpn) return;
  const st = await api.vpn.status().catch(() => null);
  if (!st?.available) { el.hidden = true; return; }
  el.hidden = false;
  el.className = `vpn-banner ${st.connected ? 'ok' : 'bad'}`;
  el.innerHTML = st.connected
    ? `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg><span>VPN on · ${esc(st.country || '')} ${esc(st.city || '')} · ${esc(st.ip || '')}</span>`
    : `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z"/><path d="M12 8v5m0 3h.01"/></svg><span><b>${st.loggedIn ? 'VPN is down' : 'VPN not signed in'}</b> — kill switch is blocking traffic${st.autoPaused ? `, ${st.autoPaused} torrents paused` : ''}.</span><button class="btn" data-go-vpn>${st.loggedIn ? 'Reconnect' : 'Sign in'}</button>`;
}
