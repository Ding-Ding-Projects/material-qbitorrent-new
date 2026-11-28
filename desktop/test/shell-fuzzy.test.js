import test from 'node:test';
import assert from 'node:assert/strict';
import { fuzzyScore, highlight, parseRegexQuery, rank } from '../src/renderer/shell/fuzzy.js';

test('fuzzy: subsequence matches, misses return null', () => {
  assert.ok(fuzzyScore('txsz', 'Text size'));
  assert.equal(fuzzyScore('zzz', 'Text size'), null);
  assert.deepEqual(fuzzyScore('', 'anything'), { score: 0, indices: [] });
});
test('fuzzy: substring beats scattered match, prefix beats mid-word', () => {
  const sub = fuzzyScore('size', 'Text size').score;
  const scattered = fuzzyScore('size', 'Seeding items zone').score;
  assert.ok(sub > scattered);
  assert.ok(fuzzyScore('text', 'Text size').score > fuzzyScore('text', 'Context menu').score);
});
test('fuzzy: indices point at the matched characters and highlight escapes', () => {
  const r = fuzzyScore('ts', 'Text size');
  assert.ok(r.indices.every((i) => 'ts'.includes('Text size'[i].toLowerCase())));
  assert.equal(highlight('a<b', [0]), '<mark>a</mark>&lt;b');
  assert.equal(highlight('plain'), 'plain');
});
test('rank orders best first and honours regex mode', () => {
  const items = [{ label: 'Seeding' }, { label: 'Text size' }, { label: 'Sizes of things' }];
  assert.equal(rank(items, 'text')[0].item.label, 'Text size');
  const rx = parseRegexQuery('/^size/');
  assert.deepEqual(rank(items, '/^size/', { regex: rx }).map((r) => r.item.label), ['Sizes of things']);
});
test('regex query parsing', () => {
  assert.equal(parseRegexQuery('plain'), null);
  assert.equal(parseRegexQuery('/').empty, true);
  assert.ok(parseRegexQuery('/te+/').re.test('TEEE'));
  assert.ok(parseRegexQuery('/(/').error);
});
