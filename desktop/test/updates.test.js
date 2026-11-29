import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseRelease, compareRelease, assetsFor } from '../src/main/features/system/semver.mjs';
import { createUpdater, installKind, startAfterExit } from '../src/main/features/system/updates.mjs';
import { squirrelEvent } from '../src/main/lifecycle.mjs';

// Shaped like the releases this project publishes: one per build, all with the same version.
const TAG = 'material-v0.1.0-Cha-Siu-Sou-r48';
const ASSETS = ['material-qbittorrent-0.1.0-full.nupkg', 'material-qbittorrent_0.1.0_amd64.deb', 'Material.qBittorrent-0.1.0.AppImage', 'Material.qBittorrent.0.1.0.exe',
  'Material.qBittorrent.Deployer.0.1.0.exe', 'Material.qBittorrent.Deployer-0.1.0.AppImage', 'Material.qBittorrent.Setup.0.1.0.exe', 'RELEASES', 'SHA256SUMS'].map((name) => ({ name, size: 3, browser_download_url: `https://github.com/x/${name}` }));
const names = (list) => list.map((a) => a.name);

test('the project release tag is read, with its run number', () => {
  assert.deepEqual(parseRelease(TAG), { version: '0.1.0', codeName: 'Cha Siu Sou', run: 48 });
  assert.deepEqual(parseRelease('v1.2.0'), { version: '1.2.0', codeName: '', run: null });
  assert.equal(parseRelease('nightly'), null);
});

test('a later build of the same version is an update', () => {
  assert.equal(compareRelease(TAG, { version: '0.1.0', run: 47 }), 1);
  assert.equal(compareRelease(TAG, { version: '0.1.0', run: 48 }), 0);
  assert.equal(compareRelease(TAG, { version: '0.1.0', run: 49 }), -1);
  assert.equal(compareRelease(TAG, { version: '0.0.9', run: 99 }), 1);
  assert.equal(compareRelease(TAG, { version: '0.2.0', run: 1 }), -1);
  assert.equal(compareRelease(TAG, { version: '0.1.0' }), null, 'a development build cannot be compared');
  assert.equal(compareRelease('v1.2.0', { version: '1.1.0' }), 1);
});

test('only the file that fits this copy is offered, never the separate Deployer', () => {
  assert.deepEqual(names(assetsFor(ASSETS, 'win32', 'squirrel')), ['Material.qBittorrent.Setup.0.1.0.exe']);
  assert.deepEqual(names(assetsFor(ASSETS, 'win32', 'portable')), ['Material.qBittorrent.0.1.0.exe']);
  assert.deepEqual(names(assetsFor(ASSETS, 'win32', 'other')), ['Material.qBittorrent.0.1.0.exe', 'Material.qBittorrent.Setup.0.1.0.exe']);
  assert.deepEqual(names(assetsFor(ASSETS, 'linux', 'appimage')), ['Material.qBittorrent-0.1.0.AppImage']);
});

test('the way the app was installed is recognised', () => {
  const execPath = 'C:\\Users\\u\\AppData\\Local\\app\\app-0.1.0\\App.exe';
  assert.equal(installKind({ platform: 'win32', execPath, env: {}, exists: (f) => f.endsWith('\\app\\Update.exe') }), 'squirrel');
  assert.equal(installKind({ platform: 'win32', execPath, env: { PORTABLE_EXECUTABLE_FILE: 'x' }, exists: () => true }), 'portable');
  assert.equal(installKind({ platform: 'linux', env: { APPIMAGE: '/a' } }), 'appimage');
});

test('an installed copy sees the newer build and installs it after closing', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mqb-up-'));
  t.after(() => fs.rm(dataDir, { recursive: true, force: true }));
  const events = {};
  let quits = 0;
  const started = [];
  const opened = [];
  const fetchImpl = async (url) => (String(url).endsWith('/latest') ? new Response(JSON.stringify({ tag_name: TAG, assets: ASSETS })) : new Response('abc'));
  const make = (run) => createUpdater({ app: { getVersion: () => '0.1.0', once: (e, fn) => { events[e] = fn; }, quit: () => { quits++; } }, shell: { openPath: async (p) => { opened.push(p); return ''; } },
    dataDir, fetchImpl, platform: 'win32', kind: 'squirrel', build: { run }, afterExit: (file) => started.push(file) });
  assert.equal((await make(48).check()).newer, false);
  const u = make(47);
  const found = await u.check();
  assert.equal(found.newer, true);
  assert.equal(found.latest, '0.1.0 Cha Siu Sou (run 48)');
  assert.deepEqual(names(found.assets), ['Material.qBittorrent.Setup.0.1.0.exe']);
  assert.equal((await u.download({ name: 'Material.qBittorrent.Setup.0.1.0.exe' })).ok, true);
  const r = await u.install({ name: 'Material.qBittorrent.Setup.0.1.0.exe', quit: true });
  assert.equal(r.afterQuit, true);
  assert.equal(opened.length + started.length, 0, 'nothing opens while the app is running');
  await new Promise((res) => setTimeout(res, 400));
  assert.equal(quits, 1);
  events['will-quit']();
  assert.equal(started.length, 1);
  assert.match(started[0], /Setup\.0\.1\.0\.exe$/);
});

test('the helper waits for the app, then starts the installer, with the path quoted', () => {
  let call;
  startAfterExit("C:\\a b\\it's setup.exe", { pid: 42, spawnImpl: (...a) => { call = a; return { unref() {} }; } });
  assert.equal(call[0], 'cmd.exe');
  assert.ok(call[1].includes('powershell.exe'));
  assert.equal(Buffer.from(call[1].at(-1), 'base64').toString('utf16le'), "Wait-Process -Id 42 -Timeout 120 -ErrorAction SilentlyContinue; Start-Process -FilePath 'C:\\a b\\it''s setup.exe'");
  assert.equal(call[2].detached, true);
});

test('installer start-up events make or remove the shortcut and then end', () => {
  const exe = 'C:\\x\\app-0.1.0\\Material qBittorrent.exe';
  assert.deepEqual(squirrelEvent([exe, '--squirrel-install', '0.1.0'], exe).updateArgs, ['--createShortcut', 'Material qBittorrent.exe']);
  assert.deepEqual(squirrelEvent([exe, '--squirrel-updated'], exe).updateArgs, ['--createShortcut', 'Material qBittorrent.exe']);
  assert.deepEqual(squirrelEvent([exe, '--squirrel-uninstall'], exe).updateArgs, ['--removeShortcut', 'Material qBittorrent.exe']);
  assert.equal(squirrelEvent([exe, '--squirrel-obsolete'], exe).updateArgs, null);
  assert.equal(squirrelEvent([exe, '--squirrel-firstrun'], exe), null, 'the first normal start');
  assert.equal(squirrelEvent([exe], exe), null);
  assert.equal(squirrelEvent([exe, '--squirrel-install'], exe, 'linux'), null);
});
