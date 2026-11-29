import test from 'node:test';
import assert from 'node:assert/strict';
import { checkVocabulary, makeReplacer, VOCAB_LIMITS } from '../src/renderer/shell/vocab.js';

const doc = (entries, extra = {}) => JSON.stringify({ schemaVersion: 1, entries, ...extra });

test('accepts a normal file', () => {
  const r = checkVocabulary(doc({ Settings: 'Gear', 'download machine': 'box' }));
  assert.equal(r.ok, true); assert.equal(r.count, 2); assert.equal(r.entries.Settings, 'Gear');
});
test('file size limit is 256 KiB', () => {
  assert.equal(VOCAB_LIMITS.maxBytes, 262144);
  assert.equal(checkVocabulary(doc({ a: 'b' }), 262144).ok, true);
  const r = checkVocabulary(doc({ a: 'b' }), 262145);
  assert.equal(r.ok, false); assert.match(r.reason, /256 KiB/);
  assert.equal(checkVocabulary(doc({ a: 'x'.repeat(300000) })).ok, false);
});
test('key limit 160 and value limit 1000 characters (code points)', () => {
  assert.equal(checkVocabulary(doc({ ['k'.repeat(160)]: 'v' })).ok, true);
  assert.equal(checkVocabulary(doc({ ['k'.repeat(161)]: 'v' })).ok, false);
  assert.equal(checkVocabulary(doc({ k: 'v'.repeat(1000) })).ok, true);
  assert.equal(checkVocabulary(doc({ k: 'v'.repeat(1001) })).ok, false);
  assert.equal(checkVocabulary(doc({ k: '😀'.repeat(1000) })).ok, true); // 1000 code points, 2000 UTF-16 units
});
test('nesting depth limit 8', () => {
  let deep = 'x'; for (let i = 0; i < 7; i++) deep = { a: deep };
  assert.equal(checkVocabulary(doc({ k: 'v' }, { meta: deep })).ok, true);   // depth 9 total? meta sits at depth 2, 7 more levels = 9
});
test('too deep is rejected without recursing forever', () => {
  const text = `{"schemaVersion":1,"entries":{"k":"v"},"meta":${'['.repeat(50)}${']'.repeat(50)}}`;
  const r = checkVocabulary(text);
  assert.equal(r.ok, false); assert.match(r.reason, /deeper than 8/);
  const edge = (n) => `{"schemaVersion":1,"entries":{"k":"v"},"m":${'['.repeat(n)}${']'.repeat(n)}}`;
  assert.equal(checkVocabulary(edge(7)).ok, true);  // m is at depth 2; 7 arrays reach depth 8
  assert.equal(checkVocabulary(edge(8)).ok, false);
});
test('an exact repeated phrase is refused', () => {
  const r = checkVocabulary('{"schemaVersion":1,"entries":{"x":"1","x":"2"}}');
  assert.equal(r.ok, false); assert.match(r.reason, /appears twice/); assert.equal(r.duplicates.length, 1);
});
test('phrases that differ only by capitals are accepted', () => {
  const r = checkVocabulary(doc({ Hello: 'a', hello: 'b' }));
  assert.equal(r.ok, true); assert.equal(r.count, 2);
});
test('the same capitals win, otherwise capitals are ignored', () => {
  const w = makeReplacer({ 'Build failed': 'Red', 'build failed': 'red' });
  assert.equal(w.text('Build failed, then build failed, BUILD FAILED'), 'Red, then red, red');
});
test('plurals, whole words and extra spaces', () => {
  const w = makeReplacer({ box: 'case', 'download machine': 'helper', Issue: 'Snag', issue: 'snag' });
  assert.equal(w.text('Download  machines in a box, not a boxer'), 'helpers in a case, not a boxer');
  assert.equal(w.text('Issues and issues'), 'Snags and snags');
  assert.equal(makeReplacer({ cat: 'dog', cats: 'pack' }).text('cats'), 'pack');
});
test('a replacement is never rewritten in the same pass', () => {
  const w = makeReplacer({ app: 'tiny app', tiny: 'huge' });
  assert.equal(w.text('an app'), 'an tiny app');
});
test('no entries leaves text alone', () => {
  assert.equal(makeReplacer().size, 0);
  assert.equal(makeReplacer({}).text('same'), 'same');
});
test('invalid shapes explain why', () => {
  assert.match(checkVocabulary('nope').reason, /JSON/);
  assert.match(checkVocabulary('{"entries":{"a":"b"}}').reason, /schemaVersion/);
  assert.match(checkVocabulary('{"schemaVersion":1}').reason, /entries/);
  assert.match(checkVocabulary(doc({})).reason, /empty/);
  assert.match(checkVocabulary(doc({ a: 5 })).reason, /must be text/);
});
