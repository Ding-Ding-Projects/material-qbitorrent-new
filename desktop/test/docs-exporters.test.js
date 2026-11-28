import test from 'node:test';
import assert from 'node:assert/strict';
import { exportRows, importRows, describeExport, parseDelimited, stripSecrets, diffValues, columnsOf } from '../src/renderer/features/docs/exporters.js';

const rows = [
  { name: 'Ubuntu, "LTS"', size: 5, tags: ['iso', 'linux'], meta: { a: 1 } },
  { name: 'line\nbreak', size: 7, tags: [], meta: null },
];

test('csv quoting: commas, quotes, newlines, CRLF', () => {
  const r = exportRows(rows, 'csv');
  const lines = r.text.split('\r\n');
  assert.equal(lines[0], 'name,size,tags,meta');
  assert.equal(lines[1], '"Ubuntu, ""LTS""",5,iso; linux,"{""a"":1}"');
  assert.ok(r.text.includes('"line\nbreak",7,,'));
  assert.equal(r.lineEnding, 'CRLF');
  assert.equal(r.encoding, 'UTF-8');
});

test('csv: BOM is optional and stated', () => {
  assert.ok(!exportRows(rows, 'csv').text.startsWith('\uFEFF'));
  const b = exportRows(rows, 'csv', { bom: true });
  assert.ok(b.text.startsWith('\uFEFF'));
  assert.match(b.encoding, /byte order mark/);
  assert.ok(!exportRows(rows, 'json', { bom: true }).text.startsWith('\uFEFF'));
});

test('csv: formula-looking text is guarded and says so', () => {
  const r = exportRows([{ a: '=SUM(A1)', b: '-5', c: '-x' }], 'csv');
  assert.match(r.text, /'=SUM\(A1\),-5,'-x/);
  assert.ok(r.notes.some((n) => /apostrophe/.test(n)));
  assert.match(exportRows([{ a: '=1' }], 'csv', { guardFormulas: false }).text, /\n=1\r\n/);
});

test('markdown escaping of pipes, markup and newlines', () => {
  const r = exportRows([{ 'a|b': 'x | y *z* <i>\nnext' }], 'markdown');
  assert.match(r.text, /\| a\\\|b \|/);
  assert.match(r.text, /x \\\| y \\\*z\\\* \\<i\\>\<br\>next/);
  assert.ok(r.notes.some((n) => /<br>/.test(n)));
});

test('html escapes cell text', () => {
  const r = exportRows([{ n: '<script>alert(1)</script> & "q"' }], 'html');
  assert.doesNotMatch(r.text, /<script>/);
  assert.match(r.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;q&quot;/);
});

test('lossy fields are disclosed; json and ndjson are not lossy', () => {
  const csv = exportRows(rows, 'csv');
  assert.ok(csv.notes.some((n) => /Field "tags": lists are joined/.test(n)));
  assert.ok(csv.notes.some((n) => /Field "meta": nested objects/.test(n)));
  assert.ok(csv.notes.some((n) => /Field "meta": null/.test(n)));
  assert.equal(csv.lossless, false);
  assert.match(describeExport(csv), /What this format changes/);
  const j = exportRows(rows, 'json');
  assert.equal(j.lossless, true);
  assert.deepEqual(JSON.parse(j.text), rows);
  assert.match(describeExport(j), /Nothing is lost/);
  assert.equal(exportRows(rows, 'ndjson').text.trim().split('\n').length, 2);
});

test('plain text and tsv shapes', () => {
  const t = exportRows([{ a: 'x', b: 'yy' }], 'text').text.split('\n');
  assert.equal(t[0], 'a  b');
  assert.equal(t[2], 'x  yy');
  assert.equal(exportRows([{ a: 'x', b: 'y' }], 'tsv').text, 'a\tb\r\nx\ty\r\n');
  assert.throws(() => exportRows([], 'yaml'), /Unknown export format/);
  assert.deepEqual(columnsOf([{ a: 1 }, { b: 2, a: 3 }]), ['a', 'b']);
});

test('round trip through csv, tsv, json and ndjson', () => {
  const flat = [{ name: 'a, "b"', note: 'two\nlines', n: '1' }, { name: ' pad ', note: '', n: '2' }];
  for (const f of ['csv', 'tsv', 'json', 'ndjson']) assert.deepEqual(importRows(exportRows(flat, f, { bom: true }).text, f), flat, f);
  assert.deepEqual(parseDelimited('a,b\r\n1,2\r\n'), [{ a: '1', b: '2' }]);
});

test('secrets are removed and the removed paths are reported', () => {
  const removed = [];
  const out = stripSecrets({ savePath: '/x', qbt: { url: 'u', passwordEnc: 'zzz', hasPassword: true }, machineVpn: { tokenEnc: 't', country: 'us' }, list: [{ apiKey: 'k', ok: 1 }] }, removed);
  assert.deepEqual(out, { savePath: '/x', qbt: { url: 'u', hasPassword: true }, machineVpn: { country: 'us' }, list: [{ ok: 1 }] });
  assert.deepEqual(removed.sort(), ['list[0].apiKey', 'machineVpn.tokenEnc', 'qbt.passwordEnc']);
});

test('diffValues lists added, removed and changed paths', () => {
  const d = diffValues({ a: 1, b: { c: 2, d: 3 }, e: 1 }, { a: 1, b: { c: 5 }, f: 2 });
  assert.deepEqual(d.map((x) => `${x.kind}:${x.path}`).sort(), ['added:f', 'changed:b.c', 'removed:b.d', 'removed:e']);
});

test('import planning compares rules by name', async () => {
  const { planByName, flattenObject } = await import('../src/renderer/features/docs/exporters.js');
  const cur = [{ name: 'a', dlKb: 1 }, { name: 'b', dlKb: 2 }];
  const plan = planByName(cur, [{ name: 'a', dlKb: 1 }, { name: 'b', dlKb: 9 }, { name: 'c', dlKb: 3 }]);
  assert.deepEqual([plan.add.length, plan.change.length, plan.same.length], [1, 1, 1]);
  assert.deepEqual(flattenObject({ a: { b: 1, c: [1, 2] }, d: 'x' }), [{ path: 'a.b', value: 1 }, { path: 'a.c', value: '[1,2]' }, { path: 'd', value: 'x' }]);
});
