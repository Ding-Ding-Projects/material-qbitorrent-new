import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { latestServerIso, looksLikeIso, parseDetect, isoSystem, isoVmCommands, UBUNTU_ISO } from '../src/main/iso.mjs';
import { ImageCache, MachineManager, discSlots, ubuntuProvision, qbtConfig } from '../src/main/vm.mjs';

const hash = (c) => c.repeat(64);
const temp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mqb-iso-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
function discImage(dir, name, fill = 1) {
  const b = Buffer.alloc(40_000, fill);
  b.write('CD001', 32769, 'latin1');
  const f = path.join(dir, name);
  fs.writeFileSync(f, b);
  return f;
}
const UBUNTU = { osType: 'Ubuntu24_64', version: '24.04 LTS', supported: true };

test('picks the newest Ubuntu server installer from the checksum list', () => {
  const sums = [
    `${hash('a')} *ubuntu-24.04.9-live-server-amd64.iso`,
    `${hash('b')} *ubuntu-24.04.10-live-server-amd64.iso`,
    `${hash('c')} *ubuntu-24.04.11-desktop-amd64.iso`,
    `${hash('d')}  ubuntu-24.04-live-server-amd64.iso`,
  ].join('\n');
  assert.deepEqual(latestServerIso(sums), { file: 'ubuntu-24.04.10-live-server-amd64.iso', sha256: hash('b') });
  assert.equal(latestServerIso('nothing here'), null);
});

test('reads what VirtualBox finds on an ISO', () => {
  const out = 'VBoxManage.exe: error: Code E_NOTIMPL\nOSTypeId="Ubuntu24_64"\r\nOSVersion="24.04.5 LTS \\"Noble Numbat\\""\r\nOSFlavor="Ubuntu-Server "\r\nIsInstallSupported="on"\r\n';
  assert.deepEqual(parseDetect(out), { osType: 'Ubuntu24_64', version: '24.04.5 LTS "Noble Numbat"', flavor: 'Ubuntu-Server', supported: true });
  assert.equal(isoSystem(parseDetect(out)), 'ubuntu');
  assert.equal(isoSystem({ osType: 'Debian12_64', supported: true }), 'ubuntu');
  assert.equal(isoSystem({ osType: 'Windows11_64', supported: true }), 'windows');
  assert.equal(isoSystem({ osType: 'Fedora_64', supported: true }), null);
  assert.equal(isoSystem(parseDetect('OSTypeId=""\nIsInstallSupported="off"')), null);
});

test('only disc images are accepted', async (t) => {
  const d = temp(t);
  assert.equal(await looksLikeIso(discImage(d, 'a.iso')), true);
  fs.writeFileSync(path.join(d, 'b.iso'), 'hello');
  assert.equal(await looksLikeIso(path.join(d, 'b.iso')), false);
});

test('VirtualBox commands: shared outbox, local-only Web UI port, unattended install', () => {
  const base = { id: 'mqb-x', iso: '/i.iso', cpus: 2, memoryGb: 2, diskGb: 40, dir: '/m', outbox: '/o', setupDir: '/s', passwordFile: '/p', port: 18001 };
  const u = isoVmCommands({ ...base, os: 'ubuntu', osType: 'Ubuntu24_64' });
  assert.deepEqual(u.map((a) => a[0]), ['createvm', 'modifyvm', 'createmedium', 'storagectl', 'storageattach', 'sharedfolder', 'unattended']);
  assert.ok(u[1].includes('webui,tcp,127.0.0.1,18001,,8080'));
  assert.ok(u[5].includes('/outbox'));
  assert.ok(u.at(-1).includes('--user-password-file=/p'));
  assert.ok(!u.flat().some((a) => a.startsWith('--post-install-command')));
  const w = isoVmCommands({ ...base, os: 'windows', osType: 'Windows11_64' });
  assert.equal(w.filter((a) => a[0] === 'sharedfolder').length, 2);
  assert.ok(w.at(-1).some((a) => a.startsWith('--post-install-command=schtasks') && a.includes('\\\\vboxsvr\\setup\\setup.ps1')));
});

test('finds the installer discs to take out', () => {
  const info = '"SATA-0-0"="C:\\\\vm\\\\disk.vdi"\r\n"IDE-0-0"="C:\\\\vm\\\\Unattended-aux-iso.viso"\r\n"IDE-1-0"="C:\\\\images\\\\a.iso"\r\n"IDE-0-1"="none"\r\n';
  assert.deepEqual(discSlots(info), [{ controller: 'IDE', port: '0', device: '0' }, { controller: 'IDE', port: '1', device: '0' }]);
});

test('the setup script for an ISO machine uses its own user and may use the shared folder', () => {
  const conf = qbtConfig({ username: 'a', password: 'b', savePath: '/s', outboxCmd: 'x' });
  const sh = ubuntuProvision({ conf, nordvpn: false, user: 'mqb', fromIso: true });
  assert.match(sh, /usermod -aG vboxsf mqb/);
  assert.match(sh, /User=mqb\n/);
  assert.match(sh, /DPkg::Lock::Timeout/);
  assert.ok(sh.includes(`echo 'GRUB_CMDLINE_LINUX="$GRUB_CMDLINE_LINUX module_blacklist=raid6_pq"' > /etc/default/grub.d/99-mqb.cfg`));
  assert.match(sh, /update-grub/);
  assert.doesNotMatch(sh, /vagrant/);
  const box = ubuntuProvision({ conf, nordvpn: false });
  assert.match(box, /User=vagrant\n/);
  assert.doesNotMatch(box, /vboxsf|DPkg/);
});

test('an added ISO is copied into the cache, kept after a restart and removable', async (t) => {
  const d = temp(t);
  const source = discImage(temp(t), 'My Ubuntu.iso');
  const c = new ImageCache({ dir: d, detect: async () => UBUNTU });
  await c.load();
  const r = await c.addIso(source);
  assert.equal(r.ok, true, r.error);
  assert.equal((await c.addIso(source)).id, r.id, 'the same file is not copied twice');
  fs.rmSync(source);
  const c2 = new ImageCache({ dir: d, detect: async () => UBUNTU });
  await c2.load();
  const mine = c2.isos().find((i) => i.id === r.id);
  assert.deepEqual([mine.name, mine.os, mine.cached, mine.custom], ['My Ubuntu.iso', 'ubuntu', true, true]);
  const ready = await c2.ensureIso(r.id);
  assert.equal(ready.osType, 'Ubuntu24_64');
  assert.ok(fs.existsSync(ready.path));
  c2.inUse = () => true;
  assert.equal((await c2.remove(r.id)).ok, false);
  c2.inUse = () => false;
  assert.equal((await c2.remove(r.id)).ok, true);
  assert.deepEqual(fs.readdirSync(d).filter((f) => f.includes('.iso')), []);
});

test('files that cannot be installed are refused and leave nothing behind', async (t) => {
  const d = temp(t);
  const from = temp(t);
  const c = new ImageCache({ dir: d, detect: async () => ({ osType: 'Fedora_64', supported: true }) });
  await c.load();
  fs.writeFileSync(path.join(from, 'text.iso'), 'not a disc');
  assert.match((await c.addIso(path.join(from, 'text.iso'))).error, /not a disc image/);
  assert.match((await c.addIso(discImage(from, 'x.img'))).error, /\.iso/);
  assert.match((await c.addIso(discImage(from, 'f.iso'))).error, /cannot set this ISO up/);
  assert.deepEqual(fs.readdirSync(d).filter((f) => f.includes('.iso')), []);
});

test('an ISO added before VirtualBox is installed is checked when it is first used', async (t) => {
  let found = null;
  const c = new ImageCache({ dir: temp(t), detect: async () => found });
  await c.load();
  const { id } = await c.addIso(discImage(temp(t), 'w.iso'));
  assert.equal(c.isos().find((i) => i.id === id).os, null);
  found = { osType: 'Windows11_64', supported: true };
  assert.equal((await c.ensureIso(id)).os, 'windows');
  assert.equal(c.isos().find((i) => i.id === id).os, 'windows');
});

test('the Ubuntu installer is downloaded once, even when asked for twice at the same time', async (t) => {
  const body = Buffer.from('pretend installer');
  const { createHash } = await import('node:crypto');
  const sha = createHash('sha256').update(body).digest('hex');
  const asked = [];
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    return String(url).endsWith('SHA256SUMS') ? new Response(`${sha} *ubuntu-24.04.1-live-server-amd64.iso\n`) : new Response(body, { headers: { 'content-length': String(body.length) } });
  };
  const c = new ImageCache({ dir: temp(t), detect: async () => UBUNTU });
  await c.load();
  const [a, b] = await Promise.all([c.ensureIso(UBUNTU_ISO.id), c.ensureIso(UBUNTU_ISO.id)]);
  assert.equal(a.ok && b.ok, true, a.error || b.error);
  assert.equal(a.path, b.path);
  assert.equal(asked.length, 2, 'one checksum list and one image');
  assert.equal((await c.ensureIso(UBUNTU_ISO.id)).ok, true);
  assert.equal(asked.length, 2, 'a cached installer needs no network');
});

test('machines from an ISO need VirtualBox and a known ISO', async (t) => {
  const images = new ImageCache({ dir: temp(t), detect: async () => ({ osType: 'Windows11_64', supported: true }) });
  await images.load();
  const m = new MachineManager({ dataDir: temp(t), images, getSavePath: () => '' });
  assert.match((await m.create({ provider: 'vmware', iso: UBUNTU_ISO.id })).error, /VirtualBox/);
  assert.match((await m.create({ provider: 'virtualbox', iso: 'iso-gone' })).error, /no longer/);
});
