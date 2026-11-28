import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { decode, encode, addWebSeed, magnetWithWebSeed, infoHashOf, webSeedUrl } from '../src/main/share/torrent-webseed.mjs';

const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');
const info = { length: 5, name: 'a b.txt', 'piece length': 16384, pieces: Buffer.alloc(20, 7) };
const torrent = () => encode({ announce: 'udp://t.example:1337', info, 'created by': 'x' });

test('bencode round trip', () => {
  const v = { a: 1, b: [1, 'two', { c: Buffer.from([0, 255]) }], z: -5 };
  const back = decode(encode(v));
  assert.equal(back.a, 1); assert.equal(back.z, -5);
  assert.equal(back.b[1].toString(), 'two');
  assert.deepEqual([...back.b[2].c], [0, 255]);
  assert.deepEqual(encode(back), encode(v));
  assert.throws(() => decode(Buffer.from('i12')), /Bad bencode/);
  assert.throws(() => decode(Buffer.from('4:ab')), /Bad bencode/);
});

test('encode sorts dictionary keys', () => {
  assert.equal(encode({ b: 1, a: 2 }).toString(), 'd1:ai2e1:bi1ee');
});

test('addWebSeed keeps the infohash', () => {
  const t = torrent();
  const before = sha1(encode(info));
  const out = addWebSeed(t, 'https://x.trycloudflare.com/f/a%20b.txt');
  const d = decode(out);
  assert.equal(sha1(encode(d.info)), before);
  assert.equal(infoHashOf(out), before);
  assert.equal(infoHashOf(t), before);
  assert.deepEqual(d['url-list'].map(String), ['https://x.trycloudflare.com/f/a%20b.txt']);
  assert.equal(d.announce.toString(), 'udp://t.example:1337');
});

test('addWebSeed preserves non-canonical info bytes and merges existing urls', () => {
  // info dict with keys in non-sorted order: raw bytes must survive untouched
  const rawInfo = Buffer.from('d4:name1:x6:lengthi1e12:piece lengthi16384e6:pieces20:' + 'p'.repeat(20) + 'e', 'latin1');
  const t = Buffer.concat([Buffer.from('d8:url-list10:https://a/4:info'), rawInfo, Buffer.from('e')]);
  const out = addWebSeed(t, 'https://b/');
  assert.equal(infoHashOf(out), sha1(rawInfo));
  assert.deepEqual(decode(out)['url-list'].map(String), ['https://a/', 'https://b/']);
  assert.deepEqual(decode(addWebSeed(out, 'https://b/'))['url-list'].map(String), ['https://a/', 'https://b/']);
});

test('magnet gets an encoded ws param once', () => {
  const m = 'magnet:?xt=urn:btih:abc&dn=x';
  const ws = 'https://x.trycloudflare.com/f/a%20b.txt';
  const out = magnetWithWebSeed(m, ws);
  assert.equal(out, `${m}&ws=${encodeURIComponent(ws)}`);
  assert.equal(new URL(out).searchParams.get('ws'), ws);
  assert.equal(magnetWithWebSeed(out, ws), out);
});

test('web seed URL follows BEP 19 layout', () => {
  assert.equal(webSeedUrl('https://h.example/', [{ path: 'my file.iso' }]), 'https://h.example/f/my%20file.iso');
  assert.equal(webSeedUrl('https://h.example', [{ path: 'dir/a' }, { path: 'dir/b' }]), 'https://h.example/f/');
});
