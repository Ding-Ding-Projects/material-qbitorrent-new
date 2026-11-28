import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMagnet, base32ToHex, findMagnetArg } from '../src/shared/magnet.js';

const HEX = 'dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c';

test('parses a hex v1 magnet with name, trackers and web seeds', () => {
  const m = parseMagnet(`magnet:?xt=urn:btih:${HEX.toUpperCase()}&dn=Big+Buck+Bunny&tr=udp%3A%2F%2Ftracker.example%3A1337&tr=udp%3A%2F%2Ftracker.example%3A1337&ws=https%3A%2F%2Fexample.org%2Fbbb%2F&xl=276445467`);
  assert.equal(m.ok, true);
  assert.equal(m.infoHash, HEX);
  assert.equal(m.name, 'Big Buck Bunny');
  assert.deepEqual(m.trackers, ['udp://tracker.example:1337']);
  assert.deepEqual(m.webSeeds, ['https://example.org/bbb/']);
  assert.equal(m.length, 276445467);
});

test('decodes base32 info hashes', () => {
  assert.equal(base32ToHex('3WBFL3G4PSSV7MF37AJSHWDQMLNR63I4'), HEX);
  const m = parseMagnet('magnet:?xt=urn:btih:3WBFL3G4PSSV7MF37AJSHWDQMLNR63I4');
  assert.equal(m.infoHash, HEX);
});

test('accepts v2 btmh hashes', () => {
  const v2 = 'a'.repeat(64);
  const m = parseMagnet(`magnet:?xt=urn:btmh:1220${v2}&tr.1=udp://a:1&tr.2=udp://b:2`);
  assert.equal(m.ok, true);
  assert.equal(m.infoHashV2, v2);
  assert.equal(m.trackers.length, 2);
});

test('a bare 40-char hash becomes a magnet', () => {
  assert.equal(parseMagnet(HEX).infoHash, HEX);
});

test('rejects bad input with precise messages', () => {
  assert.match(parseMagnet('').error, /Paste/);
  assert.match(parseMagnet('https://example.org').error, /magnet:\?/);
  assert.match(parseMagnet('magnet:?dn=x').error, /info hash/);
  assert.match(parseMagnet('magnet:?xt=urn:btih:xyz').error, /40 hex/);
});

test('finds the magnet in argv', () => {
  assert.equal(findMagnetArg(['app.exe', '--flag', 'magnet:?xt=urn:btih:1']), 'magnet:?xt=urn:btih:1');
  assert.equal(findMagnetArg(['app.exe']), null);
});
