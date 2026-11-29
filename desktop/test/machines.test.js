import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MachineManager, qbtPasswordHash,qbtConfig, vagrantfile, ubuntuCloudInit, ubuntuProvision, windowsSetupScript, sandboxConfig, wingetResult, toolDirs, addToPath } from '../src/main/vm.mjs';

// A machine manager whose NordVPN commands are answered by a pretend machine.
function vpnSetup(t, token) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mqb-vpn-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const saved = { token };
  const mgr = new MachineManager({ dataDir: dir, getSavePath: () => dir, getVpn: () => saved });
  const guest = { signedIn: false, connected: false, calls: [] };
  mgr.exec = async (m, args) => {
    guest.calls.push(args.join(' '));
    if (args[1] === 'status') return { code: 0, out: `Status: ${guest.connected ? 'Connected' : 'Disconnected'}` };
    if (args[1] === 'account') return { code: 0, out: guest.signedIn ? 'Account information' : 'You are not logged in.' };
    if (args[1] === 'login') { guest.signedIn = args[3] === 'good-token'; return { code: guest.signedIn ? 0 : 1, out: '' }; }
    guest.connected = guest.signedIn;
    return { code: 0, out: '' };
  };
  const machine = { id: 'mqb-ubuntu-1', os: 'ubuntu', nordvpn: true, state: 'ready', vpnState: 'needs-sign-in', outbox: dir };
  mgr.machines.push(machine);
  return { mgr, guest, machine, saved };
}

test('a saved access token signs in a machine that was made before it was saved', async (t) => {
  const { mgr, guest, machine } = vpnSetup(t, 'good-token');
  assert.equal(await mgr.useSavedLogin(), 1);
  assert.equal(machine.vpnState, 'connected');
  assert.ok(guest.calls.includes('nordvpn login --token good-token'));
});

test('without a token, or with a refused one, the machine waits for sign-in and is not retried at once', async (t) => {
  const none = vpnSetup(t, '');
  assert.equal(await none.mgr.vpnCheck(none.machine), false);
  assert.equal(none.machine.vpnState, 'needs-sign-in');
  assert.ok(!none.guest.calls.some((c) => c.includes('login')));
  const bad = vpnSetup(t, 'old-token');
  await bad.mgr.vpnCheck(bad.machine);
  await bad.mgr.vpnCheck(bad.machine);
  assert.equal(bad.guest.calls.filter((c) => c.includes('login')).length, 1);
  bad.saved.token = 'good-token';
  assert.equal(await bad.mgr.vpnCheck(bad.machine), true);
});

test('winget "already installed" results count as installed', () => {
  // Node reports the unsigned value; the signed value means the same.
  for (const code of [0, 0x8a15002b, 0x8a150061, 0x8a15010d, 0x8a150109, -1978335189]) assert.equal(wingetResult(code).ok, true, String(code));
  for (const code of [1, -1, null]) assert.equal(wingetResult(code, 'boom').ok, false, String(code));
  assert.deepEqual(wingetResult(0x8a15010a, 'x'), { ok: false, out: 'Restart your computer, then try again.' });
});

test('default tool folders are added to PATH once, after the existing entries', () => {
  const dirs = toolDirs('win32', { ProgramFiles: 'C:\\Program Files' });
  assert.ok(dirs.includes('C:\\Program Files\\Vagrant\\bin'));
  const path = addToPath('C:\\Windows;c:\\program files\\vagrant\\bin\\', dirs, 'win32');
  assert.ok(path.startsWith('C:\\Windows;c:\\program files\\vagrant\\bin\\;'));
  assert.equal(path.match(/vagrant/gi).length, 1);
  assert.equal(addToPath(path, dirs, 'win32'), path);
  assert.equal(addToPath('/usr/bin', toolDirs('darwin'), 'darwin'), '/usr/bin:/opt/homebrew/bin:/usr/local/bin');
  assert.deepEqual(toolDirs('linux'), []);
});

test('qBittorrent password hash is PBKDF2-SHA512 in the @ByteArray format', () => {
  const h = qbtPasswordHash('secret-pass');
  const [, salt, key] = /^@ByteArray\(([^:]+):([^)]+)\)$/.exec(h);
  const again = crypto.pbkdf2Sync('secret-pass', Buffer.from(salt, 'base64'), 100000, 64, 'sha512').toString('base64');
  assert.equal(key, again);
});

test('qBittorrent config turns on the Web UI and the outbox copy', () => {
  const c = qbtConfig({ username: 'mqb', password: 'x', savePath: '/srv/downloads', outboxCmd: 'rsync -a "%F" /outbox/' });
  assert.match(c, /WebUI\\Enabled=true/);
  assert.match(c, /WebUI\\Address=\*/);
  assert.match(c, /\[AutoRun\]\nenabled=true/);
  assert.match(c, /LegalNotice\]\nAccepted=true/);
});

test('Vagrantfile per provider and system', () => {
  const v = vagrantfile({ os: 'windows', provider: 'vmware', cpus: 4, memoryGb: 8, outbox: 'C:/x/outbox', port: 18123 });
  assert.match(v, /gusztavvargadr\/windows-11/);
  assert.match(v, /vmware_desktop/);
  assert.match(v, /host: 18123/);
  assert.match(v, /winrm/);
  const u = vagrantfile({ os: 'ubuntu', provider: 'virtualbox', cpus: 2, memoryGb: 2, outbox: '/tmp/o', port: 18001 });
  assert.match(u, /bento\/ubuntu-24.04/);
  assert.match(u, /v.memory = 2048/);
});

test('NordVPN setup is included only when asked, with the kill switch', () => {
  const conf = qbtConfig({ username: 'a', password: 'b', savePath: '/s', outboxCmd: 'x' });
  assert.doesNotMatch(ubuntuCloudInit({ conf, nordvpn: false }), /nordvpn/);
  const ci = ubuntuCloudInit({ conf, nordvpn: true, token: 'A'.repeat(40), country: 'Canada' });
  assert.match(ci, /killswitch on/);
  assert.match(ci, /login --token A{40}/);
  const sh = ubuntuProvision({ conf, nordvpn: true, token: "abc'def", country: '' });
  assert.match(sh, /'abc'\\''def'/);
  const ps = windowsSetupScript({ conf, nordvpn: true, vpn: { user: 'u', pass: "p'q", country: '' } });
  assert.match(ps, /blockoutbound/);
  assert.match(ps, /'p''q'/);
});

test('Windows Sandbox config maps the setup folder read-only and the outbox writable', () => {
  const x = sandboxConfig({ setupDir: 'C:\\a&b\\setup', outboxDir: 'C:\\o' });
  assert.match(x, /a&amp;b/);
  assert.match(x, /<ReadOnly>true<\/ReadOnly>/);
  assert.match(x, /<ReadOnly>false<\/ReadOnly>/);
});
