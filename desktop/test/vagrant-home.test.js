import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { appHomes, vagrantEnv, usualHome, hasBox, reuseBox } from '../src/main/vagrant-home.mjs';
import { ImageCache, MachineManager, vmrunPaths, toolDirs, killTree, descendants } from '../src/main/vm.mjs';

const temp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mqb-vg-')); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 })); return d; };
const BOX = 'bento/ubuntu-24.04';
// The layout Vagrant 2.4 uses for a downloaded box.
function download(home, { arch = 'amd64', provider = 'virtualbox' } = {}) {
  const dir = path.join(home, 'boxes', 'bento-VAGRANTSLASH-ubuntu-24.04', '202510.26.0', arch, provider);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'metadata.json'), '{}');
  fs.writeFileSync(path.join(dir, 'disk001.vmdk'), 'disk');
  fs.writeFileSync(path.join(home, 'boxes', 'bento-VAGRANTSLASH-ubuntu-24.04', 'metadata_url'), 'url');
  return dir;
}

test('the app uses its own folders and tells Vagrant about them', () => {
  assert.deepEqual(appHomes('/h/.mqb-vagrant'), ['/h/.mqb-vagrant', '/h/.mqb-vagrant-2', '/h/.mqb-vagrant-3']);
  assert.equal(vagrantEnv('/x', { A: '1' }).VAGRANT_HOME, '/x');
  const env = { A: '1' };
  assert.equal(vagrantEnv(undefined, env), env, 'older machines keep the usual folder');
  assert.equal(usualHome({ VAGRANT_HOME: '/set' }), '/set');
});

test('a box counts only when it is completely there, in either layout', async (t) => {
  const home = temp(t);
  assert.equal(await hasBox(home, BOX, 'virtualbox'), false);
  fs.mkdirSync(path.join(home, 'boxes', 'bento-VAGRANTSLASH-ubuntu-24.04', '1'), { recursive: true });
  assert.equal(await hasBox(home, BOX, 'virtualbox'), false);
  download(home);
  assert.equal(await hasBox(home, BOX, 'virtualbox'), true);
  assert.equal(await hasBox(home, BOX, 'vmware_desktop'), false);
  const old = temp(t);
  download(old, { arch: '' });
  assert.equal(await hasBox(old, BOX, 'virtualbox'), true);
});

test('a box downloaded before is taken over, sharing the disk file', async (t) => {
  const from = temp(t);
  const to = temp(t);
  const source = download(from);
  assert.equal(await reuseBox(from, to, BOX, 'virtualbox'), true);
  assert.equal(await hasBox(to, BOX, 'virtualbox'), true);
  const copy = path.join(to, path.relative(from, source), 'disk001.vmdk');
  assert.equal(fs.statSync(copy).ino, fs.statSync(path.join(source, 'disk001.vmdk')).ino, 'no second copy of the disk');
  fs.rmSync(path.join(to, 'boxes'), { recursive: true });
  assert.equal(fs.readFileSync(path.join(source, 'disk001.vmdk'), 'utf8'), 'disk', 'removing it here leaves the original');
  assert.equal(await reuseBox(temp(t), to, BOX, 'virtualbox'), false);
});

test('a second provider of a box is added beside the first', async (t) => {
  const from = temp(t);
  const to = temp(t);
  download(to);
  download(from, { provider: 'vmware_desktop' });
  assert.equal(await reuseBox(from, to, BOX, 'vmware_desktop'), true);
  assert.equal(await hasBox(to, BOX, 'virtualbox'), true);
});

test('a download folder that another Vagrant holds is left alone for a spare one', async (t) => {
  const base = path.join(temp(t), 'own');
  const images = new ImageCache({ dir: temp(t), vagrantHome: base, oldVagrantHome: temp(t) });
  await images.load();
  const used = [];
  images.runBoxAdd = async (id, box, provider, clean, home) => {
    used.push(home);
    if (home === base) return { ok: false, out: 'other Vagrant processes attempting to download a file to the same location', pct: 0 };
    download(home);
    return { ok: true, out: '', pct: 100 };
  };
  const r = await images.ensure('ubuntu', 'virtualbox');
  assert.deepEqual([r.ok, r.home, used], [true, `${base}-2`, [base, `${base}-2`]]);
  const again = await images.ensure('ubuntu', 'virtualbox');
  assert.deepEqual([again.home, used.length], [`${base}-2`, 2], 'found where it was put, without downloading');
});

test('a box in the usual Vagrant folder is not downloaded again', async (t) => {
  const old = temp(t);
  download(old);
  const base = path.join(temp(t), 'own');
  const images = new ImageCache({ dir: temp(t), vagrantHome: base, oldVagrantHome: old });
  await images.load();
  images.runBoxAdd = async () => { throw new Error('must not download'); };
  assert.deepEqual(await images.ensure('ubuntu', 'virtualbox'), { ok: true, home: base });
});

test('deleting a machine during its setup stops the setup first', async (t) => {
  const dir = temp(t);
  const m = new MachineManager({ dataDir: dir, getSavePath: () => dir });
  const machine = { id: 'mqb-ubuntu-x', os: 'ubuntu', provider: 'sandbox', state: 'working', outbox: path.join(dir, 'outbox', 'x') };
  m.machines.push(machine);
  // A stand-in for "vagrant up" that would run for a long time and starts a program of its own.
  const setup = spawn(process.execPath, ['-e', "require('child_process').spawn(process.execPath, ['-e', 'setTimeout(()=>{}, 60000)'], { stdio: 'inherit' }); setTimeout(()=>{}, 60000)"]);
  let ended = false;
  setup.on('close', () => { ended = true; });
  m.procs.set(machine.id, setup);
  await new Promise((r) => setTimeout(r, 400));
  const first = m.destroy(machine.id);
  assert.match((await m.destroy(machine.id)).error, /already being deleted/);
  assert.equal((await first).ok, true);
  assert.equal(ended, true, 'the setup and the program it started are gone');
  assert.equal(m.get(machine.id), null);
  killTree(setup);
});

test('VMware is looked for in both program folders', () => {
  const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)' };
  assert.deepEqual(vmrunPaths(env), ['C:\\Program Files\\VMware\\VMware Workstation\\vmrun.exe', 'C:\\Program Files (x86)\\VMware\\VMware Workstation\\vmrun.exe']);
  assert.ok(toolDirs('win32', env).includes('C:\\Program Files\\VMware\\VMware Workstation'));
});

test('every program started by a setup is found, youngest first', () => {
  const table = ['1 0', '100 1', '200 100', '300 200', '301 200', '400 1'].map((l) => `    ${l}`).join('\n');
  assert.deepEqual(descendants(table, 100), [300, 301, 200]);
  assert.deepEqual(descendants(table, 400), []);
  assert.deepEqual(descendants('', 100), []);
});
