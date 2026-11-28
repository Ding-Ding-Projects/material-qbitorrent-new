import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { parseTunnelUrl, assetNameFor, pickAsset, findChecksum, findCloudflared, runQuickTunnel } from '../src/main/share/cloudflared.mjs';

const STDERR = `2026-11-28T10:00:00Z INF Thank you for trying Cloudflare Tunnel. Doing so, without a Cloudflare account, is a quick way to experiment and try it out.
2026-11-28T10:00:00Z INF Requesting new quick Tunnel on trycloudflare.com...
2026-11-28T10:00:02Z INF +--------------------------------------------------------------------------------------------+
2026-11-28T10:00:02Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2026-11-28T10:00:02Z INF |  https://rapid-purple-fox-demo.trycloudflare.com                                           |
2026-11-28T10:00:02Z INF +--------------------------------------------------------------------------------------------+`;

test('parses the quick tunnel URL from stderr', () => {
  assert.equal(parseTunnelUrl(STDERR), 'https://rapid-purple-fox-demo.trycloudflare.com');
  assert.equal(parseTunnelUrl('failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": EOF'), null);
  assert.equal(parseTunnelUrl('nothing here'), null);
});

test('asset names per platform and arch', () => {
  assert.equal(assetNameFor('win32', 'x64'), 'cloudflared-windows-amd64.exe');
  assert.equal(assetNameFor('win32', 'ia32'), 'cloudflared-windows-386.exe');
  assert.equal(assetNameFor('darwin', 'arm64'), 'cloudflared-darwin-arm64.tgz');
  assert.equal(assetNameFor('darwin', 'x64'), 'cloudflared-darwin-amd64.tgz');
  assert.equal(assetNameFor('linux', 'x64'), 'cloudflared-linux-amd64');
  assert.equal(assetNameFor('linux', 'arm64'), 'cloudflared-linux-arm64');
  assert.equal(assetNameFor('linux', 'riscv64'), null);
  assert.equal(assetNameFor('freebsd', 'x64'), null);
});

const H = (c) => c.repeat(64);
const release = {
  body: `Release notes\n\n**SHA256 Checksums:**\n\n\`\`\`\ncloudflared-linux-amd64: ${H('a')}\ncloudflared-darwin-arm64.tgz: ${H('b')}\n${H('c')}  cloudflared-windows-amd64.exe\n\`\`\``,
  assets: ['cloudflared-linux-amd64', 'cloudflared-linux-arm64', 'cloudflared-darwin-arm64.tgz', 'cloudflared-darwin-amd64.tgz', 'cloudflared-windows-amd64.exe', 'cloudflared-windows-386.exe']
    .map((name) => ({ name, size: 10, browser_download_url: `https://github.com/cloudflare/cloudflared/releases/download/x/${name}` })),
};

test('picks the asset and finds its checksum', () => {
  const a = pickAsset(release, 'linux', 'x64');
  assert.equal(a.name, 'cloudflared-linux-amd64');
  assert.equal(a.sha256, H('a'));
  assert.equal(a.isTgz, false);
  const m = pickAsset(release, 'darwin', 'arm64');
  assert.equal(m.sha256, H('b')); assert.equal(m.isTgz, true);
  assert.equal(pickAsset(release, 'win32', 'x64').sha256, H('c'));
  assert.equal(pickAsset(release, 'linux', 'arm64').sha256, null); // not listed: no verification
  assert.throws(() => pickAsset(release, 'linux', 'mips'), /no download/);
  assert.throws(() => pickAsset({ assets: [] }, 'linux', 'x64'), /no file named/);
});

test('prefers the asset digest when GitHub provides one', () => {
  const r = { body: '', assets: [{ name: 'cloudflared-linux-amd64', digest: `sha256:${H('d')}` }] };
  assert.equal(findChecksum(r, 'cloudflared-linux-amd64'), H('d'));
});

test('finds cloudflared in dataDir/bin before PATH', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-'));
  fs.mkdirSync(path.join(dir, 'bin'));
  assert.equal(findCloudflared(dir, { env: { PATH: '' }, platform: 'linux' }), null);
  const p = path.join(dir, 'bin', 'cloudflared');
  fs.writeFileSync(p, '#!/bin/sh\n', { mode: 0o755 });
  assert.equal(findCloudflared(dir, { env: { PATH: '' }, platform: 'linux' }), p);
  fs.rmSync(dir, { recursive: true, force: true });
});

function fakeChild() {
  const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => { c.killed = true; };
  return c;
}

test('runQuickTunnel resolves on the URL and times out clearly', async () => {
  const c = fakeChild(); let args;
  const p = runQuickTunnel({ bin: 'cf', port: 4321, spawnImpl: (b, a) => { args = a; return c; } });
  c.stderr.emit('data', Buffer.from('INF Requesting new quick Tunnel\n'));
  c.stderr.emit('data', Buffer.from(STDERR));
  const t = await p;
  assert.equal(t.url, 'https://rapid-purple-fox-demo.trycloudflare.com');
  assert.deepEqual(args, ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:4321']);

  const c2 = fakeChild();
  await assert.rejects(runQuickTunnel({ bin: 'cf', port: 1, timeoutMs: 40, spawnImpl: () => c2 }), /within 0 seconds|did not give a public link/);
  assert.equal(c2.killed, true);

  const c3 = fakeChild();
  const p3 = runQuickTunnel({ bin: 'cf', port: 1, spawnImpl: () => c3 });
  c3.emit('exit', 1);
  await assert.rejects(p3, /stopped early/);
});
