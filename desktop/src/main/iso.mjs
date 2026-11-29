// Installer images (ISO files) for download machines: the official Ubuntu Server
// installer, which the app downloads by itself, and ISO files the user adds.
// VirtualBox installs the system from them with no questions ("unattended").
// Everything in this file is pure or only reads a file, so it is tested without VirtualBox.
import fs from 'node:fs/promises';
import path from 'node:path';

export const UBUNTU_ISO = {
  id: 'ubuntu-24.04-server-iso',
  name: 'Ubuntu 24.04 LTS server installer (ISO)',
  base: process.env.MQB_UBUNTU_ISO_BASE || 'https://releases.ubuntu.com/24.04',
};

/** The newest server installer in an Ubuntu SHA256SUMS list: { file, sha256 } or null. */
export function latestServerIso(sums) {
  const found = [];
  for (const line of String(sums).split('\n')) {
    const m = /^([0-9a-f]{64}) [ *](ubuntu-([\d.]+)-live-server-amd64\.iso)\s*$/i.exec(line);
    if (m) found.push({ sha256: m[1].toLowerCase(), file: m[2], version: m[3] });
  }
  found.sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }));
  return found[0] ? { file: found[0].file, sha256: found[0].sha256 } : null;
}

/** Disc images carry "CD001" (ISO 9660) or "BEA01" (UDF) at byte 32769. */
export async function looksLikeIso(file) {
  const h = await fs.open(file, 'r');
  try {
    const b = Buffer.alloc(5);
    await h.read(b, 0, 5, 32769);
    return ['CD001', 'BEA01'].includes(b.toString('latin1'));
  } finally { await h.close(); }
}

/** Reads "VBoxManage unattended detect --machine-readable". */
export function parseDetect(out) {
  const get = (k) => new RegExp(`^${k}="(.*)"\\s*$`, 'm').exec(String(out))?.[1].replace(/\\"/g, '"').trim() || '';
  return { osType: get('OSTypeId'), version: get('OSVersion'), flavor: get('OSFlavor'), supported: get('IsInstallSupported') === 'on' };
}

/** The kind of download machine an installer makes, or null when it cannot be set up automatically. */
export function isoSystem({ osType = '', supported = false } = {}) {
  if (!supported) return null;
  if (/^(Ubuntu|Debian)/.test(osType)) return 'ubuntu';
  if (/^Windows1[01]/.test(osType)) return 'windows';
  return null;
}
export const UNSUPPORTED_ISO = 'VirtualBox cannot set this ISO up automatically. Use an Ubuntu, Debian, Windows 10 or Windows 11 installer.';

/** The VBoxManage calls, in order, that create a machine and start the installation. */
export function isoVmCommands({ id, osType, os, iso, cpus, memoryGb, diskGb, dir, outbox, setupDir, passwordFile, adminPasswordFile = passwordFile, port, sshPort = 0 }) {
  const windows = os === 'windows';
  const disk = path.join(dir, id, 'disk.vdi');
  const share = (name, hostPath, mount, ...extra) => ['sharedfolder', 'add', id, '--name', name, '--hostpath', hostPath, '--automount', '--auto-mount-point', mount, ...extra];
  return [
    ['createvm', '--name', id, '--ostype', osType, '--basefolder', dir, '--register'],
    ['modifyvm', id, '--cpus', String(cpus), '--memory', String(memoryGb * 1024), '--nic1', 'nat', '--nat-pf1', `webui,tcp,127.0.0.1,${port},,8080`,
      '--graphicscontroller', windows ? 'vboxsvga' : 'vmsvga', '--vram', '64', '--ioapic', 'on', '--boot1', 'disk', '--boot2', 'dvd', '--audio-driver', 'none'],
    // SSH, reachable from this computer only.
    ...(sshPort ? [['modifyvm', id, '--nat-pf1', `ssh,tcp,127.0.0.1,${sshPort},,22`]] : []),
    ['createmedium', 'disk', '--filename', disk, '--size', String(diskGb * 1024)],
    ['storagectl', id, '--name', 'SATA', '--add', 'sata', '--controller', 'IntelAhci', '--portcount', '4'],
    ['storageattach', id, '--storagectl', 'SATA', '--port', '0', '--device', '0', '--type', 'hdd', '--medium', disk],
    share('outbox', outbox, windows ? 'O:' : '/outbox'),
    ...(windows ? [share('setup', setupDir, 'S:', '--readonly')] : []),
    ['unattended', 'install', id, `--iso=${iso}`, '--user=mqb', `--user-password-file=${passwordFile}`, `--admin-password-file=${adminPasswordFile}`,
      '--install-additions', `--hostname=${id}.local`,
      // Windows runs the setup script, with administrator rights, at the sign-in after the next restart.
      ...(windows ? ['--post-install-command=schtasks /create /f /sc onlogon /rl highest /tn MQBSetup /tr "powershell -ExecutionPolicy Bypass -File \\\\vboxsvr\\setup\\setup.ps1" && shutdown /r /t 60'] : []),
      '--start-vm=headless'],
  ];
}
