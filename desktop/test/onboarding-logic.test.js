import test from 'node:test';
import assert from 'node:assert/strict';
import { stepsFor, nextStep, prevStep, progressOf, validateFolder, validateQbt, serializeProgress, parseProgress, resumeStep } from '../src/renderer/onboarding.js';

const ids = (s) => s.map((x) => x.id);

test('machines step appears only for the machines engine', () => {
  assert.deepEqual(ids(stepsFor({ engine: 'builtin' })), ['welcome', 'folder', 'magnet', 'comfort', 'done']);
  assert.deepEqual(ids(stepsFor({ engine: 'machines' })), ['welcome', 'folder', 'magnet', 'machines', 'comfort', 'done']);
  assert.deepEqual(ids(stepsFor({ engine: 'machines' }, { hosted: true })), ['welcome', 'folder', 'comfort', 'done']);
});

test('navigation clamps at both ends and marks optional steps', () => {
  const s = stepsFor({ engine: 'machines' });
  assert.equal(prevStep(s, 'welcome'), 'welcome');
  assert.equal(nextStep(s, 'done'), 'done');
  assert.equal(nextStep(s, 'folder'), 'magnet');
  assert.deepEqual(s.filter((x) => x.optional).map((x) => x.id), ['magnet', 'machines', 'comfort']);
  assert.equal(s.find((x) => x.id === 'folder').optional, false);
});

test('progress numbers follow the visible steps', () => {
  const s = stepsFor({ engine: 'builtin' });
  assert.deepEqual(progressOf(s, 'welcome'), { n: 1, m: 5, pct: 20 });
  assert.deepEqual(progressOf(s, 'done'), { n: 5, m: 5, pct: 100 });
});

test('folder validation rejects empty and relative paths', () => {
  assert.equal(validateFolder('  ').ok, false);
  assert.equal(validateFolder('Downloads').ok, false);
  assert.equal(validateFolder('C:\\Users\\me\\Downloads').ok, true);
  assert.equal(validateFolder('/home/me/dl').ok, true);
  assert.equal(validateFolder('\\\\nas\\share\\x').ok, true);
  assert.equal(validateFolder('/tmp/a*b').ok, false);
});

test('qBittorrent fields are validated', () => {
  assert.equal(validateQbt({ url: '', username: 'a' }).ok, false);
  assert.equal(validateQbt({ url: 'ftp://x', username: 'a' }).ok, false);
  assert.equal(validateQbt({ url: 'http://127.0.0.1:8080', username: '' }).ok, false);
  assert.equal(validateQbt({ url: 'http://127.0.0.1:8080', username: 'admin' }).ok, true);
});

test('save and resume round trip, never storing the password', () => {
  const answers = { engine: 'qbittorrent', qbt: { url: 'http://h', username: 'u', password: 'secret' }, skipped: ['magnet'] };
  const raw = serializeProgress({ step: 'folder', answers });
  assert.ok(!raw.includes('secret'));
  const back = parseProgress(raw);
  assert.equal(back.step, 'folder');
  assert.deepEqual(back.answers.skipped, ['magnet']);
  assert.equal(answers.qbt.password, 'secret');
  assert.equal(resumeStep(back, stepsFor(back.answers)), 'folder');
});

test('resume falls back safely on bad or stale data', () => {
  assert.equal(parseProgress('not json'), null);
  assert.equal(parseProgress(JSON.stringify({ v: 2, step: 'x', answers: {} })), null);
  assert.equal(parseProgress(null), null);
  const s = stepsFor({ engine: 'builtin' });
  assert.equal(resumeStep({ step: 'machines', answers: {} }, s), 'welcome');
  assert.equal(resumeStep(null, s), 'welcome');
});
