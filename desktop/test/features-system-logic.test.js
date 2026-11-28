import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSemver, parseSemver, pickAssets } from '../src/main/features/system/semver.mjs';
import { parseProperties, serializeProperties, sanitizeProperties } from '../src/main/features/system/properties.mjs';
import { validateManifest, permissionDiff, filterEvent, filterOutgoing, encodeMessage, LineDecoder } from '../src/main/features/system/extension-core.mjs';
import { isRuleActive, desiredPatch, planChanges, cleanPatch, toMinutes } from '../src/renderer/features/system/schedule-core.js';
import { validateCreate, buildDiskpartScript } from '../src/main/features/system/disks.mjs';
import { parseJavaMajor, validServerName } from '../src/main/features/system/minecraft.mjs';

test('semver compare', () => {
  assert.equal(compareSemver('1.2.3', '1.2.3'), 0);
  assert.equal(compareSemver('v1.10.0', '1.9.9'), 1);
  assert.equal(compareSemver('0.1.0', '0.1.1'), -1);
  assert.equal(compareSemver('1.0.0-beta.2', '1.0.0'), -1);
  assert.equal(compareSemver('1.0.0-beta.2', '1.0.0-beta.10'), -1);
  assert.equal(compareSemver('1.0.0-alpha', '1.0.0-1'), 1);
  assert.equal(compareSemver('nope', '1.0.0'), null);
  assert.deepEqual(parseSemver('2.0.1-rc.1+build').pre, ['rc', '1']);
});

test('assets are picked per platform', () => {
  const assets = [{ name: 'App-Setup-1.0.0.exe', size: 5 }, { name: 'App-1.0.0.AppImage' }, { name: 'App-1.0.0.dmg' }, { name: 'App-Setup.exe.blockmap' }, { name: 'latest.yml' }];
  assert.deepEqual(pickAssets(assets, 'win32').map((a) => a.name), ['App-Setup-1.0.0.exe']);
  assert.deepEqual(pickAssets(assets, 'linux').map((a) => a.name), ['App-1.0.0.AppImage']);
});

test('server.properties round trip', () => {
  const text = '#Minecraft server properties\n#Sat\nmotd=A \\u00A7 server\nlevel-seed=\npvp=true\nserver-port=25565\n';
  const v = parseProperties(text);
  assert.equal(v.motd, 'A \\u00A7 server');
  assert.equal(v['level-seed'], '');
  assert.deepEqual(parseProperties(serializeProperties(v)), v);
  const out = serializeProperties({ ...v, pvp: 'false', difficulty: 'hard' }, text);
  assert.ok(out.startsWith('#Minecraft server properties\n#Sat\n'));
  assert.match(out, /pvp=false/);
  assert.match(out, /difficulty=hard\n$/);
  assert.deepEqual(parseProperties(out).motd, v.motd);
});

test('property edits are validated', () => {
  assert.deepEqual(sanitizeProperties({ gamemode: 'creative', 'max-players': 8, pvp: false, 'spawn-protection': '0' }).errors, []);
  assert.ok(sanitizeProperties({ gamemode: 'god' }).errors.length);
  assert.ok(sanitizeProperties({ 'server-port': 80 }).errors.length);
  assert.ok(sanitizeProperties({ 'enable-rcon': 'true' }).errors.length);
  assert.equal(sanitizeProperties({ motd: 'a\nb' }).values.motd, 'a b');
});

const good = { id: 'demo', name: 'Demo', version: '1.0.0', description: 'x', main: 'main.js', permissions: ['notify', 'torrents:read', 'notify'] };
test('manifest validation', () => {
  const r = validateManifest(good, 'demo');
  assert.equal(r.ok, true);
  assert.deepEqual(r.manifest.permissions, ['notify', 'torrents:read']);
  assert.equal(validateManifest(good, 'other').ok, false);
  assert.equal(validateManifest({ ...good, main: '../x.js' }, 'demo').ok, false);
  assert.equal(validateManifest({ ...good, main: '/etc/x.js' }, 'demo').ok, false);
  assert.equal(validateManifest({ ...good, permissions: ['fs:write'] }, 'demo').ok, false);
  assert.equal(validateManifest({ ...good, version: 'one' }, 'demo').ok, false);
  assert.equal(validateManifest(null).ok, false);
});

test('permission changes and filtering', () => {
  assert.deepEqual(permissionDiff(['notify'], ['notify', 'torrents:read']), { added: ['torrents:read'], removed: [], needsConsent: true });
  assert.equal(permissionDiff(['notify', 'torrents:read'], ['notify']).needsConsent, false);
  const ev = { type: 'finished', id: 'abc', name: 'Linux ISO', size: 10, secret: 'token', path: '/home/x' };
  assert.equal(filterEvent(ev, []), null);
  assert.deepEqual(filterEvent(ev, ['torrents:read']), { type: 'finished', id: 'abc', name: 'Linux ISO', size: 10 });
  assert.equal(filterEvent({ type: 'settings-changed' }, ['torrents:read']), null);
  assert.equal(filterOutgoing({ type: 'notify', title: 'a' }, []), null);
  assert.equal(filterOutgoing({ type: 'notify', title: 'a', body: 'b' }, ['notify']).title, 'a');
  assert.equal(filterOutgoing({ type: 'log', message: 'x'.repeat(900) }, []).message.length, 500);
  assert.equal(filterOutgoing({ type: 'exec' }, ['notify']), null);
});

test('message framing', () => {
  assert.equal(encodeMessage({ a: 1 }), '{"a":1}\n');
  assert.throws(() => encodeMessage({ a: 'x'.repeat(70000) }));
  const d = new LineDecoder();
  let r = d.push('{"type":"log"}\n{"type":"no');
  assert.equal(r.messages.length, 1);
  r = d.push('tify"}\nnot json\n[1]\n');
  assert.deepEqual(r.messages, [{ type: 'notify' }]);
  assert.deepEqual(r.errors, ['bad-json', 'not-object']);
  const small = new LineDecoder(100);
  r = small.push(`${'x'.repeat(150)}`);
  assert.deepEqual(r.errors, ['too-large']);
  r = small.push('tail\n{"ok":1}\n');
  assert.deepEqual(r.messages, [{ ok: 1 }]);
  assert.deepEqual(small.push(`{"a":"${'y'.repeat(120)}"}\n`).errors, ['too-large']);
});

// Dates in local time. 2026-11-28 is a Saturday.
const at = (day, h, m = 0) => new Date(2026, 10, day, h, m);
test('schedule windows', () => {
  const night = { from: '23:00', to: '07:00', days: [] };
  assert.equal(isRuleActive(night, at(28, 23, 0)), true);
  assert.equal(isRuleActive(night, at(28, 22, 59)), false);
  assert.equal(isRuleActive(night, at(29, 6, 59)), true);
  assert.equal(isRuleActive(night, at(29, 7, 0)), false);
  const satNight = { from: '23:00', to: '07:00', days: [6] };
  assert.equal(isRuleActive(satNight, at(29, 3)), true); // Sunday 03:00 belongs to Saturday's window
  assert.equal(isRuleActive(satNight, at(28, 3)), false);
  const day = { from: '09:00', to: '17:00', days: [1] };
  assert.equal(isRuleActive(day, at(23, 12)), true); // Monday
  assert.equal(isRuleActive(day, at(24, 12)), false);
  assert.equal(isRuleActive({ days: [6] }, at(28, 15)), true);
  assert.equal(isRuleActive({ days: [6] }, at(29, 15)), false);
  assert.equal(isRuleActive({ ...night, enabled: false }, at(28, 23, 30)), false);
  assert.equal(toMinutes('24:00'), null);
});

test('schedule plan applies once and restores', () => {
  const rules = [{ from: '23:00', to: '07:00', patch: { 'appearance.theme': 'dark', 'appearance.motion': 'off', 'appearance.bogus': 1 } }];
  assert.deepEqual(cleanPatch({ 'appearance.textSize': 500, 'appearance.sounds': false }), { 'appearance.sounds': false });
  const desired = desiredPatch(rules, at(28, 23, 30));
  assert.deepEqual(desired, { 'appearance.theme': 'dark', 'appearance.motion': 'off' });
  const p1 = planChanges({ desired, current: { 'appearance.theme': 'light', 'appearance.motion': 'on' } });
  assert.deepEqual(p1.apply, desired);
  assert.deepEqual(p1.saved, { 'appearance.theme': 'light', 'appearance.motion': 'on' });
  const p2 = planChanges({ desired, saved: p1.saved, applied: p1.applied, current: { 'appearance.theme': 'dark' } });
  assert.deepEqual(p2.apply, {}); // no reapplying every minute
  const p3 = planChanges({ desired: desiredPatch(rules, at(29, 7, 0)), saved: p2.saved, applied: p2.applied, current: {} });
  assert.deepEqual(p3.restore, { 'appearance.theme': 'light', 'appearance.motion': 'on' });
  assert.deepEqual(p3.saved, {});
  const later = desiredPatch([...rules, { days: [], patch: { 'appearance.theme': 'light' } }], at(28, 23, 30));
  assert.equal(later['appearance.theme'], 'light'); // later rule wins
});

test('virtual disk creation rules', () => {
  const ok = { path: 'C:\\Disks\\data.vhdx', sizeMB: 10240, fileSystem: 'ntfs', label: 'Data' };
  assert.deepEqual(validateCreate(ok), []);
  assert.ok(validateCreate({ ...ok, path: 'C:\\x"; calc.vhdx' }).length);
  assert.ok(validateCreate({ ...ok, path: '/tmp/x.vhdx' }).length);
  assert.ok(validateCreate({ ...ok, fileSystem: 'fat32', sizeMB: 40000 }).length);
  assert.match(buildDiskpartScript(ok), /create vdisk file="C:\\Disks\\data.vhdx" maximum=10240 type=expandable/);
});

test('minecraft helpers', () => {
  assert.equal(parseJavaMajor('openjdk version "21.0.2" 2024-01-16'), 21);
  assert.equal(parseJavaMajor('java version "1.8.0_391"'), 8);
  assert.equal(parseJavaMajor('nothing'), null);
  assert.equal(validServerName('My World'), true);
  assert.equal(validServerName('../evil'), false);
});
