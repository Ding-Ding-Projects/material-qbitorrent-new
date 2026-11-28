// Download machines: run torrents inside a separate Ubuntu or Windows machine
// and copy only finished downloads out into the folder the user chose.
//
// Providers:
// - multipass  : Ubuntu with Canonical Multipass (Hyper-V, VirtualBox or QEMU underneath).
// - virtualbox : Ubuntu or Windows 11 with Vagrant + VirtualBox.
// - vmware     : Ubuntu or Windows 11 with Vagrant + VMware Workstation / Fusion.
// - hyperv     : Ubuntu or Windows 11 with Vagrant + Hyper-V.
// - sandbox    : Windows Sandbox (always disposable, wiped when it closes).
// Every download machine can be disposable (deleted after its downloads are copied out)
// or kept. Missing tools are installed automatically where the host allows it
// (winget on Windows, Homebrew on macOS); the OS asks for consent when needed.
//
// Inside the download machine, qbittorrent-nox (Ubuntu) or qBittorrent (Windows) runs
// with its Web UI on, and NordVPN can be installed and connected. The app
// then uses its qBittorrent Web API engine against the download machine. When a torrent
// finishes, qBittorrent copies it into a shared "outbox" folder, and the app
// moves it from there into the chosen download folder.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function run(cmd, args, { input, timeout = 15 * 60_000 } = {}) {
  return new Promise((resolve) => {
    let p;
    try { p = spawn(cmd, args, { windowsHide: true }); } catch (e) { return resolve({ code: -1, out: e.message }); }
    let out = '';
    const t = setTimeout(() => p.kill(), timeout);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out: e.message }); });
    p.on('close', (code) => { clearTimeout(t); resolve({ code, out }); });
    if (input) { p.stdin.write(input); p.stdin.end(); }
  });
}
const exists = async (p) => !!(await fs.stat(p).catch(() => null));

/** qBittorrent Web UI password hash (PBKDF2-SHA512, 100000 iterations). */
export function qbtPasswordHash(password, salt = crypto.randomBytes(16)) {
  const key = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512');
  return `@ByteArray(${salt.toString('base64')}:${key.toString('base64')})`;
}

export function qbtConfig({ username, password, savePath, outboxCmd, port = 8080 }) {
  return `[LegalNotice]
Accepted=true

[BitTorrent]
Session\\DefaultSavePath=${savePath}
Session\\TempPathEnabled=false

[AutoRun]
enabled=true
program=${outboxCmd}

[Preferences]
WebUI\\Enabled=true
WebUI\\Address=*
WebUI\\Port=${port}
WebUI\\Username=${username}
WebUI\\Password_PBKDF2="${qbtPasswordHash(password)}"
WebUI\\LocalHostAuth=false
WebUI\\CSRFProtection=false
WebUI\\HostHeaderValidation=false
Downloads\\SavePath=${savePath}
`;
}

export function ubuntuProvision({ conf, nordvpn, token, country, hostSubnet }) {
  // Plain shell provisioning used for Vagrant download machines (same result as cloud-init).
  const q = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;
  return `#!/bin/sh
set -e
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq && apt-get install -y -qq qbittorrent-nox curl ca-certificates rsync >/dev/null
mkdir -p /srv/downloads /home/vagrant/.config/qBittorrent
cat > /home/vagrant/.config/qBittorrent/qBittorrent.conf <<'CONF'
${conf.replace(/\/outbox\//g, '/outbox/')}CONF
chown -R vagrant:vagrant /srv/downloads /home/vagrant/.config
cat > /etc/systemd/system/qbittorrent-nox.service <<'UNIT'
[Unit]
Description=qBittorrent-nox
After=network-online.target
[Service]
User=vagrant
ExecStart=/usr/bin/qbittorrent-nox
Restart=on-failure
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload && systemctl enable --now qbittorrent-nox
${nordvpn ? `curl -fsSL https://downloads.nordcdn.com/apps/linux/install.sh -o /tmp/nordvpn-install.sh && sh /tmp/nordvpn-install.sh -n
for n in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 ${hostSubnet || ''}; do nordvpn allowlist add subnet $n >/dev/null 2>&1 || true; done
nordvpn set killswitch on >/dev/null 2>&1 || true
${token ? `nordvpn login --token ${q(token)} >/dev/null 2>&1 && nordvpn connect --group P2P ${country ? q(country) : ''} || echo "NordVPN sign-in failed"` : ''}
` : ''}touch /var/lib/mqb-ready
`;
}

export function ubuntuCloudInit({ conf, nordvpn, token, country }) {
  const indent = (s) => s.split('\n').map((l) => `      ${l}`).join('\n');
  return `#cloud-config
package_update: true
packages: [qbittorrent-nox, curl, ca-certificates, rsync]
write_files:
  - path: /home/ubuntu/.config/qBittorrent/qBittorrent.conf
    owner: ubuntu:ubuntu
    defer: true
    permissions: '0600'
    content: |
${indent(conf)}
  - path: /etc/systemd/system/qbittorrent-nox.service
    content: |
      [Unit]
      Description=qBittorrent-nox
      After=network-online.target
      [Service]
      User=ubuntu
      ExecStart=/usr/bin/qbittorrent-nox
      Restart=on-failure
      [Install]
      WantedBy=multi-user.target
runcmd:
  - mkdir -p /srv/downloads /outbox && chown ubuntu:ubuntu /srv/downloads /outbox
  - chown -R ubuntu:ubuntu /home/ubuntu/.config
  - systemctl daemon-reload && systemctl enable --now qbittorrent-nox
${nordvpn ? `  - sh -c 'curl -fsSL https://downloads.nordcdn.com/apps/linux/install.sh -o /tmp/nordvpn-install.sh && sh /tmp/nordvpn-install.sh -n'
  - usermod -aG nordvpn ubuntu || true
  - sh -c 'for n in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16; do nordvpn allowlist add subnet $n; done; nordvpn set killswitch on' || true
${token ? `  - sh -c 'nordvpn login --token ${token} && nordvpn connect --group P2P ${country || ''}' || true
` : ''}` : ''}  - touch /var/lib/mqb-ready
`;
}

// Fully automatic NordVPN for Windows download machines: OpenVPN with NordVPN service
// credentials, the recommended P2P server, and a firewall kill switch that only
// allows the VPN, the LAN and the host.
export function windowsVpnScript({ user, pass, country }) {
  const esc = (v) => String(v).replace(/'/g, "''");
  return `$ov = Join-Path $env:TEMP 'openvpn.msi'
Invoke-WebRequest -UseBasicParsing -Uri 'https://swupdate.openvpn.org/community/releases/OpenVPN-2.6.12-I001-amd64.msi' -OutFile $ov
Start-Process msiexec.exe -ArgumentList '/i', $ov, '/quiet', '/norestart', 'ADDLOCAL=OpenVPN.Service,OpenVPN,Drivers.TAPWindows6,Drivers.Wintun' -Wait
$filter = 'filters[servers_groups][identifier]=legacy_p2p&limit=1'
${country ? `$c = (Invoke-RestMethod 'https://api.nordvpn.com/v1/servers/countries') | Where-Object { $_.name -eq '${esc(country)}' -or $_.code -eq '${esc(country)}' } | Select-Object -First 1
if ($c) { $filter = "filters[country_id]=$($c.id)&" + $filter }
` : ''}$srv = (Invoke-RestMethod "https://api.nordvpn.com/v1/servers/recommendations?$filter")[0].hostname
$cfgDir = 'C:\Program Files\OpenVPN\config-auto'
New-Item -ItemType Directory -Force -Path $cfgDir | Out-Null
Invoke-WebRequest -UseBasicParsing -Uri "https://downloads.nordcdn.com/configs/files/ovpn_udp/servers/$srv.udp.ovpn" -OutFile "$cfgDir\nord.ovpn"
Set-Content -Path "$cfgDir\nord.auth" -Value @('${esc(user)}', '${esc(pass)}')
(Get-Content "$cfgDir\nord.ovpn") -replace '^auth-user-pass.*$', 'auth-user-pass nord.auth' | Set-Content "$cfgDir\nord.ovpn"
Restart-Service OpenVPNService -ErrorAction SilentlyContinue
Start-Sleep -Seconds 15
# Kill switch: block all outbound traffic except the tunnel, the LAN and DNS to the tunnel.
netsh advfirewall set allprofiles firewallpolicy blockinbound,blockoutbound | Out-Null
New-NetFirewallRule -DisplayName 'MQB allow LAN' -Direction Outbound -RemoteAddress LocalSubnet,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16 -Action Allow | Out-Null
New-NetFirewallRule -DisplayName 'MQB allow OpenVPN' -Direction Outbound -Program 'C:\Program Files\OpenVPN\bin\openvpn.exe' -Action Allow | Out-Null
$tun = Get-NetAdapter | Where-Object { $_.InterfaceDescription -match 'TAP|Wintun|OpenVPN' } | Select-Object -First 1
if ($tun) { New-NetFirewallRule -DisplayName 'MQB allow tunnel' -Direction Outbound -InterfaceAlias $tun.Name -Action Allow | Out-Null }
New-NetFirewallRule -DisplayName 'MQB allow Web UI in' -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow | Out-Null
Note "NordVPN connected to $srv with the kill switch on"
`;
}

export function windowsSetupScript({ conf, nordvpn, vpn, outboxPath = 'C:\\Users\\WDAGUtilityAccount\\Desktop\\outbox', setupPath = 'C:\\Users\\WDAGUtilityAccount\\Desktop\\setup' }) {
  return `$ErrorActionPreference = 'Continue'
$out = '${outboxPath}'
$log = Join-Path $out 'setup.log'
function Note($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format s), $m) }
Note 'Preparing the download machine'
New-Item -ItemType Directory -Force -Path 'C:\\downloads' | Out-Null
$q = Join-Path $env:TEMP 'qbittorrent-setup.exe'
Invoke-WebRequest -UseBasicParsing -Uri 'https://sourceforge.net/projects/qbittorrent/files/latest/download' -OutFile $q -UserAgent 'Wget'
Start-Process -FilePath $q -ArgumentList '/S' -Wait
$cfg = Join-Path $env:APPDATA 'qBittorrent'
New-Item -ItemType Directory -Force -Path $cfg | Out-Null
Copy-Item '${setupPath}\\qBittorrent.ini' (Join-Path $cfg 'qBittorrent.ini') -Force
New-NetFirewallRule -DisplayName 'qBittorrent Web UI' -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow | Out-Null
$startup = [Environment]::GetFolderPath('Startup')
$ws = New-Object -ComObject WScript.Shell; $lnk = $ws.CreateShortcut("$startup\\qBittorrent.lnk"); $lnk.TargetPath = 'C:\\Program Files\\qBittorrent\\qbittorrent.exe'; $lnk.Save()
Start-Process -FilePath 'C:\\Program Files\\qBittorrent\\qbittorrent.exe'
Note 'qBittorrent started'
${nordvpn && vpn ? windowsVpnScript(vpn) : nordvpn ? "Note 'NordVPN credentials missing: add your access token in Download machines'\n" : ''}$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254*' } | Select-Object -First 1).IPAddress
Set-Content -Path (Join-Path $out 'machine-ip.txt') -Value $ip
Note "Ready at $ip"
`;
}

export function sandboxConfig({ setupDir, outboxDir }) {
  const x = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<Configuration>
  <Networking>Enable</Networking>
  <vGPU>Disable</vGPU>
  <ClipboardRedirection>Disable</ClipboardRedirection>
  <PrinterRedirection>Disable</PrinterRedirection>
  <MappedFolders>
    <MappedFolder><HostFolder>${x(setupDir)}</HostFolder><SandboxFolder>C:\\Users\\WDAGUtilityAccount\\Desktop\\setup</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>${x(outboxDir)}</HostFolder><SandboxFolder>C:\\Users\\WDAGUtilityAccount\\Desktop\\outbox</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>
  </MappedFolders>
  <LogonCommand><Command>powershell.exe -ExecutionPolicy Bypass -File C:\\Users\\WDAGUtilityAccount\\Desktop\\setup\\setup.ps1</Command></LogonCommand>
</Configuration>
`;
}

export function vagrantfile({ os: kind, provider, cpus, memoryGb, outbox, port }) {
  const box = kind === 'windows' ? 'gusztavvargadr/windows-11' : 'bento/ubuntu-24.04';
  const pv = { virtualbox: 'virtualbox', vmware: 'vmware_desktop', hyperv: 'hyperv' }[provider];
  const rb = (v) => JSON.stringify(String(v));
  return `Vagrant.configure("2") do |config|
  config.vm.box = ${rb(box)}
  config.vm.boot_timeout = 1800
  ${kind === 'windows' ? 'config.vm.communicator = "winrm"\n  config.vm.guest = :windows' : ''}
  config.vm.network "forwarded_port", guest: 8080, host: ${port}, host_ip: "127.0.0.1"
  config.vm.synced_folder ".", "/vagrant", disabled: true
  config.vm.synced_folder ${rb(outbox)}, ${kind === 'windows' ? '"C:/outbox"' : '"/outbox"'}${provider === 'hyperv' ? ', type: "smb"' : ''}
  config.vm.provider ${rb(pv)} do |v|
    ${provider === 'virtualbox' ? `v.cpus = ${cpus}\n    v.memory = ${memoryGb * 1024}\n    v.gui = false` : provider === 'vmware' ? `v.vmx["numvcpus"] = "${cpus}"\n    v.vmx["memsize"] = "${memoryGb * 1024}"\n    v.gui = false` : `v.cpus = ${cpus}\n    v.memory = ${memoryGb * 1024}`}
  end
  config.vm.provision "shell", path: ${rb(kind === 'windows' ? 'setup.ps1' : 'setup.sh')}${kind === 'windows' ? ', privileged: true' : ''}
end
`;
}

// ---------- image cache ----------
// Ubuntu cloud images are downloaded by the app itself, verified against
// Canonical's SHA256SUMS and kept; Multipass then launches from the local file.
// Vagrant boxes (Ubuntu and Windows 11, per provider) are fetched ahead of time
// with "vagrant box add", which keeps and checks them in Vagrant's own cache.
const UBUNTU_IMG = {
  id: 'ubuntu-24.04-cloud',
  name: 'Ubuntu 24.04 LTS cloud image',
  base: process.env.MQB_UBUNTU_IMAGE_BASE || 'https://cloud-images.ubuntu.com/releases/24.04/release',
  file: 'ubuntu-24.04-server-cloudimg-amd64.img',
};
export const BOXES = { ubuntu: 'bento/ubuntu-24.04', windows: 'gusztavvargadr/windows-11' };

export class ImageCache {
  constructor({ dir, onEvent }) {
    this.dir = dir;
    this.onEvent = onEvent ?? (() => {});
    this.jobs = new Map(); // id -> { pct, bytes, total, state, error }
    this.meta = {};
  }
  get metaFile() { return path.join(this.dir, 'images.json'); }
  async load() { await fs.mkdir(this.dir, { recursive: true }); try { this.meta = JSON.parse(await fs.readFile(this.metaFile, 'utf8')); } catch { this.meta = {}; } }
  async #saveMeta() { await fs.writeFile(this.metaFile, JSON.stringify(this.meta, null, 2)); }
  #progress(id, patch) { const j = { ...(this.jobs.get(id) || {}), ...patch }; this.jobs.set(id, j); this.onEvent({ type: 'image', id, ...j }); }
  ubuntuPath() { const m = this.meta[UBUNTU_IMG.id]; return m?.verified && fssync.existsSync(path.join(this.dir, UBUNTU_IMG.file)) ? path.join(this.dir, UBUNTU_IMG.file) : null; }

  async list() {
    const out = [];
    const up = this.ubuntuPath();
    out.push({ id: UBUNTU_IMG.id, name: UBUNTU_IMG.name, kind: 'file', cached: !!up, size: up ? (await fs.stat(up)).size : 0, at: this.meta[UBUNTU_IMG.id]?.at || null, job: this.jobs.get(UBUNTU_IMG.id) || null });
    const boxes = (await run('vagrant', ['box', 'list', '--machine-readable'], { timeout: 60_000 }));
    const have = boxes.code === 0 ? boxes.out : '';
    for (const prov of ['virtualbox', 'vmware_desktop', 'hyperv']) {
      for (const [os, box] of Object.entries(BOXES)) {
        const id = `${box}@${prov}`;
        const cached = new RegExp(`${box.replace('/', '\\/')}.*${prov}`).test(have) || (have.includes(box) && have.includes(prov) && this.meta[id]?.cached);
        out.push({ id, name: `${os === 'windows' ? 'Windows 11' : 'Ubuntu 24.04'} box for ${prov === 'vmware_desktop' ? 'VMware' : prov === 'hyperv' ? 'Hyper-V' : 'VirtualBox'}`, kind: 'box', os, provider: prov, cached: !!cached, at: this.meta[id]?.at || null, job: this.jobs.get(id) || null, available: boxes.code === 0 });
      }
    }
    return out;
  }

  async downloadUbuntu() {
    const id = UBUNTU_IMG.id;
    if (this.jobs.get(id)?.state === 'downloading') return { ok: true, already: true };
    this.#progress(id, { state: 'downloading', pct: 0, error: null });
    try {
      const sums = await (await fetch(`${UBUNTU_IMG.base}/SHA256SUMS`)).text();
      const want = sums.split('\n').find((l) => l.trim().endsWith(UBUNTU_IMG.file))?.split(/\s+/)[0];
      if (!want) throw new Error('Could not read the image checksum list.');
      const target = path.join(this.dir, UBUNTU_IMG.file);
      if (this.meta[id]?.sha256 === want && fssync.existsSync(target)) { this.#progress(id, { state: 'done', pct: 100 }); return { ok: true, cached: true }; }
      const part = `${target}.part`;
      const have = fssync.existsSync(part) ? fssync.statSync(part).size : 0;
      const res = await fetch(`${UBUNTU_IMG.base}/${UBUNTU_IMG.file}`, { headers: have ? { Range: `bytes=${have}-` } : {} });
      if (!res.ok && res.status !== 206) throw new Error(`The image server answered ${res.status}.`);
      const total = (+res.headers.get('content-length') || 0) + (res.status === 206 ? have : 0);
      const out = fssync.createWriteStream(part, { flags: res.status === 206 ? 'a' : 'w' });
      let got = res.status === 206 ? have : 0; let last = 0;
      const started = Date.now(); const startBytes = got; const window = [];
      this.#progress(id, { state: 'downloading', bytes: got, total, resumedFrom: res.status === 206 ? have : 0, startedAt: new Date(started).toISOString(), source: new URL(UBUNTU_IMG.base).host });
      for await (const chunk of res.body) {
        got += chunk.length;
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        if (Date.now() - last > 500) {
          last = Date.now();
          window.push([last, got]); while (window.length > 10) window.shift();
          const [t0, b0] = window[0];
          const speed = last > t0 ? ((got - b0) / (last - t0)) * 1000 : 0;
          const avg = last > started ? ((got - startBytes) / (last - started)) * 1000 : 0;
          this.#progress(id, { state: 'downloading', bytes: got, total, pct: total ? Math.floor((got / total) * 100) : 0, speed, avgSpeed: avg, eta: speed > 0 && total ? Math.round((total - got) / speed) : null, elapsed: Math.round((last - started) / 1000) });
        }
      }
      await new Promise((r) => out.end(r));
      this.#progress(id, { state: 'verifying', pct: 100, bytes: got, total: got, speed: 0, eta: null, detail: 'Checking SHA-256 against Canonical SHA256SUMS' });
      const hash = crypto.createHash('sha256');
      await new Promise((resolve, reject) => fssync.createReadStream(part).on('data', (d) => hash.update(d)).on('end', resolve).on('error', reject));
      const got256 = hash.digest('hex');
      if (got256 !== want) { await fs.rm(part, { force: true }); throw new Error('The downloaded image did not match its checksum and was deleted. Try again.'); }
      await fs.rename(part, target);
      this.meta[id] = { sha256: want, verified: true, at: new Date().toISOString() };
      await this.#saveMeta();
      this.#progress(id, { state: 'done', pct: 100, sha256: want, detail: `Verified SHA-256 ${want.slice(0, 16)}…` });
      return { ok: true };
    } catch (e) {
      this.#progress(id, { state: 'failed', error: e.message });
      return { ok: false, error: e.message };
    }
  }

  async addBox(os, provider) {
    const box = BOXES[os];
    const id = `${box}@${provider}`;
    if (!box) return { ok: false, error: 'Unknown system.' };
    if (this.jobs.get(id)?.state === 'downloading') return { ok: true, already: true };
    this.#progress(id, { state: 'downloading', pct: 0, error: null });
    return new Promise((resolve) => {
      const p = spawn('vagrant', ['box', 'add', box, '--provider', provider, '--clean'], { windowsHide: true });
      let out = '';
      const feed = (d) => {
        out += d;
        const t = String(d);
        const m = /Progress: (\d+)%(?: \(Rate: ([^,]+), Estimated time remaining: ([^)]+)\))?/.exec(t);
        if (m) this.#progress(id, { state: 'downloading', pct: +m[1], rateText: m[2]?.trim(), etaText: m[3]?.trim(), source: 'Vagrant Cloud' });
        else if (/Successfully added box/i.test(t)) this.#progress(id, { state: 'verifying', detail: 'Box added and checked by Vagrant' });
        else if (/Adding box|Downloading:/i.test(t)) this.#progress(id, { detail: t.trim().split('\n').pop().replace(/^==> [^:]+: /, '').slice(0, 160) });
      };
      p.stdout.on('data', feed); p.stderr.on('data', feed);
      p.on('error', (e) => { this.#progress(id, { state: 'failed', error: e.message }); resolve({ ok: false, error: e.message }); });
      p.on('close', async (code) => {
        const ok = code === 0 || /already exists/i.test(out);
        if (ok) { this.meta[id] = { cached: true, at: new Date().toISOString() }; await this.#saveMeta(); this.#progress(id, { state: 'done', pct: 100 }); }
        else this.#progress(id, { state: 'failed', error: out.trim().split('\n').slice(-2).join(' ').slice(0, 300) });
        resolve({ ok, error: ok ? undefined : 'The box could not be downloaded.' });
      });
    });
  }

  async ensure(os, provider) {
    if (provider === 'multipass') return this.ubuntuPath() ? { ok: true } : this.downloadUbuntu();
    if (provider === 'sandbox') return { ok: true };
    const pv = { virtualbox: 'virtualbox', vmware: 'vmware_desktop', hyperv: 'hyperv' }[provider];
    const id = `${BOXES[os]}@${pv}`;
    if (this.meta[id]?.cached) return { ok: true };
    return this.addBox(os, pv);
  }

  async remove(id) {
    if (id === UBUNTU_IMG.id) { await fs.rm(path.join(this.dir, UBUNTU_IMG.file), { force: true }); delete this.meta[id]; await this.#saveMeta(); return { ok: true }; }
    const [box, prov] = id.split('@');
    if (!Object.values(BOXES).includes(box)) return { ok: false, error: 'Unknown image.' };
    const r = await run('vagrant', ['box', 'remove', box, '--provider', prov, '--all', '--force']);
    delete this.meta[id]; await this.#saveMeta();
    return { ok: r.code === 0 || /not installed/i.test(r.out), error: r.code === 0 ? undefined : r.out.slice(-200) };
  }

  async size() {
    const up = this.ubuntuPath();
    return up ? (await fs.stat(up)).size : 0;
  }
}

const WINGET = {
  multipass: 'Canonical.Multipass',
  vagrant: 'Hashicorp.Vagrant',
  virtualbox: 'Oracle.VirtualBox',
  vmwareUtility: 'HashiCorp.VagrantVMwareUtility',
};
const BREW = { multipass: ['--cask', 'multipass'], vagrant: ['--cask', 'vagrant'], virtualbox: ['--cask', 'virtualbox'], vmwareUtility: ['--cask', 'vagrant-vmware-utility'] };

export class MachineManager {
  constructor({ dataDir, onEvent, getSavePath, getVpn, images }) {
    this.images = images;
    this.dataDir = dataDir;
    this.onEvent = onEvent ?? (() => {});
    this.getSavePath = getSavePath;
    this.getVpn = getVpn ?? (() => ({}));
    this.file = path.join(dataDir, 'machines.json');
    this.machines = [];
    this.timer = null;
  }

  async load() {
    try { this.machines = JSON.parse(await fs.readFile(this.file, 'utf8')); } catch { this.machines = []; }
    for (const m of this.machines) if (m.state === 'working') m.state = 'unknown';
    this.timer = setInterval(() => this.copyOut().catch(() => {}), 5000);
  }
  async save() { await fs.writeFile(this.file, JSON.stringify(this.machines, null, 2), { mode: 0o600 }); }
  stop() { clearInterval(this.timer); }
  step(m, message, state = 'working') {
    const now = Date.now();
    m.steps ||= [];
    const prev = m.steps[m.steps.length - 1];
    if (prev && !prev.end) prev.end = now;
    if (!prev || prev.label !== message) m.steps.push({ label: message, start: now, end: state === 'ready' || state === 'failed' || state === 'stopped' ? now : null, failed: state === 'failed' });
    m.steps = m.steps.slice(-20);
    m.state = state; m.message = message;
    (m.log ||= []).push(`${new Date().toISOString()} ${message}`);
    m.log = m.log.slice(-60);
    this.onEvent({ type: 'machine', id: m.id, state, message });
    this.save().catch(() => {});
  }

  async #has(cmd, args = ['--version']) { return (await run(cmd, args, { timeout: 30_000 })).code === 0; }

  async tools() {
    const win = process.platform === 'win32';
    const sandboxExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsSandbox.exe');
    const vbox = (await this.#has('VBoxManage', ['--version'])) || (win && (await exists('C:\\Program Files\\Oracle\\VirtualBox\\VBoxManage.exe')));
    const vmware = (await this.#has('vmrun', [])) || (win && (await exists('C:\\Program Files (x86)\\VMware\\VMware Workstation\\vmrun.exe'))) || (process.platform === 'darwin' && (await exists('/Applications/VMware Fusion.app')));
    return {
      multipass: await this.#has('multipass', ['version']),
      vagrant: await this.#has('vagrant', ['--version']),
      virtualbox: !!vbox,
      vmware: !!vmware,
      hyperv: win && (await run('powershell', ['-NoProfile', '-Command', '(Get-Command Get-VM -ErrorAction SilentlyContinue) -ne $null'], { timeout: 30_000 })).out.trim() === 'True',
      sandbox: win && (await exists(sandboxExe)),
      autoInstall: win ? 'winget' : process.platform === 'darwin' ? 'brew' : null,
    };
  }

  /** Install a missing tool automatically. The OS shows its own consent prompt when it needs one. */
  async install(tool) {
    if (process.platform === 'win32' && WINGET[tool]) {
      const r = await run('winget', ['install', '-e', '--id', WINGET[tool], '--silent', '--accept-package-agreements', '--accept-source-agreements'], { timeout: 30 * 60_000 });
      return { ok: r.code === 0, out: r.out.slice(-400) };
    }
    if (process.platform === 'darwin' && BREW[tool]) {
      const r = await run('brew', ['install', ...BREW[tool]], { timeout: 30 * 60_000 });
      return { ok: r.code === 0, out: r.out.slice(-400) };
    }
    return { ok: false, out: 'Install it with your package manager, then try again.' };
  }

  async #ensure(m, provider) {
    const t = await this.tools();
    const need = provider === 'multipass' ? ['multipass'] : provider === 'sandbox' ? [] : ['vagrant', ...(provider === 'virtualbox' ? ['virtualbox'] : [])];
    if (provider === 'sandbox' && !t.sandbox) throw new Error('Windows Sandbox is not turned on. Turn on the Windows feature "Windows Sandbox", restart, then try again.');
    if (provider === 'vmware' && !t.vmware) throw new Error('VMware Workstation (Windows/Linux) or VMware Fusion (Mac) is needed for this provider. Install it, then try again.');
    if (provider === 'hyperv' && !t.hyperv) throw new Error('Hyper-V is not turned on. Turn on the Windows feature "Hyper-V", restart, then try again.');
    for (const tool of need) {
      if (t[tool]) continue;
      this.step(m, `Installing ${tool} automatically`);
      const r = await this.install(tool);
      if (!r.ok) throw new Error(`Could not install ${tool} automatically: ${r.out}`);
    }
    if (provider === 'vmware') {
      const plugins = (await run('vagrant', ['plugin', 'list'])).out;
      if (!/vagrant-vmware-desktop/.test(plugins)) {
        this.step(m, 'Installing the Vagrant VMware plugin');
        await this.install('vmwareUtility');
        const r = await run('vagrant', ['plugin', 'install', 'vagrant-vmware-desktop'], { timeout: 20 * 60_000 });
        if (r.code !== 0) throw new Error(`Could not install the Vagrant VMware plugin: ${r.out.slice(-300)}`);
      }
    }
    if (provider === 'multipass' && process.platform === 'win32') await run('multipass', ['set', 'local.privileged-mounts=true']);
  }

  list() { return this.machines.map(({ password, log, ...m }) => ({ ...m, log: (log || []).slice(-8), steps: m.steps || [] })); }
  get(id) { return this.machines.find((x) => x.id === id) || null; }

  async create({ os: kind = 'ubuntu', provider = 'multipass', disposable = true, nordvpn = false, cpus = 2, memoryGb = kind === 'windows' ? 4 : 2, diskGb = 40, purpose = 'shared', name = '' } = {}) {
    if (provider === 'multipass' && kind !== 'ubuntu') return { ok: false, error: 'Multipass makes Ubuntu download machines. Choose VirtualBox, VMware, Hyper-V or Windows Sandbox for Windows.' };
    if (provider === 'sandbox' && kind !== 'windows') return { ok: false, error: 'Windows Sandbox makes Windows download machines only.' };
    const id = `mqb-${kind}-${crypto.randomBytes(3).toString('hex')}`;
    const outbox = path.join(this.dataDir, 'outbox', id);
    await fs.mkdir(outbox, { recursive: true });
    const m = { id, name: name || `${kind === 'windows' ? 'Windows' : 'Ubuntu'} ${provider}`, os: kind, provider, disposable: provider === 'sandbox' ? true : !!disposable, nordvpn: !!nordvpn, purpose, outbox, username: 'mqb', password: crypto.randomBytes(12).toString('base64url'), url: null, state: 'working', message: 'Starting', createdAt: new Date().toISOString(), copied: 0, cpus, memoryGb, diskGb };
    this.machines.push(m);
    await this.save();
    this.#build(m).catch((e) => this.step(m, e.message, 'failed'));
    return { ok: true, id };
  }

  async #build(m) {
    await this.#ensure(m, m.provider);
    if (this.images && m.provider !== 'sandbox') {
      this.step(m, 'Getting the system image (downloaded once, then reused from the cache)');
      const r = await this.images.ensure(m.os, m.provider);
      if (!r.ok) throw new Error(`Could not get the system image: ${r.error}`);
    }
    if (m.provider === 'multipass') return this.#createMultipass(m);
    if (m.provider === 'sandbox') return this.#createSandbox(m);
    return this.#createVagrant(m);
  }

  async #vpn(m) {
    if (!m.nordvpn) return {};
    const v = this.getVpn();
    let user = v.serviceUser; let pass = v.servicePass;
    if (m.os === 'windows' && v.token && !user) {
      // NordVPN gives the service credentials for an access token, so a token alone is enough.
      try {
        const r = await fetch('https://api.nordvpn.com/v1/users/services/credentials', { headers: { Authorization: `Basic ${Buffer.from(`token:${v.token}`).toString('base64')}` }, signal: AbortSignal.timeout(20_000) });
        if (r.ok) { const j = await r.json(); user = j.username; pass = j.password; }
      } catch { /* fall through: setup reports the missing credentials */ }
    }
    return { token: v.token, country: v.country, user, pass };
  }

  // Run a command inside an Ubuntu download machine as root.
  async exec(m, args, timeout = 120_000) {
    if (m.provider === 'multipass') return run('multipass', ['exec', m.id, '--', 'sudo', ...args], { timeout });
    if (m.dir) {
      const q = args.map((a) => `'${String(a).replace(/'/g, `'\\''`)}'`).join(' ');
      return new Promise((resolve) => {
        const p = spawn('vagrant', ['ssh', '-c', `sudo ${q}`], { cwd: m.dir, windowsHide: true });
        let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
        const t = setTimeout(() => p.kill(), timeout);
        p.on('close', (code) => { clearTimeout(t); resolve({ code, out }); });
        p.on('error', (e) => resolve({ code: -1, out: e.message }));
      });
    }
    return { code: -1, out: 'This download machine cannot run commands.' };
  }

  /** Is NordVPN connected inside the machine? Torrents wait until it is. */
  async vpnCheck(m) {
    if (!m.nordvpn) return true;
    if (m.os === 'windows') {
      const log = await fs.readFile(path.join(m.outbox, 'setup.log'), 'utf8').catch(() => '');
      m.vpnState = /NordVPN connected/.test(log) ? 'connected' : /credentials missing|VPN failed/i.test(log) ? 'failed' : 'connecting';
    } else {
      const r = await this.exec(m, ['nordvpn', 'status'], 30_000);
      const acct = /Connected/i.test(r.out) && /Status:\s*Connected/i.test(r.out);
      if (acct) m.vpnState = 'connected';
      else {
        const a = await this.exec(m, ['nordvpn', 'account'], 30_000);
        m.vpnState = /not logged in|You are not logged/i.test(a.out) ? 'needs-sign-in' : 'connecting';
        if (m.vpnState === 'connecting') await this.exec(m, ['nordvpn', 'connect', '--group', 'P2P', ...(this.getVpn().country ? [this.getVpn().country] : [])], 90_000);
      }
    }
    await this.save();
    return m.vpnState === 'connected';
  }

  /** GUI-assisted NordVPN sign-in for an Ubuntu download machine: returns the browser URL. */
  async vpnSignInStart(id) {
    const m = this.get(id);
    if (!m || m.os !== 'ubuntu') return { ok: false, error: 'Assisted sign-in is for Ubuntu download machines. Windows download machines connect with your access token automatically.' };
    const r = await this.exec(m, ['nordvpn', 'login'], 60_000);
    const url = /https:\/\/\S+/.exec(r.out)?.[0];
    if (!url) return /already logged in/i.test(r.out) ? { ok: true, already: true } : { ok: false, error: r.out.trim().slice(-200) || 'NordVPN did not give a sign-in link.' };
    m.vpnState = 'waiting-for-browser';
    this.step(m, 'Waiting for you to sign in to NordVPN in your browser', 'ready');
    return { ok: true, url };
  }

  async vpnSignInFinish(id, callback) {
    const m = this.get(id);
    if (!m) return { ok: false, error: 'No such download machine.' };
    if (!/^nordvpn:\/\/login\?[A-Za-z0-9=&%._~-]{10,2000}$/.test(String(callback || ''))) return { ok: false, error: 'That is not the NordVPN Continue link. It starts with nordvpn://login?' };
    const r = await this.exec(m, ['nordvpn', 'login', '--callback', callback], 60_000);
    if (r.code !== 0) return { ok: false, error: 'NordVPN did not accept the sign-in. Start again.' };
    this.step(m, 'Signed in to NordVPN, connecting', 'ready');
    await this.exec(m, ['nordvpn', 'connect', '--group', 'P2P', ...(this.getVpn().country ? [this.getVpn().country] : [])], 90_000);
    const ok = await this.vpnCheck(m);
    this.step(m, ok ? 'Ready, NordVPN connected with the kill switch on' : 'Signed in, still connecting to NordVPN', 'ready');
    this.onEvent({ type: 'machine-vpn', id: m.id, state: m.vpnState });
    return { ok: true, connected: ok };
  }

  /** Switch NordVPN inside a machine to a different server. */
  async rotateVpn(id, { sameCountry = true } = {}) {
    const m = this.get(id);
    if (!m?.nordvpn) return { ok: false, error: 'NordVPN is off in this machine.' };
    if (m.os === 'ubuntu') {
      const before = (await this.exec(m, ['nordvpn', 'status'], 30_000)).out;
      const old = /Hostname:\s*(\S+)/i.exec(before)?.[1] || '';
      const country = sameCountry ? (/Country:\s*(.+)/i.exec(before)?.[1] || '').trim().replace(/ /g, '_') : '';
      for (let i = 0; i < 3; i++) {
        await this.exec(m, ['nordvpn', 'connect', '--group', 'P2P', ...(country ? [country] : [])], 90_000);
        const after = (await this.exec(m, ['nordvpn', 'status'], 30_000)).out;
        const now = /Hostname:\s*(\S+)/i.exec(after)?.[1] || '';
        if (now && now !== old) return { ok: true, server: now, ip: /IP:\s*(\S+)/i.exec(after)?.[1] || '', previous: old };
      }
      return { ok: false, error: 'NordVPN kept the same server.' };
    }
    if (m.provider === 'sandbox' || !m.dir) return { ok: false, error: 'Windows Sandbox machines cannot change server while running.' };
    const ps = `$d='C:\\Program Files\\OpenVPN\\config-auto'; $old=(Select-String -Path "$d\\nord.ovpn" -Pattern '^remote ' | Select-Object -First 1).Line; $f='filters[servers_groups][identifier]=legacy_p2p&limit=5'; $list=Invoke-RestMethod "https://api.nordvpn.com/v1/servers/recommendations?$f"; $srv=($list | Where-Object { $old -notmatch $_.station } | Select-Object -First 1).hostname; Invoke-WebRequest -UseBasicParsing -Uri "https://downloads.nordcdn.com/configs/files/ovpn_udp/servers/$srv.udp.ovpn" -OutFile "$d\\nord.ovpn"; (Get-Content "$d\\nord.ovpn") -replace '^auth-user-pass.*$','auth-user-pass nord.auth' | Set-Content "$d\\nord.ovpn"; Restart-Service OpenVPNService; Start-Sleep 12; Write-Output "SERVER=$srv"`;
    const r = await new Promise((resolve) => { const p = spawn('vagrant', ['winrm', '-c', ps], { cwd: m.dir, windowsHide: true }); let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); p.on('close', (code) => resolve({ code, out })); p.on('error', (e) => resolve({ code: -1, out: e.message })); });
    const server = /SERVER=(\S+)/.exec(r.out)?.[1];
    return server ? { ok: true, server } : { ok: false, error: r.out.trim().slice(-200) || 'The server change failed.' };
  }

  waitingForSignIn() { return this.machines.filter((m) => m.vpnState === 'needs-sign-in' || m.vpnState === 'waiting-for-browser'); }

  async #createMultipass(m) {
    const v = await this.#vpn(m);
    const conf = qbtConfig({ username: m.username, password: m.password, savePath: '/srv/downloads', outboxCmd: 'rsync -a "%F" /outbox/' });
    const ci = path.join(this.dataDir, `${m.id}.cloud-init.yaml`);
    await fs.writeFile(ci, ubuntuCloudInit({ conf, nordvpn: m.nordvpn, token: v.token, country: v.country }), { mode: 0o600 });
    this.step(m, 'Creating the Ubuntu download machine from the cached image');
    const local = this.images?.ubuntuPath();
    const image = local ? `file://${local.replace(/\\/g, '/').replace(/^([A-Za-z]):/, '/$1:')}` : '24.04';
    let r = await run('multipass', ['launch', image, '--name', m.id, '--cpus', String(m.cpus), '--memory', `${m.memoryGb}G`, '--disk', `${m.diskGb}G`, '--cloud-init', ci, '--timeout', '1800']);
    await fs.rm(ci, { force: true });
    if (r.code !== 0) throw new Error(`Multipass could not create the download machine: ${r.out.trim().slice(-300)}`);
    this.step(m, 'Sharing the outbox folder');
    r = await run('multipass', ['mount', m.outbox, `${m.id}:/outbox`]);
    if (r.code !== 0) throw new Error(`Could not share the outbox folder: ${r.out.trim().slice(-300)}`);
    this.step(m, 'Waiting for qBittorrent');
    for (let i = 0; i < 120; i++) {
      if ((await run('multipass', ['exec', m.id, '--', 'test', '-f', '/var/lib/mqb-ready'], { timeout: 30_000 })).code === 0) break;
      await new Promise((res) => setTimeout(res, 5000));
    }
    const info = JSON.parse((await run('multipass', ['info', m.id, '--format', 'json'])).out || '{}');
    const ip = info?.info?.[m.id]?.ipv4?.[0];
    if (!ip) throw new Error('The download machine has no network address.');
    m.url = `http://${ip}:8080`;
    await this.#waitWebUi(m);
  }

  async #createVagrant(m) {
    const dir = path.join(this.dataDir, 'machines', m.id);
    await fs.mkdir(dir, { recursive: true });
    const port = 18000 + Math.floor(Math.random() * 2000);
    const v = await this.#vpn(m);
    if (m.os === 'windows') {
      const conf = qbtConfig({ username: m.username, password: m.password, savePath: 'C:/downloads', outboxCmd: 'robocopy "%F" "C:\\outbox\\%N" /E' });
      await fs.writeFile(path.join(dir, 'qBittorrent.ini'), conf);
      const script = windowsSetupScript({ conf, nordvpn: m.nordvpn, vpn: v.user ? v : null, outboxPath: 'C:\\outbox', setupPath: 'C:\\setup' });
      await fs.writeFile(path.join(dir, 'setup.ps1'), `New-Item -ItemType Directory -Force -Path C:\\setup | Out-Null\n[IO.File]::WriteAllText('C:\\setup\\qBittorrent.ini', @'\n${conf}\n'@)\n${script}`, { mode: 0o600 });
    } else {
      const conf = qbtConfig({ username: m.username, password: m.password, savePath: '/srv/downloads', outboxCmd: 'rsync -a "%F" /outbox/' });
      await fs.writeFile(path.join(dir, 'setup.sh'), ubuntuProvision({ conf, nordvpn: m.nordvpn, token: v.token, country: v.country }), { mode: 0o600 });
    }
    await fs.writeFile(path.join(dir, 'Vagrantfile'), vagrantfile({ os: m.os, provider: m.provider, cpus: m.cpus, memoryGb: m.memoryGb, outbox: m.outbox.replace(/\\/g, '/'), port }));
    this.step(m, `Creating the ${m.os === 'windows' ? 'Windows 11' : 'Ubuntu'} download machine with ${m.provider} (the first one downloads the image, which can take a while)`);
    const pv = { virtualbox: 'virtualbox', vmware: 'vmware_desktop', hyperv: 'hyperv' }[m.provider];
    const r = await new Promise((resolve) => {
      const p = spawn('vagrant', ['up', '--provider', pv], { cwd: dir, windowsHide: true });
      let out = '';
      const feed = (d) => { out += d; const last = String(d).trim().split(/\r?\n/).pop(); if (last) { m.message = last.replace(/^==> \S+: /, '').slice(0, 160); this.onEvent({ type: 'machine', id: m.id, state: 'working', message: m.message }); } };
      p.stdout.on('data', feed); p.stderr.on('data', feed);
      p.on('error', (e) => resolve({ code: -1, out: e.message }));
      p.on('close', (code) => resolve({ code, out }));
    });
    if (r.code !== 0) throw new Error(`The download machine could not start: ${r.out.trim().slice(-300)}`);
    m.dir = dir;
    m.url = `http://127.0.0.1:${port}`;
    await this.#waitWebUi(m);
  }

  async #createSandbox(m) {
    const setup = path.join(this.dataDir, 'machines', m.id, 'setup');
    await fs.mkdir(setup, { recursive: true });
    const v = await this.#vpn(m);
    const conf = qbtConfig({ username: m.username, password: m.password, savePath: 'C:/downloads', outboxCmd: 'robocopy "%F" "C:\\Users\\WDAGUtilityAccount\\Desktop\\outbox\\%N" /E' });
    await fs.writeFile(path.join(setup, 'qBittorrent.ini'), conf);
    await fs.writeFile(path.join(setup, 'setup.ps1'), windowsSetupScript({ conf, nordvpn: m.nordvpn, vpn: v.user ? v : null }), { mode: 0o600 });
    const wsb = path.join(this.dataDir, 'machines', m.id, 'machine.wsb');
    await fs.writeFile(wsb, sandboxConfig({ setupDir: setup, outboxDir: m.outbox }));
    this.step(m, 'Opening Windows Sandbox and installing qBittorrent');
    spawn('cmd.exe', ['/c', 'start', '', wsb], { detached: true, windowsHide: true }).unref();
    const ipFile = path.join(m.outbox, 'machine-ip.txt');
    for (let i = 0; i < 180 && !(await exists(ipFile)); i++) await new Promise((res) => setTimeout(res, 5000));
    if (!(await exists(ipFile))) throw new Error('Windows Sandbox did not finish setting up in 15 minutes. See setup.log in the outbox.');
    m.url = `http://${(await fs.readFile(ipFile, 'utf8')).trim()}:8080`;
    await this.#waitWebUi(m);
  }

  async #waitWebUi(m) {
    this.step(m, 'Checking the download machine answers');
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch(`${m.url}/api/v2/app/version`, { signal: AbortSignal.timeout(4000) });
        if (res.status === 200 || res.status === 403) {
          if (m.nordvpn) {
            this.step(m, 'Checking NordVPN');
            const ok = await this.vpnCheck(m);
            this.step(m, ok ? 'Ready, NordVPN connected with the kill switch on' : m.vpnState === 'needs-sign-in' ? 'Ready. Sign in to NordVPN to start downloading (torrents wait until the VPN is on)' : 'Ready, NordVPN is still connecting', 'ready');
            if (m.vpnState === 'needs-sign-in') this.onEvent({ type: 'machine-vpn-signin', id: m.id });
          } else this.step(m, 'Ready', 'ready');
          this.onEvent({ type: 'machine-ready', id: m.id });
          return;
        }
      } catch { /* not yet */ }
      await new Promise((res) => setTimeout(res, 5000));
    }
    throw new Error(`qBittorrent in the download machine did not answer at ${m.url}.`);
  }

  creds(id) { const m = this.get(id); return m ? { url: m.url, username: m.username, password: m.password } : null; }

  /** Move finished downloads out of every download machine's outbox into the chosen folder. */
  async copyOut() {
    const dest = this.getSavePath();
    for (const m of this.machines) {
      if (!fssync.existsSync(m.outbox)) continue;
      for (const name of await fs.readdir(m.outbox)) {
        if (['machine-ip.txt', 'setup.log'].includes(name)) continue;
        const src = path.join(m.outbox, name);
        const st1 = await fs.stat(src).catch(() => null);
        if (!st1) continue;
        await new Promise((r) => setTimeout(r, 1500));
        const st2 = await fs.stat(src).catch(() => null);
        if (!st2 || st2.mtimeMs !== st1.mtimeMs || st2.size !== st1.size) continue; // still being written
        let target = path.join(dest, name);
        if (fssync.existsSync(target)) target = path.join(dest, `${path.parse(name).name} (${m.id})${path.parse(name).ext}`);
        await fs.mkdir(dest, { recursive: true });
        try { await fs.rename(src, target); }
        catch { await fs.cp(src, target, { recursive: true }); await fs.rm(src, { recursive: true, force: true }); }
        m.copied = (m.copied || 0) + 1;
        this.onEvent({ type: 'machine-copied', id: m.id, name, to: target });
        await this.save();
      }
    }
  }

  async destroy(id) {
    const m = this.get(id);
    if (!m) return { ok: false, error: 'No such download machine.' };
    await this.copyOut();
    this.step(m, 'Deleting the download machine');
    let r = { code: 0, out: '' };
    if (m.provider === 'multipass') r = await run('multipass', ['delete', '--purge', m.id]);
    if (m.provider !== 'sandbox' && m.dir) r = await new Promise((resolve) => { const p = spawn('vagrant', ['destroy', '-f'], { cwd: m.dir, windowsHide: true }); p.on('close', (code) => resolve({ code, out: '' })); p.on('error', (e) => resolve({ code: -1, out: e.message })); });
    if (r.code !== 0 && !/does not exist/.test(r.out)) return { ok: false, error: r.out.trim().slice(-300) || 'The download machine could not be deleted.' };
    await fs.rm(path.join(this.dataDir, 'machines', m.id), { recursive: true, force: true });
    await fs.rm(m.outbox, { recursive: true, force: true }).catch(() => {});
    this.machines = this.machines.filter((x) => x.id !== id);
    await this.save();
    this.onEvent({ type: 'machine-deleted', id });
    return { ok: true, note: m.provider === 'sandbox' ? 'Close the Windows Sandbox window to wipe it.' : undefined };
  }

  async power(id, on) {
    const m = this.get(id);
    if (!m || m.provider === 'sandbox') return { ok: false, error: 'Windows Sandbox cannot be paused; close it to wipe it.' };
    const r = m.provider === 'multipass'
      ? await run('multipass', [on ? 'start' : 'stop', m.id])
      : await new Promise((resolve) => { const p = spawn('vagrant', [on ? 'up' : 'halt'], { cwd: m.dir, windowsHide: true }); p.on('close', (code) => resolve({ code, out: '' })); });
    this.step(m, on ? 'Ready' : 'Stopped', on ? 'ready' : 'stopped');
    return { ok: r.code === 0 };
  }
}
