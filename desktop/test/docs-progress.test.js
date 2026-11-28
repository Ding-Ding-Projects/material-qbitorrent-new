import test from 'node:test';
import assert from 'node:assert/strict';
import { runSteps, failureDetails, initialState } from '../src/renderer/features/docs/progress.js';
import { summarize, niceRange, approach, shouldAnnounce, trimWindow, formatBytesPerSecond } from '../src/renderer/features/docs/liveline.js';

test('runSteps: runs in order and reports every state change', async () => {
  const order = []; const seen = [];
  const steps = ['a', 'b', 'c'].map((id) => ({ id, label: id.toUpperCase(), run: async ({ results }) => { order.push(id); return (results.a || 0) + 1; } }));
  const r = await runSteps(steps, { onUpdate: (s) => seen.push(s.map((x) => x.status[0]).join('')) });
  assert.equal(r.ok, true);
  assert.deepEqual(order, ['a', 'b', 'c']);
  assert.equal(seen[0], 'rpp');
  assert.equal(seen.at(-1), 'ddd');
  assert.equal(r.results.b, 2);
});

test('runSteps: failure stops at the failing step and retry resumes from it', async () => {
  const runs = { a: 0, b: 0, c: 0 }; let failB = true;
  const steps = [
    { id: 'a', label: 'Read', run: async () => { runs.a++; return 'A'; } },
    { id: 'b', label: 'Check', run: async () => { runs.b++; if (failB) throw new Error('disk is full'); return 'B'; } },
    { id: 'c', label: 'Save', run: async ({ results }) => { runs.c++; return `${results.a}${results.b}`; } },
  ];
  const first = await runSteps(steps);
  assert.equal(first.ok, false);
  assert.equal(first.failedIndex, 1);
  assert.equal(first.error, 'disk is full');
  assert.deepEqual(first.steps.map((s) => s.status), ['done', 'failed', 'pending']);
  assert.deepEqual(runs, { a: 1, b: 1, c: 0 });
  assert.match(failureDetails('Import', first.steps, first.error, new Date('2026-01-01T00:00:00Z')), /\[failed\] Check: disk is full/);
  failB = false;
  const second = await runSteps(steps, { from: first.failedIndex, state: first.steps, results: first.results });
  assert.equal(second.ok, true);
  assert.deepEqual(runs, { a: 1, b: 2, c: 1 }, 'the finished first step is not run again');
  assert.equal(second.results.c, 'AB');
});

test('runSteps: optional steps can be skipped, a throwing listener is ignored, cancel stops', async () => {
  const ran = [];
  const steps = [{ id: 'x', label: 'X', run: async () => ran.push('x') }, { id: 'y', label: 'Slow extra', optional: true, run: async () => ran.push('y') }];
  const r = await runSteps(steps, { skip: ['y'], onUpdate: () => { throw new Error('listener'); } });
  assert.deepEqual(ran, ['x']);
  assert.deepEqual(r.steps.map((s) => s.status), ['done', 'skipped']);
  const ac = new AbortController(); ac.abort();
  assert.equal((await runSteps(steps, { signal: ac.signal })).error, 'Cancelled.');
  assert.deepEqual(initialState(steps).map((s) => s.status), ['pending', 'pending']);
});

test('live chart helpers: summary, range, easing, announcement gap', () => {
  assert.equal(summarize([]).count, 0);
  const s = summarize([1, 2, 3, 10, 4, 5, 20, 8].map((v, i) => ({ t: i, v })));
  assert.equal(s.min, 1); assert.equal(s.max, 20); assert.equal(s.latest, 8); assert.equal(s.count, 8);
  assert.equal(summarize([{ t: 0, v: 1 }, { t: 1, v: 1 }]).trend, 'flat');
  const [lo, hi] = niceRange(5, 5);
  assert.ok(hi > lo);
  assert.deepEqual(niceRange(NaN, 1), [0, 1]);
  assert.ok(niceRange(0, 100)[1] > 100);
  assert.equal(approach(0, 100), 8);
  assert.equal(approach(99.99999, 100), 100);
  assert.equal(shouldAnnounce(null, 5), true);
  assert.equal(shouldAnnounce(1000, 10999), false);
  assert.equal(shouldAnnounce(1000, 11000), true);
  const pts = [{ t: 0, v: 1 }, { t: 100000, v: 2 }];
  assert.equal(trimWindow(pts, 100000, 60000).length, 1);
  assert.equal(formatBytesPerSecond(1536), '1.5 KB/s');
  assert.equal(formatBytesPerSecond(0), '0 B/s');
});
