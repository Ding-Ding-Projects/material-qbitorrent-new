import test from 'node:test';
import assert from 'node:assert/strict';
import { startHidden, busyReasons, loginItem, autostartDesktopEntry, CrashBudget } from '../src/main/lifecycle.mjs';

test('start hidden only for the minimized start mode', () => {
  assert.equal(startHidden(['app.exe']), false);
  assert.equal(startHidden(['app.exe', '--minimized']), true);
  assert.equal(startHidden([], { wasOpenedAsHidden: true }), true);
});

test('busy reasons name what a quit would interrupt', () => {
  assert.deepEqual(busyReasons([], []), []);
  assert.deepEqual(busyReasons([{ progress: 0.5, state: 'paused' }, { progress: 1, state: 'completed' }]), []);
  const r = busyReasons(
    [{ progress: 0.2, state: 'downloading' }, { progress: 0.1, state: 'stalled' }, { progress: 1, state: 'seeding' }],
    [{ state: 'working' }, { state: 'running' }],
    [{ state: 'downloading' }, { state: 'done' }],
  );
  assert.deepEqual(r, ['2 downloads in progress', '1 torrent sharing', '1 download machine being set up or copying files', '1 machine image downloading']);
});

test('Windows Squirrel installs start through Update.exe with the minimized flag', () => {
  const exe = 'C:\\Users\\a\\AppData\\Local\\MaterialQbt\\app-1.2.0\\MaterialQbt.exe';
  const it = loginItem({ enabled: true, mode: 'minimized', execPath: exe, platform: 'win32', exists: (f) => f.endsWith('Update.exe') });
  assert.equal(it.path, 'C:\\Users\\a\\AppData\\Local\\MaterialQbt\\Update.exe');
  assert.deepEqual(it.args, ['--processStart', 'MaterialQbt.exe', '--process-start-args', '--minimized']);
  const plain = loginItem({ enabled: true, mode: 'normal', execPath: exe, platform: 'win32', exists: () => false });
  assert.deepEqual(plain, { openAtLogin: true, path: exe, args: [] });
  assert.equal(loginItem({ enabled: false, mode: 'minimized', execPath: '/x', platform: 'darwin', exists: () => false }).openAtLogin, false);
  assert.equal(loginItem({ enabled: true, mode: 'minimized', execPath: '/x', platform: 'darwin', exists: () => false }).openAsHidden, true);
});

test('Linux autostart entry quotes paths and adds the flag', () => {
  const e = autostartDesktopEntry({ execPath: '/opt/Material qBittorrent/mqb', mode: 'minimized' });
  assert.match(e, /^Exec="\/opt\/Material qBittorrent\/mqb" --minimized$/m);
  assert.match(autostartDesktopEntry({ execPath: '/usr/bin/x', mode: 'normal', appImage: '/home/a/M.AppImage' }), /^Exec=\/home\/a\/M\.AppImage$/m);
});

test('crash budget allows three reloads a minute', () => {
  const b = new CrashBudget(3, 60_000);
  assert.equal(b.take(0), true); assert.equal(b.take(1), true); assert.equal(b.take(2), true);
  assert.equal(b.take(3), false);
  assert.equal(b.take(60_001), true);
});
