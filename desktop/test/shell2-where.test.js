import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWhere, parseWhere, walkPath, pathBetween } from '../src/renderer/shell/where.js';

test('deep link: build and parse round-trip', () => {
  const h = buildWhere({ view: 'settings', anchor: 'sid:speed.download-limit' });
  assert.equal(h, '#where=settings/sid%3Aspeed.download-limit');
  assert.deepEqual(parseWhere(h), { view: 'settings', anchor: { type: 'sid', value: 'speed.download-limit' }, path: [] });
  const h2 = buildWhere({ view: 'activity', anchor: 'id:chart', path: [2, 0, 1] });
  assert.deepEqual(parseWhere(h2), { view: 'activity', anchor: { type: 'id', value: 'chart' }, path: [2, 0, 1] });
  assert.deepEqual(parseWhere('#where=help'), { view: 'help', anchor: null, path: [] });
  assert.deepEqual(parseWhere('https://x/y#where=log'), { view: 'log', anchor: null, path: [] });
});

test('deep link: rejects anything unsafe or malformed', () => {
  for (const bad of ['', '#', '#nothing', '#where=', '#where=a b', '#where=<script>', '#where=settings/notype', '#where=settings/id:a/1..2', '#where=settings/id:a/x', '#where=a/id:b/1/extra', '#where=%E0%A4%A', '#where=settings/id:a%20b']) {
    assert.equal(parseWhere(bad), null, `should reject ${JSON.stringify(bad)}`);
  }
  assert.equal(buildWhere({ view: 'bad view' }), '');
  assert.equal(buildWhere({ view: 'ok', anchor: 'id:has space' }), '#where=ok');
  assert.equal(buildWhere({ view: 'ok', anchor: 'id:a', path: [-1] }), '#where=ok/id%3Aa');
  assert.equal(parseWhere('#where=a/id:b/' + '1.'.repeat(30) + '1'), null);
});

test('deep link: a view allow-list rejects unknown destinations', () => {
  assert.equal(parseWhere('#where=hacker', { views: ['settings', 'help'] }), null);
  assert.ok(parseWhere('#where=help', { views: ['settings', 'help'] }));
});

test('deep link: path walking finds the element, or the deepest one that exists', () => {
  const leaf = { children: [] }; const mid = { children: [leaf, { children: [] }] }; const root = { children: [{ children: [] }, mid] };
  leaf.parentElement = mid; mid.parentElement = root; root.children[0].parentElement = root; mid.children[1].parentElement = mid;
  assert.equal(walkPath(root, [1, 0]), leaf);
  assert.equal(walkPath(root, [1, 5, 2]), mid);
  assert.equal(walkPath(root, []), root);
  assert.deepEqual(pathBetween(root, leaf), [1, 0]);
  assert.deepEqual(pathBetween(root, root), []);
  assert.equal(pathBetween(root, { parentElement: null, children: [] }), null);
});
