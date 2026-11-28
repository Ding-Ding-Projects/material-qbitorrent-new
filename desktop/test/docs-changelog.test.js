import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inferType, filterEntries, groupByDay, parseTypedDate, exportChangelog, commitUrl, dayOf } from '../src/renderer/features/docs/changelog-core.js';
import { parseTag, parseLog } from '../scripts/gen-changelog.mjs';

const E = (date, subject, body = '', extra = {}) => ({ date, sha: subject.slice(0, 4).toLowerCase().replace(/\W/g, 'x') + '0000'.slice(0, 4), fullSha: '', subject, body, ...extra });
const entries = [
  E('2026-11-28T14:21:57-05:00', 'Register an empty docs feature group'),
  E('2026-11-28T13:48:52-05:00', 'Fix the appliance boot test console output', 'Writing to /dev/kmsg was hidden.'),
  E('2026-11-27T09:00:00+08:00', 'Design: 40 boards for the product features'),
  E('2026-11-20T09:00:00Z', 'Release: name assets the way GitHub serves them', '', { codeName: 'Wu Gok' }),
];

test('type inference from subjects', () => {
  assert.equal(inferType('Fix the appliance boot test'), 'fix');
  assert.equal(inferType('Appliance boot test: fixes the console'), 'fix');
  assert.equal(inferType('Design: 40 boards for features'), 'design');
  assert.equal(inferType('Release: name assets'), 'release');
  assert.equal(inferType('v0.1.0'), 'release');
  assert.equal(inferType('Add export centre'), 'feature');
  assert.equal(inferType(''), 'feature');
});

test('filter: text, regex, type and dates compose', () => {
  assert.equal(filterEntries(entries, { query: 'docs' }).entries.length, 1);
  assert.equal(filterEntries(entries, { query: 'KMSG' }).entries.length, 1, 'search also covers the body, ignoring case');
  assert.equal(filterEntries(entries, { query: '^(Fix|Design)', regex: true }).entries.length, 2);
  assert.equal(filterEntries(entries, { types: ['fix'] }).entries.length, 1);
  assert.equal(filterEntries(entries, { from: '2026-11-27', to: '2026-11-28' }).entries.length, 3);
  assert.equal(filterEntries(entries, { from: '2026-11-28' }).entries.length, 2);
  assert.equal(filterEntries(entries, { query: '^(Fix|Design)', regex: true, from: '2026-11-28' }).entries.length, 1);
  assert.equal(filterEntries(entries, { query: 'nothing matches this' }).entries.length, 0);
  const bad = filterEntries(entries, { query: '(', regex: true });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /Not a valid pattern/);
  assert.equal(filterEntries(entries, { query: '(' }).entries.length, 0, 'plain text mode treats ( as text');
});

test('grouping by the day the commit was written', () => {
  const g = groupByDay(entries);
  assert.deepEqual(g.map((x) => [x.day, x.entries.length]), [['2026-11-28', 2], ['2026-11-27', 1], ['2026-11-20', 1]]);
  assert.equal(dayOf(entries[2]), '2026-11-27');
});

test('typed dates report errors inline', () => {
  assert.deepEqual(parseTypedDate('2026-11-28'), { ok: true, value: '2026-11-28' });
  assert.equal(parseTypedDate('2026/1/5').value, '2026-01-05');
  assert.equal(parseTypedDate('Nov 28, 2026').value, '2026-11-28');
  assert.equal(parseTypedDate('28 Nov 2026').value, '2026-11-28');
  assert.equal(parseTypedDate('').value, '');
  assert.equal(parseTypedDate('2026-02-30').ok, false);
  assert.equal(parseTypedDate('2026-13-01').ok, false);
  assert.match(parseTypedDate('soon').error, /YYYY-MM-DD/);
});

test('exports match the visible filter and state the range', () => {
  const vis = filterEntries(entries, { types: ['fix'], from: '2026-11-01' }).entries;
  const filters = { types: ['fix'], from: '2026-11-01' };
  const md = exportChangelog(vis, 'md', filters);
  assert.match(md.text, /Range: 2026-11-01 to today/);
  assert.match(md.text, /## 2026-11-28/);
  assert.doesNotMatch(md.text, /Design:/);
  const json = JSON.parse(exportChangelog(vis, 'json', filters).text);
  assert.equal(json.entries.length, 1);
  assert.deepEqual(json.range, { from: '2026-11-01', to: null });
  assert.equal(json.entries[0].type, 'fix');
  const csv = exportChangelog(vis, 'csv', filters);
  assert.match(csv.text, /^\uFEFF?# range: 2026-11-01 to today\r\ndate,sha,fullSha,type/);
  assert.match(commitUrl('abc123'), /^https:\/\/github\.com\/Ding-Ding-Projects\/material-qbitorrent-new\/commit\/abc123$/);
});

test('generator: tag names and log parsing', () => {
  assert.deepEqual(parseTag('material-v0.1.0-Ma-Lai-Go-r32'), { tag: 'material-v0.1.0-Ma-Lai-Go-r32', version: '0.1.0', codeName: 'Ma Lai Go', build: 32 });
  assert.equal(parseTag('nightly'), null);
  const raw = `${'a'.repeat(40)}\u001f2026-11-28T14:21:57-05:00\u001fSubject one\u001fBody line\nClaude-Session: x\u001e\n${'b'.repeat(40)}\u001f2026-11-27T10:00:00+08:00\u001fSubject two\u001f\u001e`;
  const out = parseLog(raw, new Map([['b'.repeat(40), ['material-v0.1.0-Wu-Gok-r33']]]));
  assert.equal(out.length, 2);
  assert.equal(out[0].sha, 'aaaaaaaa');
  assert.equal(out[0].body, 'Body line');
  assert.equal(out[0].codeName, undefined);
  assert.equal(out[1].codeName, 'Wu Gok');
});

test('the committed fallback changelog has the documented fields', () => {
  const doc = JSON.parse(fs.readFileSync(new URL('../src/changelog.json', import.meta.url), 'utf8'));
  assert.ok(doc.entries.length > 0);
  for (const e of doc.entries) {
    assert.match(e.date, /^\d{4}-\d\d-\d\dT[\d:]+([+-]\d\d:\d\d|Z)$/);
    assert.match(e.fullSha, /^[0-9a-f]{40}$/);
    assert.equal(e.sha, e.fullSha.slice(0, 8));
    assert.equal(typeof e.subject, 'string');
    assert.equal(typeof e.body, 'string');
  }
});
