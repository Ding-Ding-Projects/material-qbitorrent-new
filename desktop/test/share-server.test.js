import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShareServer, parseRange } from '../src/main/share/share-server.mjs';
import { encode, decode } from '../src/main/share/torrent-webseed.mjs';

let dir; let srv; let port; const downloads = [];
const body = Buffer.from('0123456789abcdefghij');
const torrentBuf = encode({ info: { length: 20, name: 'data dir', 'piece length': 16384, pieces: Buffer.alloc(20) } });

function req(p, { headers = {}, method = 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    r.on('error', reject); r.end();
  });
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'share-test-'));
  fs.mkdirSync(path.join(dir, 'pub'));
  fs.writeFileSync(path.join(dir, 'pub', 'one.bin'), body);
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'secret');
  srv = createShareServer({
    files: [{ path: 'one.bin', abs: path.join(dir, 'pub', 'one.bin') }], name: 'one.bin', torrentBuf, magnet: 'magnet:?xt=urn:btih:abc',
    onDownload: (d) => downloads.push(d.downloads),
  });
  port = await srv.listen();
});
after(async () => { await srv.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('serves a whole file and advertises ranges', async () => {
  const r = await req('/f/one.bin');
  assert.equal(r.status, 200);
  assert.equal(r.headers['accept-ranges'], 'bytes');
  assert.deepEqual(r.body, body);
  await new Promise((r2) => setTimeout(r2, 50));
  assert.deepEqual(downloads, [1]);
});

test('Range requests return 206 with the right slice', async () => {
  const r = await req('/f/one.bin', { headers: { Range: 'bytes=5-9' } });
  assert.equal(r.status, 206);
  assert.equal(r.headers['content-range'], 'bytes 5-9/20');
  assert.equal(r.body.toString(), '56789');
  const open = await req('/f/one.bin', { headers: { Range: 'bytes=15-' } });
  assert.equal(open.body.toString(), 'fghij');
  const suffix = await req('/f/one.bin', { headers: { Range: 'bytes=-3' } });
  assert.equal(suffix.body.toString(), 'hij');
  const bad = await req('/f/one.bin', { headers: { Range: 'bytes=50-60' } });
  assert.equal(bad.status, 416);
  assert.equal(downloads.length, 1); // partial ranges are not complete downloads
});

test('traversal and unknown paths are 404', async () => {
  for (const p of ['/f/../secret.txt', '/f/%2e%2e/secret.txt', '/f/..%2fsecret.txt', '/f/pub/one.bin', '/f/', '/f/one.bin/..', '/f/%00', '/f/one.bin%5C..', '/nope', '/f/%E0%A4%A']) {
    assert.equal((await req(p)).status, 404, p);
  }
});

test('page, magnet and torrent carry the web seed from the request host', async () => {
  const h = { 'x-forwarded-host': 'cool-words.trycloudflare.com', 'x-forwarded-proto': 'https' };
  const page = await req('/', { headers: h });
  assert.equal(page.status, 200);
  assert.match(page.body.toString(), /Download directly/);
  assert.match(page.headers['content-security-policy'], /script-src 'nonce-/);
  const ws = 'https://cool-words.trycloudflare.com/f/one.bin';
  const magnet = (await req('/magnet', { headers: h })).body.toString();
  assert.equal(new URL(magnet).searchParams.get('ws'), ws);
  const t = await req('/torrent', { headers: h });
  assert.equal(t.headers['content-type'], 'application/x-bittorrent');
  assert.equal(decode(t.body)['url-list'][0].toString(), ws);
  assert.equal((await req('/', { headers: { host: 'bad host!' } })).status, 400);
  assert.equal((await req('/f/one.bin', { method: 'POST' })).status, 405);
});

test('parseRange edge cases', () => {
  assert.equal(parseRange(undefined, 10), null);
  assert.deepEqual(parseRange('bytes=0-99', 10), { start: 0, end: 9 });
  assert.equal(parseRange('bytes=5-2', 10), 'bad');
  assert.equal(parseRange('bytes=0-1,4-5', 10), null);
  assert.equal(parseRange('junk', 10), 'bad');
});

test('download limit ends the share', async () => {
  const s = createShareServer({ files: [{ path: 'one.bin', abs: path.join(dir, 'pub', 'one.bin') }], name: 'one.bin', magnet: 'm', maxDownloads: 1, token: 'tok' });
  const p = await s.listen();
  const get = (u) => new Promise((resolve) => http.get({ host: '127.0.0.1', port: p, path: u }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }));
  assert.equal(await get('/f/one.bin'), 200);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(await get('/f/one.bin'), 410);
  assert.equal(await get('/_mqb/tok/stats'), 200);
  assert.equal(await get('/_mqb/wrong/stats'), 410);
  await s.close();
});
