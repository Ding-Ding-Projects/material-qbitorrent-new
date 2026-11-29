import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { passwordProblem, newLogin, linuxLoginScript, windowsLoginScript, signInDetails } from '../src/main/login.mjs';
import { MachineManager, ubuntuProvision, ubuntuCloudInit, windowsSetupScript, vagrantfile, qbtConfig } from '../src/main/vm.mjs';
import { isoVmCommands } from '../src/main/iso.mjs';

const conf = qbtConfig({ username: 'a', password: 'b', savePath: '/s', outboxCmd: 'x' });
const login = { user: 'mqb', password: "it's a $(secret) one" };

test('passwords that cannot be set safely are refused', () => {
  assert.equal(passwordProblem('long enough 1!'), '');
  for (const bad of ['short', 'x'.repeat(65), 'two\nlines here', ' leading space', 'ünïcode-password']) assert.notEqual(passwordProblem(bad), '', JSON.stringify(bad));
});

test('a saved password is used for its own system, otherwise each machine gets a new one', () => {
  assert.deepEqual(newLogin('ubuntu', { ubuntu: 'my ubuntu pw' }), { user: 'mqb', password: 'my ubuntu pw', custom: true });
  const a = newLogin('windows', { ubuntu: 'my ubuntu pw' });
  const b = newLogin('windows', {});
  assert.equal(a.custom, false);
  assert.ok(a.password.length >= 16 && a.password !== b.password);
});

test('the Ubuntu setup makes the account, turns SSH password sign-in on and closes the well-known one', () => {
  const sh = linuxLoginScript({ ...login, lockUser: 'vagrant' });
  assert.ok(sh.includes(`printf '%s\\n' 'mqb:it'\\''s a $(secret) one' | chpasswd`), 'the password is quoted');
  assert.match(sh, /openssh-server/);
  assert.match(sh, /PasswordAuthentication yes/);
  assert.match(sh, /10-mqb\.conf/);
  assert.match(sh, /passwd -l vagrant/);
  assert.doesNotMatch(linuxLoginScript(login), /passwd -l/);
  assert.match(ubuntuProvision({ conf, login, lockUser: 'vagrant' }), /systemctl restart ssh/);
  assert.doesNotMatch(ubuntuProvision({ conf }), /openssh-server/);
  const ci = ubuntuCloudInit({ conf, login });
  assert.match(ci, /\n {2}- sh \/root\/mqb-login\.sh && rm -f \/root\/mqb-login\.sh\n/);
});

test('the Windows setup makes the same account without relying on English group names', () => {
  const ps = windowsLoginScript(login);
  assert.ok(ps.includes("ConvertTo-SecureString 'it''s a $(secret) one'"));
  assert.match(ps, /S-1-5-32-544/);
  assert.match(windowsSetupScript({ conf, login }), /New-LocalUser -Name 'mqb'/);
  assert.doesNotMatch(windowsSetupScript({ conf }), /New-LocalUser/);
});

test('SSH is forwarded to this computer only', () => {
  const v = vagrantfile({ os: 'ubuntu', provider: 'virtualbox', cpus: 2, memoryGb: 2, outbox: '/o', port: 18000, sshPort: 20000 });
  assert.match(v, /guest: 22, host: 20000, host_ip: "127\.0\.0\.1", id: "ssh"/);
  assert.doesNotMatch(vagrantfile({ os: 'windows', provider: 'virtualbox', cpus: 2, memoryGb: 4, outbox: '/o', port: 18000, sshPort: 20000 }), /guest: 22/);
  const cmds = isoVmCommands({ id: 'm', osType: 'Ubuntu24_64', os: 'ubuntu', iso: '/i', cpus: 2, memoryGb: 2, diskGb: 40, dir: '/d', outbox: '/o', setupDir: '/s', passwordFile: '/user', adminPasswordFile: '/root', port: 18000, sshPort: 20000 });
  assert.ok(cmds.some((c) => c.includes('ssh,tcp,127.0.0.1,20000,,22')));
  assert.ok(cmds.at(-1).includes('--user-password-file=/user') && cmds.at(-1).includes('--admin-password-file=/root'));
});

test('the sign-in is shown for new machines, older ones and Windows Sandbox', () => {
  const mine = signInDetails({ provider: 'virtualbox', os: 'ubuntu', sshPort: 20123, login: { ...login, custom: true } });
  assert.deepEqual([mine.user, mine.password, mine.ssh], ['mqb', login.password, 'ssh mqb@127.0.0.1 -p 20123']);
  assert.equal(signInDetails({ provider: 'multipass', os: 'ubuntu', url: 'http://10.1.2.3:8080', login }).ssh, 'ssh mqb@10.1.2.3');
  assert.deepEqual([signInDetails({ provider: 'virtualbox', os: 'windows' }).user, signInDetails({ provider: 'virtualbox', os: 'windows' }).password], ['vagrant', 'vagrant']);
  assert.equal(signInDetails({ provider: 'virtualbox', os: 'ubuntu', iso: 'x', guestPassword: 'old' }).password, 'old');
  assert.match(signInDetails({ provider: 'multipass', os: 'ubuntu', id: 'mqb-1' }).ssh, /multipass shell mqb-1/);
  assert.equal(signInDetails({ provider: 'sandbox', os: 'windows' }).password, '');
});

test('a new machine keeps its password out of the machine list', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mqb-login-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const m = new MachineManager({ dataDir: dir, getSavePath: () => dir, getLogin: () => ({ ubuntu: 'my ubuntu pw' }) });
  m.tools = async () => { throw new Error('stop here: nothing is installed in this test'); };
  const r = await m.create({ os: 'ubuntu', provider: 'virtualbox' });
  assert.equal(r.ok, true);
  assert.equal(m.signIn(r.id).password, 'my ubuntu pw');
  assert.ok(!JSON.stringify(m.list()).includes('my ubuntu pw'));
  await new Promise((res) => setTimeout(res, 100));
});
