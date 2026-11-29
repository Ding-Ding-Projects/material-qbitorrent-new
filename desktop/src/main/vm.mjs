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
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { downloadResumable, addBoxWithRetry, vagrantFailure, backoff } from './download.mjs';
import { appHomes, usualHome, vagrantEnv, hasBox, reuseBox } from './vagrant-home.mjs';
import { newLogin, linuxLoginScript, windowsLoginScript, signInDetails } from './login.mjs';
import { checkOvpn, linuxOpenvpnScript, LINUX_VPN_CHECK } from './ovpn.mjs';
import { UBUNTU_ISO, latestServerIso, looksLikeIso, parseDetect, isoSystem, isoVmCommands, UNSUPPORTED_ISO } from './iso.mjs';

function run(cmd, args, { input, timeout = 15 * 60_000, env, cwd } = {}) {
  return new Promise((resolve) => {
    let p;
    try { p = spawn(cmd, args, { windowsHide: true, env, cwd }); } catch (e) { return resolve({ code: -1, out: e.message }); }
    let out = '';
    const t = setTimeout(() => killTree(p), timeout);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out: e.message }); });
    p.on('close', (code) => { clearTimeout(t); resolve({ code, out }); });
    // Nothing here answers questions: a program that asks one gets "no more input" at once.
    p.stdin.on('error', () => {});
    p.stdin.end(input);
  });
}

/** The programs started by "pid", and by those, from "ps -o pid=,ppid=" output. Youngest first. */
export function descendants(table, pid) {
  const started = new Map();
  for (const line of String(table).split('\n')) {
    const [child, parent] = line.trim().split(/\s+/).map(Number);
    if (child > 0 && parent > 0) started.set(parent, [...(started.get(parent) || []), child]);
  }
  const found = [];
  const walk = (id) => { for (const c of started.get(id) || []) if (!found.includes(c) && c !== pid) { walk(c); found.push(c); } };
  walk(pid);
  return found;
}

// "vagrant" and others start further programs, which keep working (and hold files open)
// unless the whole family is ended.
export function killTree(p) {
  if (!p.pid) return void p.kill();
  if (process.platform === 'win32') return void spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }).on('error', () => p.kill());
  // Looked up before the first one ends: afterwards the others no longer point to it.
  const table = spawnSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' }).stdout || '';
  for (const id of descendants(table, p.pid)) { try { process.kill(id); } catch { /* already gone */ } }
  p.kill();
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

export function ubuntuProvision({ conf, nordvpn, token, country, hostSubnet, user = 'vagrant', fromIso = false, openvpn, login, lockUser = '' }) {
  // Plain shell provisioning for Vagrant and ISO-installed download machines (same result as cloud-init).
  const wait = fromIso ? '-o DPkg::Lock::Timeout=900 ' : '';
  const q = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;
  return `#!/bin/sh
set -e
export DEBIAN_FRONTEND=noninteractive
${fromIso ? `# A new system may still be finishing its first start and its own updates.
cloud-init status --wait >/dev/null 2>&1 || true
usermod -aG vboxsf ${user}
# On a Windows computer where VirtualBox runs on top of the Windows hypervisor, the kernel's
# RAID 6 speed test can stall a cold start for minutes. These machines do not use RAID 6.
if [ "$(findmnt -no FSTYPE /)" != btrfs ]; then
mkdir -p /etc/default/grub.d
echo 'GRUB_CMDLINE_LINUX="$GRUB_CMDLINE_LINUX module_blacklist=raid6_pq"' > /etc/default/grub.d/99-mqb.cfg
update-grub >/dev/null 2>&1
sync # a power cut right after the setup must not lose this
fi
` : ''}apt-get ${wait}update -qq && apt-get ${wait}install -y -qq qbittorrent-nox curl ca-certificates rsync >/dev/null
${login ? linuxLoginScript({ ...login, lockUser, lockWait: wait }) : ''}mkdir -p /srv/downloads /home/${user}/.config/qBittorrent
cat > /home/${user}/.config/qBittorrent/qBittorrent.conf <<'CONF'
${conf.replace(/\/outbox\//g, '/outbox/')}CONF
chown -R ${user}:${user} /srv/downloads /home/${user}/.config
cat > /etc/systemd/system/qbittorrent-nox.service <<'UNIT'
[Unit]
Description=qBittorrent-nox
After=network-online.target
[Service]
User=${user}
ExecStart=/usr/bin/qbittorrent-nox
Restart=on-failure
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload && systemctl enable --now qbittorrent-nox
${openvpn ? linuxOpenvpnScript({ ...openvpn, lockWait: wait }) : nordvpn ? `curl -fsSL https://downloads.nordcdn.com/apps/linux/install.sh -o /tmp/nordvpn-install.sh && sh /tmp/nordvpn-install.sh -n
# Answers the question about usage statistics (no) that would otherwise wait for someone.
echo n | nordvpn set analytics off >/dev/null 2>&1 || true
for n in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 ${hostSubnet || ''}; do nordvpn allowlist add subnet $n >/dev/null 2>&1 || true; done
nordvpn set killswitch on >/dev/null 2>&1 || true
${token ? `nordvpn login --token ${q(token)} >/dev/null 2>&1 && nordvpn connect --group P2P ${country ? q(country) : ''} || echo "NordVPN sign-in failed"` : ''}
` : ''}touch /var/lib/mqb-ready
`;
}

export function ubuntuCloudInit({ conf, nordvpn, token, country, openvpn, login }) {
  const indent = (s) => s.split('\n').map((l) => `      ${l}`).join('\n');
  const vpnScript = openvpn ? `#!/bin/sh\nset -e\nexport DEBIAN_FRONTEND=noninteractive\n${linuxOpenvpnScript(openvpn)}` : '';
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
${login ? `  - path: /root/mqb-login.sh
    permissions: '0700'
    content: |
${indent(`#!/bin/sh\nset -e\nexport DEBIAN_FRONTEND=noninteractive\n${linuxLoginScript(login)}`)}
` : ''}${openvpn ? `  - path: /root/mqb-vpn.sh
    permissions: '0700'
    content: |
${indent(vpnScript)}
` : ''}runcmd:
  - mkdir -p /srv/downloads /outbox && chown ubuntu:ubuntu /srv/downloads /outbox
  - chown -R ubuntu:ubuntu /home/ubuntu/.config
  - systemctl daemon-reload && systemctl enable --now qbittorrent-nox
${login ? '  - sh /root/mqb-login.sh && rm -f /root/mqb-login.sh\n' : ''}${openvpn ? '  - sh /root/mqb-vpn.sh\n' : nordvpn ? `  - sh -c 'curl -fsSL https://downloads.nordcdn.com/apps/linux/install.sh -o /tmp/nordvpn-install.sh && sh /tmp/nordvpn-install.sh -n'
  - usermod -aG nordvpn ubuntu || true
  - sh -c 'for n in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16; do nordvpn allowlist add subnet $n; done; nordvpn set killswitch on' || true
${token ? `  - sh -c 'nordvpn login --token ${token} && nordvpn connect --group P2P ${country || ''}' || true
` : ''}` : ''}  - touch /var/lib/mqb-ready
`;
}

// Fully automatic NordVPN for Windows download machines: OpenVPN with NordVPN service
// credentials, the recommended P2P server, and a firewall kill switch that only
// allows the VPN, the LAN and the host.
export function windowsVpnScript({ user, pass, country, ovpn }) {
  const esc = (v) => String(v).replace(/'/g, "''");
  // With the user's own profile nothing is looked up; otherwise NordVPN's recommended server is used.
  const own = ovpn ? checkOvpn(ovpn) : null;
  if (own && !own.ok) throw new Error(own.error);
  return `$ov = Join-Path $env:TEMP 'openvpn.msi'
Invoke-WebRequest -UseBasicParsing -Uri 'https://swupdate.openvpn.org/community/releases/OpenVPN-2.6.12-I001-amd64.msi' -OutFile $ov
Start-Process msiexec.exe -ArgumentList '/i', $ov, '/quiet', '/norestart', 'ADDLOCAL=OpenVPN.Service,OpenVPN,Drivers.TAPWindows6,Drivers.Wintun' -Wait
$cfgDir = 'C:\\Program Files\\OpenVPN\\config-auto'
New-Item -ItemType Directory -Force -Path $cfgDir | Out-Null
${own ? `$srv = '${own.remotes[0].host}'
Set-Content -Path "$cfgDir\\nord.ovpn" -Value @'
${own.config}auth-user-pass nord.auth
'@
` : `$filter = 'filters[servers_groups][identifier]=legacy_p2p&limit=1'
${country ? `$c = (Invoke-RestMethod 'https://api.nordvpn.com/v1/servers/countries') | Where-Object { $_.name -eq '${esc(country)}' -or $_.code -eq '${esc(country)}' } | Select-Object -First 1
if ($c) { $filter = "filters[country_id]=$($c.id)&" + $filter }
` : ''}$srv = (Invoke-RestMethod "https://api.nordvpn.com/v1/servers/recommendations?$filter")[0].hostname
Invoke-WebRequest -UseBasicParsing -Uri "https://downloads.nordcdn.com/configs/files/ovpn_udp/servers/$srv.udp.ovpn" -OutFile "$cfgDir\\nord.ovpn"
(Get-Content "$cfgDir\\nord.ovpn") -replace '^auth-user-pass.*$', 'auth-user-pass nord.auth' | Set-Content "$cfgDir\\nord.ovpn"
`}Set-Content -Path "$cfgDir\\nord.auth" -Value @('${esc(user)}', '${esc(pass)}')
Restart-Service OpenVPNService -ErrorAction SilentlyContinue
Start-Sleep -Seconds 15
# Kill switch: block all outbound traffic except the tunnel, the LAN and DNS to the tunnel.
netsh advfirewall set allprofiles firewallpolicy blockinbound,blockoutbound | Out-Null
New-NetFirewallRule -DisplayName 'MQB allow LAN' -Direction Outbound -RemoteAddress LocalSubnet,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16 -Action Allow | Out-Null
New-NetFirewallRule -DisplayName 'MQB allow OpenVPN' -Direction Outbound -Program 'C:\\Program Files\\OpenVPN\\bin\\openvpn.exe' -Action Allow | Out-Null
$tun = Get-NetAdapter | Where-Object { $_.InterfaceDescription -match 'TAP|Wintun|OpenVPN' } | Select-Object -First 1
if ($tun) { New-NetFirewallRule -DisplayName 'MQB allow tunnel' -Direction Outbound -InterfaceAlias $tun.Name -Action Allow | Out-Null }
New-NetFirewallRule -DisplayName 'MQB allow Web UI in' -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow | Out-Null
Note "NordVPN connected to $srv with the kill switch on"
`;
}

export function windowsSetupScript({ conf, nordvpn, vpn, login, outboxPath = 'C:\\Users\\WDAGUtilityAccount\\Desktop\\outbox', setupPath = 'C:\\Users\\WDAGUtilityAccount\\Desktop\\setup' }) {
  return `$ErrorActionPreference = 'Continue'
$out = '${outboxPath}'
$log = Join-Path $out 'setup.log'
function Note($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format s), $m) }
Note 'Preparing the download machine'
${login ? windowsLoginScript(login) : ''}New-Item -ItemType Directory -Force -Path 'C:\\downloads' | Out-Null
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

export function vagrantfile({ os: kind, provider, cpus, memoryGb, outbox, port, sshPort }) {
  const box = kind === 'windows' ? 'gusztavvargadr/windows-11' : 'bento/ubuntu-24.04';
  const pv = { virtualbox: 'virtualbox', vmware: 'vmware_desktop', hyperv: 'hyperv' }[provider];
  const rb = (v) => JSON.stringify(String(v));
  return `Vagrant.configure("2") do |config|
  config.vm.box = ${rb(box)}
  config.vm.boot_timeout = 1800
  ${kind === 'windows' ? 'config.vm.communicator = "winrm"\n  config.vm.guest = :windows' : ''}
  config.vm.network "forwarded_port", guest: 8080, host: ${port}, host_ip: "127.0.0.1"
${sshPort && kind !== 'windows' ? `  config.vm.network "forwarded_port", guest: 22, host: ${sshPort}, host_ip: "127.0.0.1", id: "ssh"\n` : ''}  config.vm.synced_folder ".", "/vagrant", disabled: true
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
  constructor({ dir, onEvent, detect, vagrantHome, oldVagrantHome }) {
    this.dir = dir;
    // Without a folder of its own (as in some tests) the usual Vagrant folder is used.
    this.homes = vagrantHome ? appHomes(vagrantHome) : [];
    this.oldHome = oldVagrantHome ?? usualHome();
    this.detect = detect ?? detectIso;
    this.pending = new Map(); // id -> running download
    this.inUse = () => false;
    this.onEvent = onEvent ?? (() => {});
    this.jobs = new Map(); // id -> { pct, bytes, total, state, error }
    this.meta = {};
  }
  get metaFile() { return path.join(this.dir, 'images.json'); }
  async load() { await fs.mkdir(this.dir, { recursive: true }); try { this.meta = JSON.parse(await fs.readFile(this.metaFile, 'utf8')); } catch { this.meta = {}; } }
  async #saveMeta() { await fs.writeFile(this.metaFile, JSON.stringify(this.meta, null, 2)); }
  #progress(id, patch) { const j = { ...(this.jobs.get(id) || {}), ...patch }; this.jobs.set(id, j); this.onEvent({ type: 'image', id, ...j }); }
  /** The app folder that holds this box, or null. */
  async boxHome(box, provider) {
    for (const home of this.homes) if (await hasBox(home, box, provider)) return home;
    return null;
  }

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
        const cached = this.homes.length ? !!(await this.boxHome(box, prov)) : new RegExp(`${box.replace('/', '\\/')}.*${prov}`).test(have) || (have.includes(box) && have.includes(prov) && this.meta[id]?.cached);
        out.push({ id, name: `${os === 'windows' ? 'Windows 11' : 'Ubuntu 24.04'} box for ${prov === 'vmware_desktop' ? 'VMware' : prov === 'hyperv' ? 'Hyper-V' : 'VirtualBox'}`, kind: 'box', os, provider: prov, cached: !!cached, at: this.meta[id]?.at || null, job: this.jobs.get(id) || null, available: boxes.code === 0 });
      }
    }
    for (const iso of this.isos()) out.push({ ...iso, kind: 'iso', job: this.jobs.get(iso.id) || null });
    // ISO files still being copied have no cache entry yet.
    for (const [id, job] of this.jobs) if (id.startsWith('iso-') && !this.meta[id]) out.push({ id, name: job.name, kind: 'iso', custom: true, cached: false, job });
    return out;
  }

  /** The Ubuntu installer the app downloads by itself, then the ISO files the user added. */
  isos() {
    const entry = (id, name, custom) => {
      const m = this.meta[id] || {};
      const cached = !!this.isoPath(id);
      return { id, name, custom, os: custom ? m.os || null : 'ubuntu', version: m.version || '', cached, size: cached ? m.size || 0 : 0, at: m.at || null };
    };
    return [entry(UBUNTU_ISO.id, UBUNTU_ISO.name, false), ...Object.entries(this.meta).filter(([, m]) => m.custom).map(([id, m]) => entry(id, m.name, true))];
  }

  isoPath(id) {
    const m = this.meta[id];
    if (!m?.verified || !(m.custom || id === UBUNTU_ISO.id)) return null;
    const file = path.join(this.dir, m.file);
    return fssync.existsSync(file) ? file : null;
  }

  /** Copies an ISO file chosen by the user into the image cache. */
  async addIso(source) {
    if (!/\.iso$/i.test(String(source))) return { ok: false, error: 'Choose a file that ends in .iso.' };
    const st = await fs.stat(source).catch(() => null);
    if (!st?.isFile() || !(await looksLikeIso(source).catch(() => false))) return { ok: false, error: 'That file is not a disc image (ISO).' };
    // Without VirtualBox the system is not known yet; it is checked when the first machine is made.
    const found = await this.detect(source);
    if (found && !isoSystem(found)) return { ok: false, error: UNSUPPORTED_ISO };
    const id = `iso-${crypto.randomBytes(4).toString('hex')}`;
    const file = `${id}.iso`;
    const target = path.join(this.dir, file);
    const part = `${target}.part`;
    const name = path.basename(source);
    try {
      this.#progress(id, { state: 'downloading', verb: 'Copying', name, pct: 0, bytes: 0, total: st.size, error: null });
      const hash = crypto.createHash('sha256');
      let got = 0; let last = 0;
      const count = async function* (chunks) {
        for await (const chunk of chunks) {
          hash.update(chunk);
          got += chunk.length;
          if (Date.now() - last > 500) { last = Date.now(); this.#progress(id, { bytes: got, pct: Math.floor((got / st.size) * 100) }); }
          yield chunk;
        }
      }.bind(this);
      await pipeline(fssync.createReadStream(source), count, fssync.createWriteStream(part));
      const sha256 = hash.digest('hex');
      const same = Object.keys(this.meta).find((other) => this.meta[other].sha256 === sha256 && this.isoPath(other));
      if (same) {
        await fs.rm(part, { force: true });
        this.jobs.delete(id);
        this.onEvent({ type: 'image', id, state: 'removed' });
        return { ok: true, id: same, already: true };
      }
      await fs.rename(part, target);
      this.meta[id] = { custom: true, name, file, size: got, sha256, verified: true, os: found ? isoSystem(found) : null, osType: found?.osType || '', version: found?.version || '', at: new Date().toISOString() };
      await this.#saveMeta();
      this.#progress(id, { state: 'done', pct: 100, bytes: got });
      return { ok: true, id };
    } catch (e) {
      await fs.rm(part, { force: true }).catch(() => {});
      const error = e.code === 'ENOSPC' ? 'There is not enough disk space for a copy of this ISO.' : e.message;
      this.#progress(id, { state: 'failed', error });
      return { ok: false, error };
    }
  }

  /** Downloads the ISO if needed and returns what VirtualBox needs to install it. */
  async ensureIso(id) {
    if (id === UBUNTU_ISO.id && !this.isoPath(id)) {
      const r = await this.#fetchVerified(id, async () => {
        const iso = latestServerIso(await (await fetch(`${UBUNTU_ISO.base}/SHA256SUMS`)).text());
        if (!iso) throw new Error('Could not read the image checksum list.');
        return { base: UBUNTU_ISO.base, ...iso };
      });
      if (!r.ok) return r;
    }
    const file = this.isoPath(id);
    if (!file) return { ok: false, error: 'That ISO is no longer in the image cache. Add it again.' };
    const m = this.meta[id];
    if (!m.osType) {
      const found = await this.detect(file);
      if (!found) return { ok: false, error: 'VirtualBox could not read the ISO.' };
      if (!isoSystem(found)) return { ok: false, error: UNSUPPORTED_ISO };
      Object.assign(m, { os: isoSystem(found), osType: found.osType, version: found.version });
      await this.#saveMeta();
    }
    return { ok: true, path: file, os: m.os, osType: m.osType };
  }

  downloadUbuntu() {
    return this.#fetchVerified(UBUNTU_IMG.id, async () => {
      const sums = await (await fetch(`${UBUNTU_IMG.base}/SHA256SUMS`)).text();
      const want = sums.split('\n').find((l) => l.trim().endsWith(UBUNTU_IMG.file))?.split(/\s+/)[0];
      if (!want) throw new Error('Could not read the image checksum list.');
      return { base: UBUNTU_IMG.base, file: UBUNTU_IMG.file, sha256: want };
    });
  }

  // One download per image at a time; a second caller waits for the one already running.
  #fetchVerified(id, source) {
    let job = this.pending.get(id);
    if (!job) { job = this.#fetchNow(id, source).finally(() => this.pending.delete(id)); this.pending.set(id, job); }
    return job;
  }

  // Resumable download, checked against its published SHA-256 before it is kept.
  async #fetchNow(id, source) {
    this.#progress(id, { state: 'downloading', pct: 0, error: null, detail: null });
    try {
      let found;
      for (let attempt = 1; !found; attempt++) {
        try { found = await source(); } catch (e) { if (attempt >= 4) throw e; await new Promise((res) => setTimeout(res, backoff(attempt))); }
      }
      const { base, file, sha256: want } = found;
      const target = path.join(this.dir, file);
      if (this.meta[id]?.sha256 === want && fssync.existsSync(target)) { this.#progress(id, { state: 'done', pct: 100 }); return { ok: true, cached: true }; }
      const part = `${target}.part`;
      const started = Date.now(); const window = []; let startBytes = null; let last = 0; let got = 0;
      for (let round = 1; ; round++) {
        const r = await downloadResumable({
          url: `${base}/${file}`, part,
          onStart: ({ bytes, total }) => { startBytes ??= bytes; this.#progress(id, { state: 'downloading', bytes, total, resumedFrom: bytes, startedAt: new Date(started).toISOString(), source: new URL(base).host }); },
          onData: ({ bytes, total }) => {
            if (Date.now() - last <= 500) return;
            last = Date.now();
            window.push([last, bytes]); while (window.length > 10) window.shift();
            const [t0, b0] = window[0];
            const speed = last > t0 ? Math.max(0, ((bytes - b0) / (last - t0)) * 1000) : 0;
            const avg = last > started ? ((bytes - startBytes) / (last - started)) * 1000 : 0;
            this.#progress(id, { state: 'downloading', bytes, total, pct: total ? Math.floor((bytes / total) * 100) : 0, speed, avgSpeed: avg, eta: speed > 0 && total ? Math.round((total - bytes) / speed) : null, elapsed: Math.round((last - started) / 1000), detail: null });
          },
          onRetry: ({ attempt }) => { window.length = 0; this.#progress(id, { state: 'downloading', speed: 0, eta: null, detail: `The connection dropped. Resuming from where it stopped (try ${attempt}).` }); },
        });
        got = r.bytes;
        this.#progress(id, { state: 'verifying', pct: 100, bytes: got, total: got, speed: 0, eta: null, detail: 'Checking SHA-256 against Canonical SHA256SUMS' });
        const hash = crypto.createHash('sha256');
        await new Promise((resolve, reject) => fssync.createReadStream(part).on('data', (d) => hash.update(d)).on('end', resolve).on('error', reject));
        if (hash.digest('hex') === want) break;
        await fs.rm(part, { force: true });
        // A file put together from pieces gets one fresh download; a whole one that is wrong does not.
        if (round > 1 || (r.attempts === 1 && !r.resumedFrom)) throw new Error('The downloaded image did not match its checksum and was deleted. Try again.');
      }
      await fs.rename(part, target);
      this.meta[id] = { sha256: want, verified: true, file, size: got, at: new Date().toISOString() };
      await this.#saveMeta();
      this.#progress(id, { state: 'done', pct: 100, sha256: want, detail: `Verified SHA-256 ${want.slice(0, 16)}…` });
      return { ok: true };
    } catch (e) {
      this.#progress(id, { state: 'failed', error: e.message });
      return { ok: false, error: e.message };
    }
  }

  // One "vagrant box add" per box at a time: a second one cannot use the same download file,
  // so a second caller waits for the first.
  addBox(os, provider) {
    const box = BOXES[os];
    if (!box) return Promise.resolve({ ok: false, error: 'Unknown system.' });
    const id = `${box}@${provider}`;
    let job = this.pending.get(id);
    if (!job) { job = this.#addBoxNow(id, box, provider).finally(() => this.pending.delete(id)); this.pending.set(id, job); }
    return job;
  }

  async #addBoxNow(id, box, provider) {
    this.#progress(id, { state: 'downloading', pct: 0, error: null, detail: null });
    const done = async (home) => {
      this.meta[id] = { cached: true, at: new Date().toISOString() };
      await this.#saveMeta();
      this.#progress(id, { state: 'done', pct: 100, detail: null });
      return { ok: true, ...(home ? { home } : {}) };
    };
    const have = await this.boxHome(box, provider);
    if (have) return done(have);
    // A box downloaded before, for example by hand, is taken over instead of downloaded again.
    if (this.homes.length && (await reuseBox(this.oldHome, this.homes[0], box, provider))) return done(this.homes[0]);
    const homes = this.homes.length ? this.homes : [undefined];
    let r;
    for (const [i, home] of homes.entries()) {
      const last = i === homes.length - 1;
      r = await addBoxWithRetry(({ clean }) => this.runBoxAdd(id, box, provider, clean, home), {
        // A folder another Vagrant holds is left alone; only the last one is waited for.
        busyTries: last ? 120 : 0,
        onRetry: ({ why, attempt }) => this.#progress(id, { state: 'downloading', detail: why === 'busy' ? 'Another Vagrant is downloading this box. Waiting for it to finish.' : why === 'restart' ? 'The part already downloaded could not be continued, so the download starts again.' : `The connection dropped. Resuming from where it stopped (try ${attempt}).` }),
      });
      if (r.ok) return done(home);
      if (last || vagrantFailure(r.out) !== 'busy') break;
      this.#progress(id, { state: 'downloading', pct: 0, detail: 'Another Vagrant is using this download folder, so another folder is used.' });
    }
    const error = r.out.trim().split('\n').slice(-3).join(' ').slice(0, 400) || 'The box could not be downloaded.';
    this.#progress(id, { state: 'failed', error });
    return { ok: false, error };
  }

  // Without "--clean", Vagrant continues a download that was cut off.
  runBoxAdd(id, box, provider, clean, home) {
    return new Promise((resolve) => {
      const p = spawn('vagrant', ['box', 'add', box, '--provider', provider, ...(clean ? ['--clean'] : [])], { windowsHide: true, env: vagrantEnv(home) });
      let out = ''; let pct = 0; let last = 0;
      const feed = (d) => {
        out = (out + d).slice(-20_000);
        const t = String(d);
        const m = /Progress: (\d+)%(?: \(Rate: ([^,]+), Estimated time remaining: ([^)]+)\))?/.exec(t);
        if (m) { pct = Math.max(pct, +m[1]); if (Date.now() - last > 500) { last = Date.now(); this.#progress(id, { state: 'downloading', pct: +m[1], rateText: m[2]?.trim(), etaText: m[3]?.trim(), source: 'Vagrant Cloud', detail: null }); } }
        else if (/Successfully added box/i.test(t)) this.#progress(id, { state: 'verifying', detail: 'Box added and checked by Vagrant' });
        else if (/Adding box|Downloading:/i.test(t)) this.#progress(id, { detail: t.trim().split('\n').pop().replace(/^==> [^:]+: /, '').slice(0, 160) });
      };
      p.stdout.on('data', feed); p.stderr.on('data', feed);
      p.on('error', (e) => resolve({ ok: false, out: e.message, pct }));
      p.on('close', (code) => resolve({ ok: code === 0 || /already exists/i.test(out), out, pct }));
    });
  }

  async ensure(os, provider, iso) {
    if (provider === 'virtualbox' && iso) return this.ensureIso(iso);
    if (provider === 'multipass') return this.ubuntuPath() ? { ok: true } : this.downloadUbuntu();
    if (provider === 'sandbox') return { ok: true };
    const pv = { virtualbox: 'virtualbox', vmware: 'vmware_desktop', hyperv: 'hyperv' }[provider];
    const id = `${BOXES[os]}@${pv}`;
    if (!this.homes.length) return this.meta[id]?.cached ? { ok: true } : this.addBox(os, pv);
    const home = await this.boxHome(BOXES[os], pv);
    return home ? { ok: true, home } : this.addBox(os, pv);
  }

  async remove(id) {
    if (id === UBUNTU_ISO.id || this.meta[id]?.custom) {
      if (this.inUse(id)) return { ok: false, error: 'A download machine is being installed from this ISO. Wait until it is ready.' };
      if (this.meta[id]?.file) await fs.rm(path.join(this.dir, this.meta[id].file), { force: true });
      delete this.meta[id];
      this.jobs.delete(id);
      await this.#saveMeta();
      return { ok: true };
    }
    if (id === UBUNTU_IMG.id) { await fs.rm(path.join(this.dir, UBUNTU_IMG.file), { force: true }); delete this.meta[id]; await this.#saveMeta(); return { ok: true }; }
    const [box, prov] = id.split('@');
    if (!Object.values(BOXES).includes(box)) return { ok: false, error: 'Unknown image.' };
    let r = { code: 0, out: '' };
    const homes = this.homes.length ? [] : [undefined];
    for (const home of this.homes) if (await hasBox(home, box, prov)) homes.push(home);
    for (const home of homes) {
      const one = await run('vagrant', ['box', 'remove', box, '--provider', prov, '--all', '--force'], { env: vagrantEnv(home) });
      if (one.code !== 0 && !/not installed/i.test(one.out)) r = one;
    }
    delete this.meta[id]; await this.#saveMeta();
    return { ok: r.code === 0, error: r.code === 0 ? undefined : r.out.slice(-200) };
  }

  async size() {
    const up = this.ubuntuPath();
    return up ? (await fs.stat(up)).size : 0;
  }
}

/** What VirtualBox finds on an ISO, or null when VirtualBox cannot be run. */
async function detectIso(file) {
  refreshToolPath();
  // VBoxManage can report an error code and still describe the ISO, so the text decides.
  const r = await run('VBoxManage', ['unattended', 'detect', `--iso=${file}`, '--machine-readable'], { timeout: 120_000 });
  return r.code === -1 ? null : parseDetect(r.out);
}

const WINGET = {
  multipass: 'Canonical.Multipass',
  vagrant: 'Hashicorp.Vagrant',
  virtualbox: 'Oracle.VirtualBox',
  vmwareUtility: 'HashiCorp.VagrantVMwareUtility',
};
const BREW = { multipass: ['--cask', 'multipass'], vagrant: ['--cask', 'vagrant'], virtualbox: ['--cask', 'virtualbox'], vmwareUtility: ['--cask', 'vagrant-vmware-utility'] };

// winget result codes ("winget error <code>" explains each one).
// Already installed, with nothing newer to install.
const WINGET_PRESENT = [0x8a15002b, 0x8a150061, 0x8a15010d];
// Installed, and a restart finishes the setup.
const WINGET_RESTART_AFTER = [0x8a150109, 0x8a15010b];
// Not installed: a restart is needed first.
const WINGET_RESTART_FIRST = 0x8a15010a;

export function wingetResult(code, out = '') {
  // The code is null when the install was stopped for taking too long.
  const c = code === null ? null : code >>> 0;
  if (c === WINGET_RESTART_FIRST) return { ok: false, out: 'Restart your computer, then try again.' };
  return { ok: c === 0 || WINGET_PRESENT.includes(c) || WINGET_RESTART_AFTER.includes(c), out: out.slice(-400) };
}

/** Folders where the download machine tools are installed by default. */
export function toolDirs(platform = process.platform, env = process.env) {
  if (platform === 'darwin') return ['/opt/homebrew/bin', '/usr/local/bin'];
  if (platform !== 'win32') return [];
  const pf = env.ProgramFiles || 'C:\\Program Files';
  const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  return [`${pf}\\Vagrant\\bin`, `${pf}\\Oracle\\VirtualBox`, `${pf}\\Multipass\\bin`, `${pf}\\VMware\\VMware Workstation`, `${pf86}\\VMware\\VMware Workstation`];
}

/** Where VMware Workstation puts "vmrun": newer versions use the 64-bit program folder. */
export function vmrunPaths(env = process.env) {
  return [env.ProgramFiles || 'C:\\Program Files', env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'].map((base) => `${base}\\VMware\\VMware Workstation\\vmrun.exe`);
}
const anyExists = async (files) => (await Promise.all(files.map(exists))).some(Boolean);

export function addToPath(current, dirs, platform = process.platform) {
  const sep = platform === 'win32' ? ';' : ':';
  const key = (d) => (platform === 'win32' ? d.toLowerCase() : d).replace(/[\\/]+$/, '');
  const parts = String(current || '').split(sep).filter(Boolean);
  const have = new Set(parts.map(key));
  return [...parts, ...dirs.filter((d) => !have.has(key(d)))].join(sep);
}

// An installer changes PATH only for programs started afterwards, so this app can
// still have the old list. Mac apps opened from Finder also miss the Homebrew folders.
function refreshToolPath() {
  const found = toolDirs().filter((d) => fssync.existsSync(d));
  if (found.length) process.env.PATH = addToPath(process.env.PATH, found);
}

/** The disc drives of a VirtualBox machine that hold a disc, from "showvminfo --machinereadable". */
export function discSlots(info) {
  return [...String(info).matchAll(/^"([^"\r\n]+)-(\d+)-(\d+)"="[^\r\n]*\.v?iso"\s*$/gim)].map(([, controller, port, device]) => ({ controller, port, device }));
}

export class MachineManager {
  constructor({ dataDir, onEvent, getSavePath, getVpn, getLogin, images }) {
    this.images = images;
    this.getLogin = getLogin ?? (() => ({}));
    this.dataDir = dataDir;
    this.onEvent = onEvent ?? (() => {});
    this.getSavePath = getSavePath;
    this.getVpn = getVpn ?? (() => ({}));
    this.file = path.join(dataDir, 'machines.json');
    this.machines = [];
    this.timer = null;
    this.tokenTried = new Map(); // machine id -> the saved token last tried there
    this.procs = new Map(); // machine id -> the setup program running for it
    this.deleting = new Set();
    if (images) images.inUse = (id) => this.machines.some((m) => m.iso === id && m.state === 'working');
  }

  async load() {
    refreshToolPath();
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
    refreshToolPath();
    const win = process.platform === 'win32';
    const sandboxExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsSandbox.exe');
    const vbox = (await this.#has('VBoxManage', ['--version'])) || (win && (await exists('C:\\Program Files\\Oracle\\VirtualBox\\VBoxManage.exe')));
    const vmware = (await this.#has('vmrun', [])) || (win && (await anyExists(vmrunPaths()))) || (process.platform === 'darwin' && (await exists('/Applications/VMware Fusion.app')));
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
      return wingetResult(r.code, r.out);
    }
    if (process.platform === 'darwin' && BREW[tool]) {
      const r = await run('brew', ['install', ...BREW[tool]], { timeout: 30 * 60_000 });
      return { ok: r.code === 0, out: r.out.slice(-400) };
    }
    return { ok: false, out: 'Install it with your package manager, then try again.' };
  }

  async #ensure(m, provider) {
    const t = await this.tools();
    const need = provider === 'multipass' ? ['multipass'] : provider === 'sandbox' ? [] : m.iso ? ['virtualbox'] : ['vagrant', ...(provider === 'virtualbox' ? ['virtualbox'] : [])];
    if (provider === 'sandbox' && !t.sandbox) throw new Error('Windows Sandbox is not turned on. Turn on the Windows feature "Windows Sandbox", restart, then try again.');
    if (provider === 'vmware' && !t.vmware) throw new Error('VMware Workstation (Windows/Linux) or VMware Fusion (Mac) is needed for this provider. Install it, then try again.');
    if (provider === 'hyperv' && !t.hyperv) throw new Error('Hyper-V is not turned on. Turn on the Windows feature "Hyper-V", restart, then try again.');
    for (const tool of need) {
      if (t[tool]) continue;
      this.step(m, `Installing ${tool} automatically`);
      const r = await this.install(tool);
      if (!r.ok) throw new Error(`Could not install ${tool} automatically: ${r.out}`);
      if (!(await this.tools())[tool]) throw new Error(`${tool} is installed, but the app cannot run it yet. Restart your computer, then try again.`);
    }
    if (provider === 'multipass' && process.platform === 'win32') await run('multipass', ['set', 'local.privileged-mounts=true']);
  }

  /** The sign-in of one machine, asked for only when the user wants to see it. */
  signIn(id) { const m = this.get(id); return m ? { ok: true, ...signInDetails(m) } : { ok: false, error: 'No such download machine.' }; }
  // Vagrant keeps its plugins in the same folder as its boxes.
  async #vmwarePlugin(m) {
    const env = vagrantEnv(m.vagrantHome);
    const plugins = (await run('vagrant', ['plugin', 'list'], { env })).out;
    if (/vagrant-vmware-desktop/.test(plugins)) return;
    this.step(m, 'Installing the Vagrant VMware plugin');
    await this.install('vmwareUtility');
    const r = await run('vagrant', ['plugin', 'install', 'vagrant-vmware-desktop'], { timeout: 20 * 60_000, env });
    if (r.code !== 0) throw new Error(`Could not install the Vagrant VMware plugin: ${r.out.slice(-300)}`);
  }

  // False once the machine is deleted or being deleted: its setup must then stop.
  #alive(m) { return this.machines.includes(m) && !this.deleting.has(m.id); }

  list() { return this.machines.map(({ password, guestPassword, login, log, ...m }) => ({ ...m, log: (log || []).slice(-8), steps: m.steps || [] })); }
  get(id) { return this.machines.find((x) => x.id === id) || null; }

  async create({ os: kind = 'ubuntu', provider = 'multipass', disposable = true, nordvpn = false, cpus = 2, memoryGb = kind === 'windows' ? 4 : 2, diskGb = 40, purpose = 'shared', name = '', iso = '' } = {}) {
    const image = iso ? this.images?.isos().find((x) => x.id === iso) : null;
    if (iso && provider !== 'virtualbox') return { ok: false, error: 'Installing from an ISO needs VirtualBox. Choose VirtualBox as the provider.' };
    if (iso && !image) return { ok: false, error: 'That ISO is no longer in the image cache. Choose another one.' };
    if (image?.os) kind = image.os;
    if (provider === 'multipass' && kind !== 'ubuntu') return { ok: false, error: 'Multipass makes Ubuntu download machines. Choose VirtualBox, VMware, Hyper-V or Windows Sandbox for Windows.' };
    if (provider === 'sandbox' && kind !== 'windows') return { ok: false, error: 'Windows Sandbox makes Windows download machines only.' };
    // With the OpenVPN choice, everything it needs must be saved before a machine is made.
    const saved = nordvpn ? this.getVpn() : {};
    const openvpn = saved.method === 'openvpn';
    if (openvpn && !saved.ovpn) return { ok: false, error: 'Add your OpenVPN file in NordVPN details first.' };
    if (openvpn && !(saved.serviceUser && saved.servicePass) && !saved.token) return { ok: false, error: 'Save your NordVPN service username and password in NordVPN details first.' };
    const id = `mqb-${kind}-${crypto.randomBytes(3).toString('hex')}`;
    const outbox = path.join(this.dataDir, 'outbox', id);
    await fs.mkdir(outbox, { recursive: true });
    const m = { id, name: name || `${kind === 'windows' ? 'Windows' : 'Ubuntu'} ${provider}`, os: kind, provider, disposable: provider === 'sandbox' ? true : !!disposable, nordvpn: !!nordvpn, purpose, outbox, username: 'mqb', password: crypto.randomBytes(12).toString('base64url'), url: null, state: 'working', message: 'Starting', createdAt: new Date().toISOString(), copied: 0, cpus, memoryGb, diskGb, ...(iso ? { iso, isoName: image.name } : {}), ...(openvpn ? { vpnMethod: 'openvpn' } : {}), ...(provider === 'sandbox' ? {} : { login: newLogin(kind, this.getLogin()) }) };
    this.machines.push(m);
    await this.save();
    this.#build(m).catch((e) => { if (this.#alive(m)) this.step(m, e.message, 'failed'); });
    return { ok: true, id };
  }

  async #build(m) {
    await this.#ensure(m, m.provider);
    if (!this.#alive(m)) return;
    if (m.iso) {
      this.step(m, 'Getting the installer ISO (downloaded once, then reused from the cache)');
      const r = await this.images.ensureIso(m.iso);
      if (!r.ok) throw new Error(`Could not get the installer ISO: ${r.error}`);
      return this.#createFromIso(m, r);
    }
    if (this.images && m.provider !== 'sandbox') {
      this.step(m, 'Getting the system image (downloaded once, then reused from the cache)');
      const r = await this.images.ensure(m.os, m.provider);
      if (!r.ok) throw new Error(`Could not get the system image: ${r.error}`);
      if (r.home) m.vagrantHome = r.home;
    }
    if (!this.#alive(m)) return;
    if (m.provider === 'vmware') await this.#vmwarePlugin(m);
    if (m.provider === 'multipass') return this.#createMultipass(m);
    if (m.provider === 'sandbox') return this.#createSandbox(m);
    return this.#createVagrant(m);
  }

  async #vpn(m) {
    if (!m.nordvpn) return {};
    const v = this.getVpn();
    let user = v.serviceUser; let pass = v.servicePass;
    const own = m.vpnMethod === 'openvpn';
    if ((m.os === 'windows' || own) && v.token && !user) {
      // NordVPN gives the service credentials for an access token, so a token alone is enough.
      try {
        const r = await fetch('https://api.nordvpn.com/v1/users/services/credentials', { headers: { Authorization: `Basic ${Buffer.from(`token:${v.token}`).toString('base64')}` }, signal: AbortSignal.timeout(20_000) });
        if (r.ok) { const j = await r.json(); user = j.username; pass = j.password; }
      } catch { /* fall through: setup reports the missing credentials */ }
    }
    if (!own) return { token: v.token, country: v.country, user, pass };
    if (!v.ovpn || !user || !pass) throw new Error('The OpenVPN file or the service login is missing. Check NordVPN details, then create the machine again.');
    // The access token stays on this computer: the profile signs in with the service login.
    return { user, pass, ovpn: v.ovpn, openvpn: { config: v.ovpn, user, pass } };
  }

  async #vbox(args, timeout = 10 * 60_000) {
    const r = await run('VBoxManage', args, { timeout });
    if (r.code !== 0) throw new Error(`VirtualBox could not ${args[0] === 'unattended' ? 'start the installation' : 'set up the download machine'}: ${r.out.trim().slice(-300)}`);
    return r.out;
  }

  async #vmInfo(m) { return (await run('VBoxManage', ['showvminfo', m.vm, '--machinereadable'], { timeout: 60_000 })).out; }

  // Runs one "VBoxManage guestcontrol" command as root. The password goes through a short-lived file.
  async #guest(m, command, args, timeout = 120_000) {
    const dir = path.join(this.dataDir, 'machines', m.id);
    const file = path.join(dir, `guest-${crypto.randomBytes(4).toString('hex')}`);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(file, m.guestPassword, { mode: 0o600 });
    try { return await run('VBoxManage', ['guestcontrol', m.vm, command, '--username', 'root', '--passwordfile', file, ...args], { timeout }); }
    finally { await fs.rm(file, { force: true }); }
  }

  // Waits for an installation to get far enough, and stops early if the machine switched itself off.
  async #waitInstall(m, ready, minutes = 90) {
    const started = Date.now();
    let off = 0;
    while (Date.now() - started < minutes * 60_000) {
      if (!this.machines.includes(m)) throw new Error('The download machine was deleted.');
      if (await ready()) return;
      off = /^VMState="(poweroff|aborted|gurumeditation)"/m.test(await this.#vmInfo(m)) ? off + 1 : 0;
      if (off > 2) throw new Error('The installation stopped because the virtual machine switched off. Open VirtualBox to see why.');
      const mins = Math.floor((Date.now() - started) / 60_000);
      m.message = `Installing the system from the ISO (${mins} min so far, this usually takes 10 to 40 minutes)`;
      this.onEvent({ type: 'machine', id: m.id, state: 'working', message: m.message });
      await new Promise((res) => setTimeout(res, 15_000));
    }
    throw new Error(`The installation did not finish in ${minutes} minutes. Open VirtualBox to see where it stopped.`);
  }

  async #createFromIso(m, image) {
    m.os = image.os;
    const windows = m.os === 'windows';
    // Windows setup refuses less memory or disk space than this.
    if (windows) { m.memoryGb = Math.max(m.memoryGb, 4); m.diskGb = Math.max(m.diskGb, 64); }
    const dir = path.join(this.dataDir, 'machines', m.id);
    const setupDir = path.join(dir, 'setup');
    await fs.mkdir(setupDir, { recursive: true });
    const port = 18000 + Math.floor(Math.random() * 2000);
    const v = await this.#vpn(m);
    m.guestPassword = crypto.randomBytes(12).toString('base64url');
    m.login ||= newLogin(m.os, this.getLogin());
    const sshPort = windows ? 0 : port + 2000;
    if (sshPort) m.sshPort = sshPort;
    const passwordFile = path.join(dir, 'install-password');
    const userPasswordFile = path.join(dir, 'user-password');
    const script = path.join(setupDir, windows ? 'setup.ps1' : 'setup.sh');
    try {
      await fs.writeFile(passwordFile, m.guestPassword, { mode: 0o600 });
      await fs.writeFile(userPasswordFile, m.login.password, { mode: 0o600 });
      if (windows) {
        const conf = qbtConfig({ username: m.username, password: m.password, savePath: 'C:/downloads', outboxCmd: 'robocopy "%F" "O:\\%N" /E' });
        await fs.writeFile(path.join(setupDir, 'qBittorrent.ini'), conf);
        const body = windowsSetupScript({ conf, nordvpn: m.nordvpn, vpn: v.user ? v : null, outboxPath: '\\\\vboxsvr\\outbox', setupPath: '\\\\vboxsvr\\setup' });
        await fs.writeFile(script, `${body}Unregister-ScheduledTask -TaskName 'MQBSetup' -Confirm:$false\n`, { mode: 0o600 });
      } else {
        const conf = qbtConfig({ username: m.username, password: m.password, savePath: '/srv/downloads', outboxCmd: 'rsync -a "%F" /outbox/' });
        await fs.writeFile(script, ubuntuProvision({ conf, nordvpn: m.nordvpn, token: v.token, country: v.country, openvpn: v.openvpn, login: m.login, user: 'mqb', fromIso: true }), { mode: 0o600 });
      }
      this.step(m, `Installing ${windows ? 'Windows' : 'Ubuntu'} from the ISO with VirtualBox`);
      const commands = isoVmCommands({ id: m.id, osType: image.osType, os: m.os, iso: image.path, cpus: m.cpus, memoryGb: m.memoryGb, diskGb: m.diskGb, dir: path.join(this.dataDir, 'machines'), outbox: m.outbox, setupDir, passwordFile: userPasswordFile, adminPasswordFile: passwordFile, port, sshPort });
      for (const args of commands) {
        await this.#vbox(args);
        if (args[0] === 'createvm') { m.vm = m.id; await this.save(); }
      }
      if (windows) {
        // The setup script writes the machine address as its last step.
        await this.#waitInstall(m, () => exists(path.join(m.outbox, 'machine-ip.txt')));
      } else {
        await this.#waitInstall(m, async () => (await this.#guest(m, 'run', ['--exe', '/bin/true', '--timeout', '20000'], 40_000)).code === 0);
        this.step(m, 'Installing qBittorrent in the new system');
        let r = await this.#guest(m, 'copyto', ['--target-directory', '/root/', script]);
        if (r.code === 0) r = await this.#guest(m, 'run', ['--exe', '/bin/sh', '--wait-stdout', '--wait-stderr', '--', '-c', 'sh /root/setup.sh; s=$?; rm -f /root/setup.sh; exit $s'], 45 * 60_000);
        if (r.code !== 0) throw new Error(`Setting up the new system failed: ${r.out.trim().slice(-300)}`);
      }
    } finally {
      // Both can hold secrets, and neither is needed after the setup.
      await fs.rm(passwordFile, { force: true });
      await fs.rm(userPasswordFile, { force: true });
      await fs.rm(script, { force: true });
    }
    // Take the installer discs out, so the machine starts even if the ISO is later removed.
    for (const slot of discSlots(await this.#vmInfo(m))) await run('VBoxManage', ['storageattach', m.vm, '--storagectl', slot.controller, '--port', slot.port, '--device', slot.device, '--type', 'dvddrive', '--medium', 'emptydrive', '--forceunmount'], { timeout: 60_000 });
    m.url = `http://127.0.0.1:${port}`;
    await this.#waitWebUi(m);
  }

  // Run a command inside an Ubuntu download machine as root.
  async exec(m, args, timeout = 120_000) {
    if (m.iso && m.vm) return this.#guest(m, 'run', ['--exe', '/usr/bin/env', '--wait-stdout', '--wait-stderr', '--', ...args], timeout);
    if (m.provider === 'multipass') return run('multipass', ['exec', m.id, '--', 'sudo', ...args], { timeout });
    if (m.dir) {
      const q = args.map((a) => `'${String(a).replace(/'/g, `'\\''`)}'`).join(' ');
      return new Promise((resolve) => {
        const p = spawn('vagrant', ['ssh', '-c', `sudo ${q}`], { cwd: m.dir, windowsHide: true, env: vagrantEnv(m.vagrantHome) });
        p.stdin.on('error', () => {});
        p.stdin.end();
        let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
        const t = setTimeout(() => killTree(p), timeout);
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
    } else if (m.vpnMethod === 'openvpn') {
      if ((await this.exec(m, ['sh', '-c', LINUX_VPN_CHECK], 30_000)).code === 0) m.vpnState = 'connected';
      else {
        const log = await this.exec(m, ['journalctl', '-u', 'openvpn-client@mqb', '-n', '40', '--no-pager'], 30_000);
        m.vpnState = /AUTH_FAILED/.test(log.out) ? 'failed' : 'connecting';
      }
    } else {
      const connected = async () => /Status:\s*Connected/i.test((await this.exec(m, ['nordvpn', 'status'], 30_000)).out);
      if (await connected()) m.vpnState = 'connected';
      else {
        const a = await this.exec(m, ['nordvpn', 'account'], 30_000);
        const signedIn = !/not logged in/i.test(a.out) || (await this.#signInSaved(m));
        m.vpnState = signedIn ? 'connecting' : 'needs-sign-in';
        if (signedIn) {
          await this.exec(m, ['nordvpn', 'connect', '--group', 'P2P', ...(this.getVpn().country ? [this.getVpn().country] : [])], 90_000);
          if (await connected()) m.vpnState = 'connected';
        }
      }
    }
    await this.save();
    return m.vpnState === 'connected';
  }

  // Signs a machine in with the access token saved on this computer. A token that did not
  // work is tried again only after ten minutes, or when the token is saved again.
  async #signInSaved(m) {
    const { token } = this.getVpn();
    if (!token) return false;
    const last = this.tokenTried.get(m.id);
    if (last && last.token === token && Date.now() - last.at < 10 * 60_000) return false;
    this.tokenTried.set(m.id, { token, at: Date.now() });
    return (await this.exec(m, ['nordvpn', 'login', '--token', token], 60_000)).code === 0;
  }

  /** After the access token is saved: signs in every machine that is still waiting for NordVPN. */
  async useSavedLogin() {
    this.tokenTried.clear();
    const waiting = this.machines.filter((m) => m.nordvpn && m.vpnMethod !== 'openvpn' && m.os === 'ubuntu' && m.state === 'ready' && m.vpnState !== 'connected');
    for (const m of waiting) {
      const ok = await this.vpnCheck(m).catch(() => false);
      const refused = m.vpnState === 'needs-sign-in';
      if (ok) this.step(m, 'Ready, NordVPN connected with the kill switch on', 'ready');
      this.onEvent({ type: 'machine-vpn', id: m.id, state: m.vpnState, ...(refused ? { error: 'The saved access token was not accepted. Check it, or sign in on the machine card.' } : {}) });
    }
    return waiting.length;
  }

  /** GUI-assisted NordVPN sign-in for an Ubuntu download machine: returns the browser URL. */
  async vpnSignInStart(id) {
    const m = this.get(id);
    if (!m || m.os !== 'ubuntu') return { ok: false, error: 'Assisted sign-in is for Ubuntu download machines. Windows download machines connect with your access token automatically.' };
    if (m.vpnMethod === 'openvpn') return { ok: false, error: 'This machine signs in with your OpenVPN file and service login.' };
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
    if (m.vpnMethod === 'openvpn') return { ok: false, error: 'This machine uses your OpenVPN file, so it stays on that server.' };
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
    if (m.iso) return { ok: false, error: 'Windows machines installed from an ISO cannot change server while running.' };
    if (m.provider === 'sandbox' || !m.dir) return { ok: false, error: 'Windows Sandbox machines cannot change server while running.' };
    const ps = `$d='C:\\Program Files\\OpenVPN\\config-auto'; $old=(Select-String -Path "$d\\nord.ovpn" -Pattern '^remote ' | Select-Object -First 1).Line; $f='filters[servers_groups][identifier]=legacy_p2p&limit=5'; $list=Invoke-RestMethod "https://api.nordvpn.com/v1/servers/recommendations?$f"; $srv=($list | Where-Object { $old -notmatch $_.station } | Select-Object -First 1).hostname; Invoke-WebRequest -UseBasicParsing -Uri "https://downloads.nordcdn.com/configs/files/ovpn_udp/servers/$srv.udp.ovpn" -OutFile "$d\\nord.ovpn"; (Get-Content "$d\\nord.ovpn") -replace '^auth-user-pass.*$','auth-user-pass nord.auth' | Set-Content "$d\\nord.ovpn"; Restart-Service OpenVPNService; Start-Sleep 12; Write-Output "SERVER=$srv"`;
    const r = await new Promise((resolve) => { const p = spawn('vagrant', ['winrm', '-c', ps], { cwd: m.dir, windowsHide: true, env: vagrantEnv(m.vagrantHome) }); let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); p.on('close', (code) => resolve({ code, out })); p.on('error', (e) => resolve({ code: -1, out: e.message })); });
    const server = /SERVER=(\S+)/.exec(r.out)?.[1];
    return server ? { ok: true, server } : { ok: false, error: r.out.trim().slice(-200) || 'The server change failed.' };
  }

  waitingForSignIn() { return this.machines.filter((m) => m.vpnState === 'needs-sign-in' || m.vpnState === 'waiting-for-browser'); }

  async #createMultipass(m) {
    const v = await this.#vpn(m);
    const conf = qbtConfig({ username: m.username, password: m.password, savePath: '/srv/downloads', outboxCmd: 'rsync -a "%F" /outbox/' });
    const ci = path.join(this.dataDir, `${m.id}.cloud-init.yaml`);
    await fs.writeFile(ci, ubuntuCloudInit({ conf, nordvpn: m.nordvpn, token: v.token, country: v.country, openvpn: v.openvpn, login: m.login }), { mode: 0o600 });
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
      const script = windowsSetupScript({ conf, nordvpn: m.nordvpn, vpn: v.user ? v : null, login: m.login, outboxPath: 'C:\\outbox', setupPath: 'C:\\setup' });
      await fs.writeFile(path.join(dir, 'setup.ps1'), `New-Item -ItemType Directory -Force -Path C:\\setup | Out-Null\n[IO.File]::WriteAllText('C:\\setup\\qBittorrent.ini', @'\n${conf}\n'@)\n${script}`, { mode: 0o600 });
    } else {
      const conf = qbtConfig({ username: m.username, password: m.password, savePath: '/srv/downloads', outboxCmd: 'rsync -a "%F" /outbox/' });
      await fs.writeFile(path.join(dir, 'setup.sh'), ubuntuProvision({ conf, nordvpn: m.nordvpn, token: v.token, country: v.country, openvpn: v.openvpn, login: m.login, lockUser: 'vagrant' }), { mode: 0o600 });
    }
    await fs.writeFile(path.join(dir, 'Vagrantfile'), vagrantfile({ os: m.os, provider: m.provider, cpus: m.cpus, memoryGb: m.memoryGb, outbox: m.outbox.replace(/\\/g, '/'), port, sshPort: m.os === 'ubuntu' ? port + 2000 : 0 }));
    if (m.os === 'ubuntu') m.sshPort = port + 2000;
    if (!this.#alive(m)) return;
    m.dir = dir;
    this.step(m, `Creating the ${m.os === 'windows' ? 'Windows 11' : 'Ubuntu'} download machine with ${m.provider} (the first one downloads the image, which can take a while)`);
    const pv = { virtualbox: 'virtualbox', vmware: 'vmware_desktop', hyperv: 'hyperv' }[m.provider];
    let told = 0;
    const say = (message) => { m.message = message; if (Date.now() - told > 500) { told = Date.now(); this.onEvent({ type: 'machine', id: m.id, state: 'working', message }); } };
    const up = () => new Promise((resolve) => {
      const p = spawn('vagrant', ['up', '--provider', pv], { cwd: dir, windowsHide: true, env: vagrantEnv(m.vagrantHome) });
      let out = '';
      const feed = (d) => { out = (out + d).slice(-20_000); const last = String(d).trim().split(/\r?\n/).pop(); if (last) say(last.replace(/^==> \S+: /, '').slice(0, 160)); };
      p.stdout.on('data', feed); p.stderr.on('data', feed);
      this.procs.set(m.id, p);
      p.on('error', (e) => resolve({ code: -1, out: e.message }));
      p.on('close', (code) => { if (this.procs.get(m.id) === p) this.procs.delete(m.id); resolve({ code, out }); });
    });
    let r = await up();
    // "vagrant up" downloads a box that is missing; only such download trouble is tried again.
    for (let attempt = 2; attempt <= 6 && r.code !== 0 && /downloading the remote file|other\s+Vagrant\s+processes/i.test(r.out) && this.#alive(m); attempt++) {
      say(`The box download was interrupted. Continuing it (try ${attempt}).`);
      await new Promise((res) => setTimeout(res, 30_000));
      r = await up();
    }
    if (!this.#alive(m)) return;
    if (r.code !== 0) throw new Error(`The download machine could not start: ${r.out.trim().slice(-300)}`);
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
      if (!this.#alive(m)) return;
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
    if (this.deleting.has(id)) return { ok: false, error: 'This download machine is already being deleted.' };
    this.deleting.add(id);
    try { return await this.#remove(m); } finally { this.deleting.delete(id); }
  }

  async #remove(m) {
    const id = m.id;
    await this.copyOut();
    this.step(m, 'Deleting the download machine');
    // A setup that is still running is stopped first, or it would carry on creating the machine.
    const setup = this.procs.get(id);
    if (setup) {
      const ended = new Promise((res) => { const t = setTimeout(res, 30_000); setup.once('close', () => { clearTimeout(t); res(); }); });
      killTree(setup);
      await ended;
    }
    let r = { code: 0, out: '' };
    // Vagrant refuses even to delete a machine whose shared folder has gone missing.
    if (m.dir) await fs.mkdir(m.outbox, { recursive: true });
    if (m.provider === 'multipass') r = await run('multipass', ['delete', '--purge', m.id]);
    if (m.iso && m.vm) {
      await run('VBoxManage', ['controlvm', m.vm, 'poweroff'], { timeout: 60_000 }); // fails when it is already off
      // VirtualBox keeps the machine locked for a moment after it switches off.
      for (let i = 0; i < 10; i++) {
        r = await run('VBoxManage', ['unregistervm', m.vm, '--delete'], { timeout: 5 * 60_000 });
        if (r.code === 0 || /Could not find a registered machine/i.test(r.out)) { r = { code: 0, out: '' }; break; }
        await new Promise((res) => setTimeout(res, 2000));
      }
    }
    if (m.provider !== 'sandbox' && m.dir) r = await new Promise((resolve) => { const p = spawn('vagrant', ['destroy', '-f'], { cwd: m.dir, windowsHide: true, env: vagrantEnv(m.vagrantHome) }); p.on('close', (code) => resolve({ code, out: '' })); p.on('error', (e) => resolve({ code: -1, out: e.message })); });
    if (r.code !== 0 && !/does not exist/.test(r.out)) return { ok: false, error: r.out.trim().slice(-300) || 'The download machine could not be deleted.' };
    // A virtual machine program can hold a log file for a few seconds after the machine is gone.
    // The machine is already deleted, so a file that stays behind must not stop the clean-up.
    const gone = { recursive: true, force: true, maxRetries: 10, retryDelay: 500 };
    await fs.rm(path.join(this.dataDir, 'machines', m.id), gone).catch(() => {});
    await fs.rm(m.outbox, gone).catch(() => {});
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
      : m.iso
      ? await run('VBoxManage', on ? ['startvm', m.vm, '--type', 'headless'] : ['controlvm', m.vm, 'savestate'])
      : await new Promise((resolve) => { const p = spawn('vagrant', [on ? 'up' : 'halt'], { cwd: m.dir, windowsHide: true, env: vagrantEnv(m.vagrantHome) }); p.on('close', (code) => resolve({ code, out: '' })); });
    this.step(m, on ? 'Ready' : 'Stopped', on ? 'ready' : 'stopped');
    return { ok: r.code === 0 };
  }
}
