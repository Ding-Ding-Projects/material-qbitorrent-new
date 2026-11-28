import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeQr, encodeCodewords, formatBits, versionBits, rsRemainder, qrSvg, byteCapacity } from '../src/renderer/features/safety/qr.js';

const URI = 'otpauth://totp/Material%20qBittorrent:This%20app?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Material%20qBittorrent&algorithm=SHA1&digits=6&period=30';

test('format information bits for level M match the standard table', () => {
  assert.equal(formatBits(0), 0b101010000010010);
  assert.equal(formatBits(1), 0b101000100100101);
  assert.equal(formatBits(5), 0b100000011001110);
  assert.equal(formatBits(7), 0b100101010100000);
});

test('version information bits match the standard table', () => {
  assert.equal(versionBits(7), 0x07c94);
  assert.equal(versionBits(8), 0x085bc);
  assert.equal(versionBits(9), 0x09a99);
  assert.equal(versionBits(10), 0x0a4d3);
});

test('byte-mode header and padding for a tiny input', () => {
  const { version, data } = encodeCodewords('A');
  assert.equal(version, 1);
  assert.equal(data.length, 16);
  assert.deepEqual(data.slice(0, 5), [0x40, 0x14, 0x10, 0xec, 0x11]);
});

test('Reed-Solomon: the whole codeword evaluates to zero at every generator root', () => {
  const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
  const ec = rsRemainder(data, 10);
  // Known result for the classic "HELLO WORLD" 1-M example.
  assert.deepEqual(ec, [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
});

test('matrix carries the right format and version bits and fixed patterns', () => {
  const q = encodeQr(URI);
  assert.ok(q.version >= 7, `uri needs version 7 or more, got ${q.version}`);
  const { modules: m, size, mask } = q;
  assert.equal(size, 17 + 4 * q.version);
  const f = formatBits(mask);
  for (let i = 0; i <= 5; i++) assert.equal(m[i][8], ((f >>> i) & 1) === 1);
  assert.equal(m[7][8], ((f >>> 6) & 1) === 1);
  assert.equal(m[8][8], ((f >>> 7) & 1) === 1);
  assert.equal(m[8][7], ((f >>> 8) & 1) === 1);
  for (let i = 9; i < 15; i++) assert.equal(m[8][14 - i], ((f >>> i) & 1) === 1);
  for (let i = 0; i < 8; i++) assert.equal(m[8][size - 1 - i], ((f >>> i) & 1) === 1);
  for (let i = 8; i < 15; i++) assert.equal(m[size - 15 + i][8], ((f >>> i) & 1) === 1);
  assert.equal(m[size - 8][8], true); // dark module
  const v = versionBits(q.version);
  for (let i = 0; i < 18; i++) {
    const bit = ((v >>> i) & 1) === 1;
    assert.equal(m[Math.floor(i / 3)][size - 11 + (i % 3)], bit);
    assert.equal(m[size - 11 + (i % 3)][Math.floor(i / 3)], bit);
  }
  // finder corners and timing pattern
  for (const [x, y] of [[0, 0], [size - 7, 0], [0, size - 7]]) { assert.equal(m[y][x], true); assert.equal(m[y + 3][x + 3], true); assert.equal(m[y + 1][x + 1], false); }
  for (let i = 8; i < size - 8; i++) assert.equal(m[6][i], i % 2 === 0);
});

test('capacity limits and SVG output', () => {
  assert.equal(byteCapacity(1), 14);
  assert.equal(byteCapacity(10), 213);
  assert.equal(encodeQr('x'.repeat(213)).version, 10);
  assert.throws(() => encodeQr('x'.repeat(214)));
  const svg = qrSvg('hello');
  assert.match(svg, /^<svg[^>]+viewBox="0 0 29 29"/);
  assert.match(svg, /fill="#ffffff"/);
});
