#!/usr/bin/env node
// Checks what Material qBittorrent needs and offers to fetch what it can. Never installs silently.
//
//   node scripts/fetch-deps.mjs            report, then ask before each download
//   node scripts/fetch-deps.mjs --check    report only, change nothing (exit 1 if something required is missing)
//   node scripts/fetch-deps.mjs --yes      answer yes to the download questions (only cloudflared can be downloaded)
//   node scripts/fetch-deps.mjs --help
import path from 'node:path';
import readline from 'node:readline';
import { execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, '.tools', 'data'); // git-ignored; cloudflared lands in .tools/data/bin
const args = new Set(process.argv.slice(2));

if (args.has('--help') || args.has('-h')) {
  console.log(`Usage: node scripts/fetch-deps.mjs [--check] [--yes]

Looks for everything the project needs and prints what it found:
  Node.js 22+         required to build and test. If missing, build.bat / scripts/build.sh fetch a
                      checksum-verified portable copy into .tools (nothing is installed system-wide).
  Docker + Compose    needed for the hosted web app, the share-link Docker option and the deployer.
  VirtualBox, Vagrant or Multipass   needed only for download machines (any one of them is enough).
  cloudflared         needed only for share links through a free Cloudflare Quick Tunnel. This script can
                      download the official release and verify its published SHA-256 checksum.

--check   only report; never download or change anything
--yes     do not ask before downloading cloudflared`);
  process.exit(0);
}

const run = (cmd, argv) => new Promise((resolve) => {
  execFile(cmd, argv, { timeout: 8000, windowsHide: true }, (err, stdout, stderr) => resolve(err ? null : String(stdout || stderr).trim().split('\n')[0]));
});
async function firstVersion(cmd, tries) {
  for (const a of tries) { const v = await run(cmd, a); if (v) return v; }
  return null;
}

async function probe() {
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const { findCloudflared, cloudflaredVersion } = await import(pathToFileURL(path.join(ROOT, 'desktop/src/main/share/cloudflared.mjs')).href);
  const cf = findCloudflared(DATA_DIR);
  const vbox = process.platform === 'win32' ? 'VBoxManage.exe' : 'VBoxManage';
  const rows = [
    { id: 'node', name: 'Node.js 22 or newer', need: 'required to build and test', ok: nodeMajor >= 22, detail: `v${process.versions.node}`, hint: 'Run build.bat (Windows) or scripts/build.sh. They fetch a portable Node.js and check it against the checksums on nodejs.org.' },
    { id: 'docker', name: 'Docker', need: 'hosted web app, Docker share links, deployer', version: await firstVersion('docker', [['--version']]), hint: 'Install Docker Desktop (Windows, macOS) or Docker Engine (Linux) from docker.com. This script does not install it.' },
    { id: 'compose', name: 'Docker Compose v2', need: 'docker compose up', version: await firstVersion('docker', [['compose', 'version']]), hint: 'Comes with Docker Desktop; on Linux install the docker-compose-plugin package. Version 2.24 or newer is needed for the generated override file.' },
    { id: 'vbox', name: 'VirtualBox', need: 'download machines (one of VirtualBox, Vagrant, Multipass)', group: 'vm', version: await firstVersion(vbox, [['--version']]), hint: 'Install VirtualBox from virtualbox.org.' },
    { id: 'vagrant', name: 'Vagrant', need: 'download machines (one of VirtualBox, Vagrant, Multipass)', group: 'vm', version: await firstVersion('vagrant', [['--version']]), hint: 'Install Vagrant from developer.hashicorp.com/vagrant.' },
    { id: 'multipass', name: 'Multipass', need: 'download machines (one of VirtualBox, Vagrant, Multipass)', group: 'vm', version: await firstVersion('multipass', [['version']]), hint: 'Install Multipass from multipass.run.' },
    { id: 'cloudflared', name: 'cloudflared', need: 'share links through a Quick Tunnel', version: cf ? (await cloudflaredVersion(cf)) || cf : null, hint: 'This script can download the official release and verify its SHA-256.', fetchable: true },
  ];
  for (const r of rows) if (r.ok === undefined) r.ok = !!r.version;
  for (const r of rows) r.detail = r.detail || r.version || '';
  return rows;
}

async function ask(q) {
  if (args.has('--yes')) return true;
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const a = await new Promise((r) => rl.question(`${q} [y/N] `, r));
  rl.close();
  return /^y(es)?$/i.test(a.trim());
}

const rows = await probe();
const vmOk = rows.filter((r) => r.group === 'vm').some((r) => r.ok);
console.log('Material qBittorrent dependency check\n');
for (const r of rows) {
  const ok = r.ok;
  console.log(`  [${ok ? 'found  ' : 'missing'}] ${r.name.padEnd(20)} ${ok ? r.detail : `(${r.need})`}`);
}
console.log(`\nDownload machines: ${vmOk ? 'at least one virtual machine tool is available.' : 'none of VirtualBox, Vagrant or Multipass found. Needed only if you want download machines; the built-in engine works without them.'}`);

const missing = rows.filter((r) => !r.ok && r.group !== 'vm');
const requiredMissing = rows.filter((r) => r.id === 'node' && !r.ok);
if (args.has('--check')) {
  for (const r of missing) console.log(`  - ${r.name}: ${r.hint}`);
  process.exit(requiredMissing.length ? 1 : 0);
}

for (const r of missing) {
  console.log(`\n${r.name} is missing (${r.need}).\n  ${r.hint}`);
  if (r.fetchable && (await ask('  Download cloudflared now into .tools/data/bin?'))) {
    try {
      const { downloadCloudflared } = await import(pathToFileURL(path.join(ROOT, 'desktop/src/main/share/cloudflared.mjs')).href);
      let last = -10;
      const res = await downloadCloudflared({ dataDir: DATA_DIR, onProgress: ({ percent }) => { if (percent - last >= 10) { last = percent; process.stdout.write(`  ${percent}%\r`); } } });
      console.log(`  Downloaded ${res.path}\n  Checksum ${res.verified ? 'verified against the published SHA-256' : 'NOT verified: the release did not publish one'} (${res.sha256})\n  ${res.version || ''}`);
    } catch (e) { console.log(`  Could not download cloudflared: ${e.message}`); process.exitCode = 1; }
  }
}
if (!vmOk) console.log('\nTo use download machines, install one of VirtualBox, Vagrant or Multipass (links above). Nothing was installed.');
if (requiredMissing.length) process.exitCode = 1;
