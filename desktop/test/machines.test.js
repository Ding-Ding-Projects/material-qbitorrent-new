import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { qbtPasswordHash, qbtConfig, vagrantfile, ubuntuCloudInit, ubuntuProvision, windowsSetupScript, sandboxConfig } from '../src/main/vm.mjs';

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
