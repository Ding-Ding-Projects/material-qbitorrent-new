import test from 'node:test';
import assert from 'node:assert/strict';
import { clampSize, normalizeLayout, loadLayout, saveLayout, resetLayout, keySize, dragSize, LIMITS, DEFAULT_LAYOUT, LAYOUT_KEY } from '../src/renderer/shell/panels.js';
import { createProgress, describe, fmtBytes, fmtEta } from '../src/renderer/shell/updateprogress.js';
import { formatUpdated, provenanceOf, statusLine, shortCommit } from '../src/renderer/shell/provenance.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('panel size clamp: limits, viewport share, junk input', () => {
  assert.equal(clampSize(100, [300, 760]), 300);
  assert.equal(clampSize(9000, [300, 760]), 760);
  assert.equal(clampSize(500, [300, 760]), 500);
  assert.equal(clampSize(900, [300, 760], 800, 0.6), 480, 'never more than the share of a small window');
  assert.equal(clampSize(900, [300, 760], 200, 0.6), 300, 'the minimum still wins in a tiny window');
  assert.equal(clampSize('abc', [300, 760], Infinity, 0.7, 380), 380);
  assert.equal(clampSize(null, [300, 760], Infinity, 0.7, 380), 380);
  assert.equal(clampSize(NaN, [300, 760]), 300);
  assert.equal(clampSize(400.6, [300, 760]), 401);
});

test('layout: defaults, dock choice, clamping and persistence', () => {
  assert.deepEqual(normalizeLayout(null), DEFAULT_LAYOUT);
  assert.equal(normalizeLayout({ details: { dock: 'left' } }).details.dock, 'right');
  assert.equal(normalizeLayout({ details: { dock: 'bottom' } }).details.dock, 'bottom');
  assert.equal(normalizeLayout({ details: { w: 5 } }).details.w, LIMITS.details.w[0]);
  assert.equal(normalizeLayout({ drawer: { w: 99999 } }).drawer.w, LIMITS.drawer.w[1]);
  const s = mem();
  assert.deepEqual(loadLayout(s), DEFAULT_LAYOUT);
  saveLayout(s, { details: { dock: 'bottom', w: 500, h: 300 }, drawer: { w: 450 } });
  assert.deepEqual(loadLayout(s), { details: { dock: 'bottom', w: 500, h: 300 }, drawer: { w: 450 } });
  s.setItem(LAYOUT_KEY, '{not json');
  assert.deepEqual(loadLayout(s), DEFAULT_LAYOUT, 'corrupt storage falls back to defaults');
  saveLayout(s, { details: { dock: 'bottom', w: 500, h: 300 }, drawer: { w: 450 } });
  assert.deepEqual(resetLayout(s), DEFAULT_LAYOUT);
  assert.deepEqual(loadLayout(s), DEFAULT_LAYOUT);
});

test('keyboard and drag resizing', () => {
  const L = [300, 760];
  const o = { growKey: 'ArrowLeft', shrinkKey: 'ArrowRight' };
  assert.equal(keySize(380, 'ArrowLeft', L, o), 396);
  assert.equal(keySize(380, 'ArrowLeft', L, { ...o, shift: true }), 444);
  assert.equal(keySize(380, 'ArrowRight', L, o), 364);
  assert.equal(keySize(305, 'ArrowRight', L, { ...o, shift: true }), 300);
  assert.equal(keySize(380, 'Home', L, o), 300);
  assert.equal(keySize(380, 'End', L, o), 760);
  assert.equal(keySize(380, 'a', L, o), 380);
  assert.equal(dragSize(380, -50, -1, L, 1600, 0.6), 430, 'dragging a right-docked edge left grows the panel');
  assert.equal(dragSize(380, 5000, 1, L, 1600, 0.6), 760);
});

test('update progress: percent, speed, eta and the label', () => {
  let t = 0;
  const p = createProgress(() => t);
  let r = p.push({ got: 0, total: 1000 });
  assert.equal(r.percent, 0); assert.equal(r.speed, null); assert.equal(r.eta, null);
  t = 2000; r = p.push({ got: 400, total: 1000 });
  assert.equal(r.percent, 40); assert.equal(r.speed, 200); assert.equal(r.eta, 3);
  assert.match(describe(r), /40% · 400 B of 1000 B · 200 B\/s · 3s left/);
  r = p.push({ got: 5, total: 0 });
  assert.equal(r.percent, null);
  assert.match(describe(r), /^Downloading/);
  assert.equal(fmtBytes(1536), '1.5 KB');
  assert.equal(fmtEta(3700), '1h 1m left');
  assert.equal(fmtEta(null), 'time left unknown');
});

test('provenance: full local date, time with seconds and a named time zone', () => {
  const s = formatUpdated('2026-11-28T14:03:22Z', { locale: 'en-GB', timeZone: 'Asia/Hong_Kong' });
  assert.match(s, /Saturday/);
  assert.match(s, /28 November 2026/);
  assert.match(s, /22:03:22/);
  assert.match(s, /Hong Kong/);
  assert.equal(formatUpdated(null), null);
  assert.equal(formatUpdated('not a date'), null);
  assert.equal(shortCommit('0123456789abcdef0123456789abcdef01234567'), '0123456');
  assert.equal(shortCommit('local checkout'), null);
  const p = provenanceOf({ version: '1.2.3', builtAt: '2026-11-28T14:03:22Z', sourceCommit: 'abcdef1234567', codeName: 'Har Gow', codeNameZh: '蝦餃' }, { locale: 'en-US', timeZone: 'UTC' });
  assert.equal(p.codeName, 'Har Gow (蝦餃)');
  assert.match(statusLine(p), /^v1\.2\.3 · Har Gow \(蝦餃\) · build abcdef1 · Updated /);
  const none = provenanceOf({ version: '0.1.0' });
  assert.equal(none.available, false);
  assert.match(statusLine(none), /Updated: unavailable/);
});
