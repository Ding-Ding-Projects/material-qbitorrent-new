import test from 'node:test';
import assert from 'node:assert/strict';
import { candidatePaths, findOnPath, detectVsCode } from '../src/main/features/tools/editor.mjs';
import handlers from '../src/main/features/group-tools.mjs';

test('candidate paths per platform', () => {
  assert.ok(candidatePaths('win32', { LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' })[0].endsWith('Microsoft VS Code\\bin\\code.cmd'));
  assert.ok(candidatePaths('darwin', { HOME: '/Users/a' }).some((p) => p.includes('Visual Studio Code.app')));
  assert.ok(candidatePaths('linux', {}).includes('/usr/bin/code'));
});
test('detection prefers PATH, then install folders, then reports not found', () => {
  const env = { PATH: '/x:/y' };
  assert.equal(findOnPath('code', 'linux', env, (p) => p === '/y/code'), '/y/code');
  assert.deepEqual(detectVsCode('linux', env, (p) => p === '/y/code'), { found: true, path: '/y/code', via: 'PATH' });
  assert.equal(detectVsCode('linux', env, (p) => p === '/snap/bin/code').via, 'install folder');
  assert.equal(detectVsCode('linux', env, () => false).found, false);
  assert.equal(findOnPath('code', 'win32', { PATH: 'C:\\a;C:\\b' }, (p) => p === 'C:\\b\\code.cmd'), 'C:\\b\\code.cmd');
});
test('open handler rejects missing and relative paths', async () => {
  const ctx = { shell: { openPath: async () => '' }, settings: {}, app: { getPath: () => '/tmp' } };
  assert.equal((await handlers['external-editor'].open({ path: 'rel' }, ctx)).ok, false);
  assert.equal((await handlers['external-editor'].open({ path: '/nonexistent/zzz', with: 'system' }, ctx)).ok, false);
  assert.equal((await handlers['external-editor'].open({ path: '/tmp', with: 'system' }, ctx)).ok, true);
});
