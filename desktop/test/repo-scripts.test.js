import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { buildOverride, validateAll, DEFAULTS } = await import(path.join(root, 'scripts/setup.mjs'));

test('default setup values are valid and produce a compose override', () => {
  assert.deepEqual(validateAll({ ...DEFAULTS }), []);
  const text = buildOverride({ ...DEFAULTS });
  assert.match(text, /^services:$/m);
  assert.match(text, /"8080:8080"/);
});

test('setup rejects bad ports and equal ports', () => {
  assert.ok(validateAll({ ...DEFAULTS, webPort: 80 }).length > 0);
  assert.ok(validateAll({ ...DEFAULTS, ftpPort: 8080 }).length > 0);
});

test('vpn override carries the chosen VPN values', () => {
  const text = buildOverride({ ...DEFAULTS, vpn: true, country: 'Switzerland', killSwitch: 'off' });
  assert.match(text, /NORDVPN_COUNTRY: "Switzerland"/);
  assert.match(text, /NORDVPN_KILLSWITCH: "off"/);
});

test('instruction mirror matches its lock', () => {
  execFileSync(process.execPath, [path.join(root, 'scripts/check-instructions-lock.mjs')], { stdio: 'pipe' });
});
