import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkOvpn, linuxOpenvpnScript, OVPN_MAX_BYTES } from '../src/main/ovpn.mjs';
import { MachineManager, ubuntuCloudInit, ubuntuProvision, windowsVpnScript, qbtConfig } from '../src/main/vm.mjs';

// A made-up profile shaped like the ones VPN providers hand out.
const PROFILE = ['client', 'dev tun', 'proto udp', 'remote 192.0.2.10 1194', 'resolv-retry infinite', 'auth-user-pass', 'remote-cert-tls server',
  '<ca>', '-----BEGIN CERTIFICATE-----', 'MIIBexample', '-----END CERTIFICATE-----', '</ca>', 'key-direction 1', '<tls-auth>', 'abc', '</tls-auth>'].join('\r\n');
const conf = qbtConfig({ username: 'a', password: 'b', savePath: '/s', outboxCmd: 'x' });
const openvpn = { config: PROFILE, user: "svc'user", pass: 'p $(x)' };

test('a normal profile is accepted, and its sign-in line is taken out', () => {
  const r = checkOvpn(PROFILE);
  assert.equal(r.ok, true, r.error);
  assert.doesNotMatch(r.config, /auth-user-pass|\r/);
  assert.deepEqual(r.remotes, [{ host: '192.0.2.10', port: '1194', proto: 'udp' }]);
  assert.equal(checkOvpn(PROFILE.replace('proto udp', 'proto tcp-client')).remotes[0].proto, 'tcp');
});

test('profiles that run programs, need other files or are not profiles are refused', () => {
  for (const line of ['up /tmp/x.sh', '--down "/x"', '"plugin" evil.so', 'script-security 2', 'log /etc/passwd', 'ca ca.crt', "'@", 'MQB_OVPN']) {
    assert.equal(checkOvpn(`${PROFILE}\n${line}`).ok, false, line);
  }
  assert.match(checkOvpn(PROFILE.replace('remote 192.0.2.10 1194', '')).error, /remote/);
  assert.match(checkOvpn('client\nremote a.example 1194').error, /<ca>/);
  assert.match(checkOvpn(PROFILE.replace('192.0.2.10', 'a;reboot')).error, /remote/);
  assert.match(checkOvpn('x'.repeat(OVPN_MAX_BYTES + 1)).error, /larger/);
  assert.equal(checkOvpn(`${PROFILE}\n<connection>\nup /x\n</connection>`).ok, false, 'checked inside connection blocks too');
});

test('the Ubuntu setup signs in with the service login and closes every other way out', () => {
  const sh = linuxOpenvpnScript(openvpn);
  assert.match(sh, /remote 192\.0\.2\.10 1194/);
  assert.ok(sh.includes(`printf '%s\\n%s\\n' 'svc'\\''user' 'p $(x)'`), 'credentials are quoted');
  assert.match(sh, /-p udp -d '192\.0\.2\.10' --dport 1194 -j ACCEPT/);
  assert.match(sh, /--dport 53 -j DROP/);
  assert.match(sh, /iptables -A MQB -j DROP \|\| exit 1/);
  assert.match(sh, /ip6tables -A MQB -j DROP \|\| exit 1/);
  assert.match(sh, /Requires=mqb-killswitch\.service/);
  const named = linuxOpenvpnScript({ ...openvpn, config: PROFILE.replace('192.0.2.10', 'vpn.example.com') });
  assert.doesNotMatch(named, /--dport 53 -j DROP/, 'a server name must stay resolvable');
});

test('the OpenVPN choice replaces the NordVPN app in both Ubuntu setups', () => {
  for (const text of [ubuntuProvision({ conf, nordvpn: true, openvpn }), ubuntuCloudInit({ conf, nordvpn: true, openvpn })]) {
    assert.match(text, /openvpn-client@mqb/);
    assert.doesNotMatch(text, /nordvpn login|nordcdn/);
  }
  assert.match(ubuntuCloudInit({ conf, nordvpn: true, openvpn }), /\n {2}- sh \/root\/mqb-vpn\.sh\n/);
});

test('the Windows setup uses the saved profile instead of looking up a server', () => {
  const own = windowsVpnScript({ user: 'u', pass: "p'q", ovpn: PROFILE });
  assert.match(own, /Set-Content -Path "\$cfgDir\\nord\.ovpn" -Value @'\n[\s\S]*remote 192\.0\.2\.10 1194[\s\S]*auth-user-pass nord\.auth\n'@\n/);
  assert.match(own, /'p''q'/);
  assert.match(own, /blockoutbound/);
  assert.doesNotMatch(own, /api\.nordvpn\.com|ovpn_udp/);
  const looked = windowsVpnScript({ user: 'u', pass: 'p', country: '' });
  assert.match(looked, /api\.nordvpn\.com/);
  assert.match(looked, /-replace '\^auth-user-pass/);
  assert.match(looked, /nord\.auth" -Value @\('u', 'p'\)/);
  // Windows paths keep their backslashes (a single one inside the template text would be lost).
  for (const script of [own, looked]) {
    assert.ok(script.includes(String.raw`$cfgDir = 'C:\Program Files\OpenVPN\config-auto'`));
    assert.ok(script.includes(String.raw`-Program 'C:\Program Files\OpenVPN\bin\openvpn.exe'`));
    assert.ok(script.includes(String.raw`"$cfgDir\nord.auth"`));
  }
});

test('a machine with the OpenVPN choice needs the file and the login first', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mqb-ovpn-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let saved = { method: 'openvpn' };
  const m = new MachineManager({ dataDir: dir, getSavePath: () => dir, getVpn: () => saved });
  assert.match((await m.create({ nordvpn: true })).error, /OpenVPN file/);
  saved = { method: 'openvpn', ovpn: PROFILE };
  assert.match((await m.create({ nordvpn: true })).error, /username and password/);
  assert.equal(m.machines.length, 0);
});
