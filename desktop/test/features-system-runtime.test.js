import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createOllama } from '../src/main/features/system/ollama.mjs';
import { createMinecraftHost } from '../src/main/features/system/minecraft.mjs';
import { createUpdater } from '../src/main/features/system/updates.mjs';
import { createExtensionHost } from '../src/main/features/system/extensions.mjs';

const serve = (handler) => new Promise((res) => { const s = http.createServer(handler); s.listen(0, '127.0.0.1', () => res({ s, base: `http://127.0.0.1:${s.address().port}` })); });
const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), 'sys-test-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('ollama client against a stub', async () => {
  const { s, base } = await serve((req, res) => {
    let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
      if (req.url === '/api/version') return res.end('{"version":"0.5.0"}');
      if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'llama3.2:latest', size: 2e9, details: { parameter_size: '3B' } }] }));
      if (req.url === '/api/ps') return res.end('{"models":[]}');
      if (req.url === '/api/pull') { res.write('{"status":"pulling"}\n{"status":"pulling x","total":100,"completed":40}\n'); return setTimeout(() => res.end('{"status":"success"}\n'), 20); }
      if (req.url === '/api/delete') { assert.equal(JSON.parse(body).model, 'a:b'); return res.end(); }
      if (req.url === '/api/chat') { const b = JSON.parse(body); assert.equal(b.stream, false); return res.end(JSON.stringify({ message: { role: 'assistant', content: 'hi' } })); }
      res.statusCode = 404; res.end('{}');
    });
  });
  const events = [];
  const o = createOllama({ base, send: (_c, e) => events.push(e) });
  assert.deepEqual(await o.status(), { ok: true, running: true, version: '0.5.0' });
  assert.equal((await o.list()).models[0].params, '3B');
  assert.deepEqual((await o.ps()).models, []);
  assert.equal((await o.pull('llama3.2')).ok, true);
  assert.equal(events.at(-1).done, true);
  assert.ok(events.some((e) => e.percent === 40));
  assert.equal((await o.remove('a:b')).ok, true);
  assert.equal((await o.chat('llama3.2', [{ role: 'user', content: 'yo' }])).reply, 'hi');
  assert.equal((await o.pull('bad name; rm')).ok, false);
  s.close();
  assert.equal((await createOllama({ base: 'http://127.0.0.1:1' }).status()).running, false);
});

test('minecraft create verifies sha1 and writes eula only when accepted', async () => {
  const jar = Buffer.from('fake jar bytes');
  const sha1 = crypto.createHash('sha1').update(jar).digest('hex');
  let base;
  const { s, base: b } = await serve((req, res) => {
    if (req.url === '/manifest') return res.end(JSON.stringify({ latest: { release: '1.21' }, versions: [{ id: '1.21', type: 'release', url: `${base}/v/1.21`, releaseTime: 't' }] }));
    if (req.url === '/v/1.21') return res.end(JSON.stringify({ javaVersion: { majorVersion: 21 }, downloads: { server: { url: `${base}/jar`, sha1, size: jar.length } } }));
    if (req.url === '/jar') return res.end(jar);
    if (req.url === '/badjar') return res.end('tampered');
    res.statusCode = 404; res.end();
  });
  base = b;
  const dataDir = await tmp();
  const mc = createMinecraftHost({ dataDir, manifestUrl: `${base}/manifest`, allow: () => true });
  assert.equal((await mc.versions()).versions[0].id, '1.21');
  assert.equal((await mc.create({ name: '../x', version: '1.21' })).ok, false);
  assert.equal((await mc.create({ name: 'one', version: '1.21' })).ok, true);
  await assert.rejects(fs.stat(path.join(dataDir, 'minecraft/one/eula.txt')));
  assert.equal((await mc.create({ name: 'two', version: '1.21', eula: true, properties: { gamemode: 'creative', 'level-seed': '42' } })).ok, true);
  assert.match(await fs.readFile(path.join(dataDir, 'minecraft/two/eula.txt'), 'utf8'), /eula=true/);
  assert.match(await fs.readFile(path.join(dataDir, 'minecraft/two/server.properties'), 'utf8'), /gamemode=creative/);
  assert.equal((await mc.create({ name: 'two', version: '1.21' })).ok, false); // never overwrite
  const list = (await mc.list()).servers;
  assert.deepEqual(list.map((x) => [x.name, x.eula, x.javaMajor]), [['one', false, 21], ['two', true, 21]]);
  assert.equal((await mc.setProperties('one', { pvp: false, 'spawn-protection': 0 })).ok, true);
  assert.equal((await mc.list()).servers[0].properties.pvp, 'false');
  assert.equal((await mc.setProperties('one', { gamemode: 'x' })).ok, false);
  assert.equal((await mc.start('one')).ok, false); // EULA not accepted
  assert.equal(mc.command('one', 'say hi').ok, false);
  // A tampered jar is refused and its folder removed.
  const sha = 'a'.repeat(40);
  const bad = createMinecraftHost({ dataDir: await tmp(), manifestUrl: `${base}/m2`, allow: () => true });
  const { s: s2, base: base2 } = await serve((req, res) => {
    if (req.url === '/m2') return res.end(JSON.stringify({ versions: [{ id: '9', type: 'release', url: `${base2}/v` }] }));
    if (req.url === '/v') return res.end(JSON.stringify({ downloads: { server: { url: `${base2}/jar`, sha1: sha } } }));
    res.end('tampered');
  });
  const bad2 = createMinecraftHost({ dataDir: await tmp(), manifestUrl: `${base2}/m2`, allow: () => true });
  const r = await bad2.create({ name: 'x', version: '9' });
  assert.equal(r.ok, false); assert.match(r.error, /SHA-1/);
  assert.deepEqual((await bad2.list()).servers, []);
  // Default host rule refuses non-Mojang addresses.
  const strict = createMinecraftHost({ dataDir: await tmp(), manifestUrl: `${base}/manifest` });
  await assert.rejects(strict.versions(), /official Mojang/);
  s.close(); s2.close(); void bad;
});

test('minecraft start streams the console and takes commands (fake java)', async () => {
  const dataDir = await tmp();
  const fake = path.join(dataDir, 'fakejava.mjs');
  await fs.writeFile(fake, `#!/usr/bin/env node
if (process.argv.includes('-version')) { process.stderr.write('openjdk version "21.0.1" 2023\\n'); process.exit(0); }
console.log('Starting'); process.stdin.on('data', (d) => { const t = String(d).trim(); console.log('got ' + t); if (t === 'stop') process.exit(0); });`);
  await fs.chmod(fake, 0o755);
  const events = [];
  const mc = createMinecraftHost({ dataDir, javaCmd: fake, send: (_c, e) => events.push(e), allow: () => true });
  const dir = path.join(dataDir, 'minecraft/s'); await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'meta.json'), JSON.stringify({ name: 's', version: '1', javaMajor: 17 }));
  await fs.writeFile(path.join(dir, 'eula.txt'), 'eula=true\n');
  assert.equal((await mc.java()).major, 21);
  assert.equal((await mc.start('s')).ok, true);
  await wait(300);
  assert.equal(mc.command('s', 'say hello\nop x').ok, true);
  await wait(300);
  assert.ok(events.some((e) => e.type === 'minecraft-log' && e.line === 'got say hello op x'));
  await mc.stop('s'); await wait(400);
  assert.ok(events.some((e) => e.type === 'minecraft-state' && e.running === false));
  assert.ok(mc.lan(25565).addresses.every((a) => a.endsWith(':25565')));
});

test('updater checks, picks assets, verifies size and checksum', async () => {
  const file = Buffer.from('installer');
  const digest = `sha256:${crypto.createHash('sha256').update(file).digest('hex')}`;
  let base;
  const { s, base: b } = await serve((req, res) => {
    if (req.url === '/latest') return res.end(JSON.stringify({ tag_name: 'v1.2.0', html_url: 'https://github.com/x', body: 'notes', assets: [{ name: 'Setup-1.2.0.exe', size: file.length, browser_download_url: `${base}/dl/ok`, digest }, { name: 'Bad-1.2.0.exe', size: 999, browser_download_url: `${base}/dl/ok` }, { name: 'a.AppImage', size: 1, browser_download_url: `${base}/dl/ok` }] }));
    if (req.url.startsWith('/?per_page')) return res.end(JSON.stringify([{ tag_name: 'v2.0.0-beta.1', prerelease: true, assets: [] }]));
    if (req.url === '/dl/ok') return res.end(file);
    res.statusCode = 404; res.end();
  });
  base = b;
  const opened = [];
  const dataDir = await tmp();
  const u = createUpdater({ app: { getVersion: () => '1.1.0', quit() {} }, shell: { openPath: async (p) => { opened.push(p); return ''; } }, dataDir, api: base, allow: () => true, platform: 'win32', retryWait: async () => {} });
  const c = await u.check({});
  assert.equal(c.newer, true); assert.equal(c.latest, '1.2.0');
  assert.deepEqual(c.assets.map((a) => a.name), ['Setup-1.2.0.exe', 'Bad-1.2.0.exe']);
  assert.equal((await u.download({ name: 'Bad-1.2.0.exe' })).ok, false);
  assert.equal((await u.download({ name: 'evil.exe' })).ok, false);
  await assert.rejects(fs.stat(path.join(dataDir, 'updates/Bad-1.2.0.exe')));
  const d = await u.download({ name: 'Setup-1.2.0.exe' });
  assert.equal(d.ok, true); assert.equal(d.verified, 'size and SHA-256');
  assert.equal((await u.install({ name: 'Setup-1.2.0.exe' })).ok, true);
  assert.equal(opened.length, 1);
  assert.equal((await u.install({ name: '../../etc/passwd' })).ok, false);
  const pre = await u.check({ channel: 'prerelease' });
  assert.equal(pre.newer, true); assert.equal(pre.prerelease, true);
  s.close();
});

test('extension host runs a real child process with permissions and timeouts', async () => {
  const dataDir = await tmp();
  const events = [];
  const host = createExtensionHost({ dataDir, send: (_c, e) => events.push(e), timeoutMs: 600 });
  assert.deepEqual((await host.installSamples()).installed.sort(), ['big-download-warning', 'finished-log']);
  let list = await host.list();
  assert.equal(list.length, 2);
  // Consent is required before the first start.
  assert.equal((await host.setEnabled('finished-log', true)).needsConsent, true);
  assert.equal((await host.setEnabled('finished-log', true, ['torrents:read'])).ok, true);
  assert.equal(host.isRunning('finished-log'), true);
  assert.equal((await host.setEnabled('big-download-warning', true, ['torrents:read'])).needsConsent, true); // notify missing
  assert.equal((await host.setEnabled('big-download-warning', true, ['torrents:read', 'notify'])).ok, true);
  assert.equal(host.dispatch({ type: 'finished', id: '1', name: 'My Movie' }), 2);
  assert.equal(host.dispatch({ type: 'metadata', id: '2', name: 'Huge', size: 60 * 1024 ** 3 }), 2);
  await wait(500);
  const log = await fs.readFile(path.join(dataDir, 'extensions/finished-log/data/finished-downloads.log'), 'utf8');
  assert.match(log, /My Movie/);
  assert.ok(events.some((e) => e.type === 'extension-notify' && /Huge/.test(e.body)));
  assert.equal(host.isRunning('finished-log'), true);
  assert.equal(host.dispatch({ type: 'settings', secret: 'x' }), 0); // not an allowed event type
  // Changed permissions need consent again.
  const mf = path.join(dataDir, 'extensions/finished-log/manifest.json');
  const m = JSON.parse(await fs.readFile(mf, 'utf8')); m.permissions.push('notify');
  await fs.writeFile(mf, JSON.stringify(m));
  assert.equal((await host.list()).find((e) => e.id === 'finished-log').needsConsent, true);
  await host.setEnabled('finished-log', false);
  assert.equal(host.isRunning('finished-log'), false);
  host.shutdown();
});

test('an extension that never answers is stopped after the timeout', async () => {
  const dataDir = await tmp();
  const dir = path.join(dataDir, 'extensions/slow');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify({ id: 'slow', name: 'Slow', version: '1.0.0', main: 'main.js', permissions: ['torrents:read'] }));
  await fs.writeFile(path.join(dir, 'main.js'), 'process.stdin.resume();');
  const events = [];
  const host = createExtensionHost({ dataDir, send: (_c, e) => events.push(e), timeoutMs: 300 });
  assert.equal((await host.setEnabled('slow', true, ['torrents:read'])).ok, true);
  host.dispatch({ type: 'finished', id: '1', name: 'x' });
  await wait(700);
  assert.equal(host.isRunning('slow'), false);
  assert.ok(events.some((e) => e.type === 'extension-state' && /no answer/.test(e.reason)));
});
