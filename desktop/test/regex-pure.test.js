import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, explain, splitAtoms } from '../src/renderer/regex/explain.js';
import { generate, jsLiteral, pythonRaw, csharpVerbatim, psSingle, shSingle } from '../src/renderer/regex/codegen.js';
import { execute, runInThread, looksRunaway, traceSteps, runMatch } from '../src/renderer/regex/engine.js';
import { pushHistory, loadHistory, saveHistory, HISTORY_MAX } from '../src/renderer/regex/history.js';

test('tokenizer explains each part of a pattern', () => {
  const t = tokenize('^(?<user>\\w+)@[a-z]{2,4}\\.com$');
  assert.deepEqual(t.map((x) => x.text), ['^', '(?<user>', '\\w', '+', ')', '@', '[a-z]', '{2,4}', '\\.', 'c', 'o', 'm', '$']);
  assert.match(t[1].desc, /named "user"/);
  assert.match(t[3].desc, /one or more times, as many as possible/);
  assert.match(t[7].desc, /between 2 and 4/);
  assert.match(t[8].desc, /literal character "\."/);
  assert.equal(t[2].depth, 1);
});

test('tokenizer reports lazy quantifiers, lookarounds and mistakes', () => {
  assert.match(tokenize('a+?')[1].desc, /lazy/);
  assert.match(tokenize('(?=x)')[0].desc, /lookahead/);
  assert.equal(tokenize('(abc')[tokenize('(abc').length - 1].type, 'error');
  assert.equal(tokenize('*a')[0].type, 'error');
  assert.equal(tokenize('[abc')[0].type, 'error');
  assert.match(tokenize('[^a-c\\d]')[0].desc, /except.*"a" to "c".*digit/);
  assert.match(explain('a', 'gi').flags.join(' '), /ignore upper and lower case/);
});

test('splitAtoms keeps quantifiers and groups together', () => {
  assert.deepEqual(splitAtoms('ab+(c|d)*e'), ['a', 'b+', '(c|d)*', 'e']);
  assert.deepEqual(splitAtoms('a|b'), ['a|b']);
});

test('code generation escapes for each language', () => {
  assert.equal(jsLiteral('a/b[/]'), 'a\\/b[/]');
  assert.equal(pythonRaw('say "hi"\\d'), 'r"say \\"hi\\"\\d"');
  assert.equal(csharpVerbatim('say "hi"\\d'), '@"say ""hi""\\d"');
  assert.equal(psSingle("it's"), "'it''s'");
  assert.equal(shSingle("it's"), "'it'\\''s'");
  const py = generate('python', '(?<n>a)"', 'gi', '$<n>-$1');
  assert.match(py.code, /\(\?P<n>a\)/);
  assert.match(py.code, /re\.IGNORECASE/);
  assert.match(py.code, /\\\\g<n>-\\\\g<1>/);
  assert.match(generate('javascript', 'a/b', 'g').code, /\/a\\\/b\/g/);
  assert.match(generate('csharp', 'a', 'im').code, /IgnoreCase \| RegexOptions\.Multiline/);
  assert.match(generate('powershell', "it's", 'i').code, /'it''s'/);
  assert.match(generate('grep', "it's", 'i').code, /grep -Pi -- 'it'\\''s'/);
  assert.throws(() => generate('cobol', 'a'));
});

test('engine finds matches, groups and replacements', () => {
  const r = execute({ pattern: '(\\w)(\\d)?', flags: 'g', text: 'a1 b', replacement: '[$1]' });
  assert.equal(r.ok, true);
  assert.equal(r.matches.length, 2);
  assert.deepEqual(r.matches[1].groups, ['b', null]);
  assert.equal(r.replaced, '[a] [b]');
  assert.equal(execute({ pattern: '(', flags: '', text: '' }).ok, false);
  assert.equal(execute({ pattern: 'a*', flags: 'g', text: 'baa' }).matches.length, 3);
});

test('a runaway pattern shows "Took too long" in the in-thread fallback', async () => {
  assert.equal(looksRunaway('(a+)+$'), true);
  assert.equal(looksRunaway('^\\d+$'), false);
  const r = runInThread({ pattern: '(a+)+$', flags: '', text: `${'a'.repeat(40)}!` });
  assert.equal(r.timedOut, true);
  assert.equal(r.error, 'Took too long');
  const viaRun = await runMatch({ pattern: '(a+)+$', flags: '', text: `${'a'.repeat(40)}!` });
  assert.equal(viaRun.error, 'Took too long');
});

test('trace reports how far each piece gets', () => {
  const s = traceSteps(['a', 'b+', 'x'], '', 'abbc', 0);
  assert.deepEqual(s.map((x) => x.ok), [true, true, false]);
  assert.equal(s[1].text, 'abb');
});

test('benchmark runs N times', () => {
  const r = execute({ pattern: 'a', flags: '', text: 'banana', bench: 50 });
  assert.equal(r.bench.runs, 50);
});

test('history keeps 30 unique entries, newest first', () => {
  let l = [];
  for (let i = 0; i < 40; i++) l = pushHistory(l, { pattern: `p${i}`, flags: 'gi' });
  assert.equal(l.length, HISTORY_MAX);
  assert.equal(l[0].pattern, 'p39');
  l = pushHistory(l, { pattern: 'p10', flags: 'ig' });
  assert.equal(l[0].pattern, 'p10');
  assert.equal(l.length, HISTORY_MAX);
  const mem = new Map();
  const st = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  saveHistory(l, st);
  assert.equal(loadHistory(st).length, HISTORY_MAX);
});
