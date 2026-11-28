import test from 'node:test';
import assert from 'node:assert/strict';
import { TOURS, filterSteps, resolveStep, serializeTour, parseTour, placeCard, tourCommands } from '../src/renderer/tour.js';

const fake = (present) => (sel) => (present.includes(sel) ? { sel } : null);
const steps = [{ sel: '#a', title: 'A' }, { sel: '#b', title: 'B' }, { sel: '#c', title: 'C' }];

test('filterSteps separates missing targets', () => {
  const r = filterSteps(steps, fake(['#a', '#c']), (el) => !!el);
  assert.deepEqual(r.present.map((s) => s.title), ['A', 'C']);
  assert.deepEqual(r.missing.map((s) => s.title), ['B']);
});

test('resolveStep skips missing targets in both directions and reports them', () => {
  const q = fake(['#a', '#c']);
  const v = (el) => !!el;
  assert.deepEqual(resolveStep(steps, 1, 1, q, v), { index: 2, skipped: ['B'] });
  assert.deepEqual(resolveStep(steps, 1, -1, q, v), { index: 0, skipped: ['B'] });
  assert.deepEqual(resolveStep(steps, 0, 1, q, v), { index: 0, skipped: [] });
  assert.deepEqual(resolveStep(steps, 1, 1, fake(['#a']), v), { index: -1, skipped: ['B', 'C'] });
});

test('hidden elements (zero size) count as missing by default', () => {
  const q = (sel) => ({ getBoundingClientRect: () => (sel === '#a' ? { width: 0, height: 0 } : { width: 10, height: 10 }) });
  assert.equal(resolveStep(steps, 0, 1, q).index, 1);
});

test('tour progress saves and resumes', () => {
  const raw = serializeTour({ active: 'rss', last: { rss: 2, settings: 1 }, done: { help: true } });
  assert.deepEqual(parseTour(raw), { active: 'rss', last: { rss: 2, settings: 1 }, done: { help: true } });
});

test('tour progress drops unknown tours and out-of-range steps', () => {
  const raw = JSON.stringify({ v: 1, active: 'nope', last: { rss: 99, log: 1, ghost: 0 }, done: { ghost: true } });
  assert.deepEqual(parseTour(raw), { active: null, last: { log: 1 }, done: {} });
  assert.deepEqual(parseTour('garbage'), { active: null, last: {}, done: {} });
});

test('every view has a tour of 3 to 6 steps', () => {
  for (const v of ['transfers', 'machines', 'activity', 'tools', 'rss', 'searchv', 'log', 'help', 'settings']) {
    assert.ok(TOURS[v], v);
    assert.ok(TOURS[v].steps.length >= 3 && TOURS[v].steps.length <= 6, v);
  }
  assert.ok(TOURS.overview);
});

test('palette commands cover every page', () => {
  const cmds = tourCommands({});
  assert.equal(cmds[0][0], 'Take a tour');
  assert.equal(cmds.length, Object.keys(TOURS).length);
  assert.ok(cmds.some((c) => c[0] === 'Tour: Settings'));
});

test('card placement stays on screen', () => {
  assert.deepEqual(placeCard({ left: 1000, top: 10, bottom: 40 }, 1100, 800), { left: 728, top: 56 });
  const p = placeCard({ left: 5, top: 700, bottom: 740 }, 1100, 800);
  assert.equal(p.left, 12);
  assert.ok(p.top + 240 <= 800);
});
