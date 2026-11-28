import test from 'node:test';
import assert from 'node:assert/strict';
import { list, apply, bind, kinds, validate, pieceSizeFor, PIECE_TABLE } from '../src/renderer/features/docs/presets.js';
import { Automation, ruleMatches } from '../src/core/automation.mjs';

function makeAutomation() {
  const settings = { limits: { dl: -1, up: -1 } };
  const a = new Automation({ getEngine: () => null, getSettings: () => settings, saveSettings: async () => {}, dataDir: '/tmp' });
  return { a, h: a.handlers() };
}

test('presets: every kind lists presets with id, title, creates and a payload', () => {
  for (const k of kinds()) {
    const items = list(k.id);
    assert.ok(items.length > 0, k.id);
    for (const p of items) { for (const f of ['id', 'title', 'description', 'creates']) assert.equal(typeof p[f], 'string', `${k.id}/${p.id}.${f}`); assert.ok(p.payload && p.sets, `${k.id}/${p.id}`); }
    assert.equal(new Set(items.map((p) => p.id)).size, items.length, `${k.id}: ids are unique`);
  }
  assert.deepEqual(list('nope'), []);
});

test('presets: RSS rules are accepted by automation and match what they promise', async () => {
  const { a, h } = makeAutomation();
  for (const p of list('rss-rule')) {
    assert.equal(validate('rss-rule', p.payload), '');
    const r = await h['rss:save-rule'](p.payload);
    assert.equal(r.ok, true, p.id);
    assert.equal(p.payload.enabled, false, 'starter rules are created switched off');
  }
  assert.equal(a.cfg.rss.rules.length, 4);
  const ubuntu = { ...list('rss-rule')[0].payload, enabled: true };
  assert.equal(ruleMatches(ubuntu, 'ubuntu-24.04.1-desktop-amd64.iso'), true);
  assert.equal(ruleMatches(ubuntu, 'ubuntu-25.04-beta-desktop-amd64.iso'), false);
  assert.equal(ruleMatches({ ...list('rss-rule')[3].payload, enabled: true }, 'archlinux-2026.11.01-x86_64.iso'), true);
});

test('presets: speed rules are accepted by automation unchanged', async () => {
  const { a, h } = makeAutomation();
  for (const p of list('speed-rule')) { const r = await h['speed:save-rule'](p.payload); assert.equal(r.ok, true, `${p.id}: ${r.error}`); }
  assert.equal(a.cfg.speedRules.length, 4);
  const w = a.cfg.speedRules.find((r) => r.name === 'Working hours');
  assert.deepEqual(w.when, { type: 'schedule', from: '09:00', to: '17:00', days: [1, 2, 3, 4, 5] });
  assert.equal(w.dlKb, 2048);
});

test('presets: scheduled settings with automation target pass auto:set; local ones pass the rule cleaner', async () => {
  const { a, h } = makeAutomation();
  for (const p of list('scheduled-settings')) {
    if (p.target === 'auto') { const out = await h['auto:set'](p.payload); assert.equal(out.schedule.enabled, true); assert.match(out.schedule.from, /^\d\d:\d\d$/); }
    else assert.equal(validate('scheduled-settings', p.payload), '', p.id);
  }
  assert.equal(a.cfg.schedule.from, '23:00');
});

test('presets: apply goes through the bound call, or local storage for local rules', async () => {
  const calls = [];
  const mem = new Map();
  bind({ call: async (ch, arg) => { calls.push([ch, arg]); return { ok: true }; }, storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) } });
  const r1 = await apply('rss-rule', 'ubuntu-desktop');
  assert.equal(r1.ok, true);
  assert.equal(calls[0][0], 'rss:save-rule');
  assert.equal(calls[0][1].name, 'Ubuntu desktop ISO');
  assert.equal((await apply('speed-rule', 'while-gaming')).ok, true);
  assert.equal(calls[1][0], 'speed:save-rule');
  const r3 = await apply('scheduled-settings', 'dark-at-night');
  assert.equal(r3.ok, true);
  const rules = JSON.parse(mem.get('mqb.f.scheduled-settings.rules'));
  assert.equal(rules.length, 1);
  assert.deepEqual(rules[0].patch, { 'appearance.theme': 'dark' });
  await apply('scheduled-settings', 'dark-at-night');
  assert.equal(JSON.parse(mem.get('mqb.f.scheduled-settings.rules')).length, 1, 'applying twice replaces, not duplicates');
  assert.equal((await apply('rss-rule', 'missing')).ok, false);
  const bad = await apply('categories', 'linux-isos', { ids: ['a'.repeat(40)] });
  assert.equal(bad.ok, true);
  assert.equal(calls.at(-1)[0], 'torrents:set-category');
  bind({ call: async () => ({ ok: false, error: 'Nope' }) });
  assert.equal((await apply('speed-rule', 'while-gaming')).error, 'Nope');
});

test('presets: creator trackers are valid announce URLs and piece size grows with size', () => {
  for (const p of list('torrent-creator').filter((x) => x.payload.trackers)) for (const t of p.payload.trackers) assert.match(t, /^(udp|https?):\/\/[^\s/]+\/announce$/, t);
  const MiB = 1024 * 1024; const GiB = 1024 * MiB;
  assert.equal(pieceSizeFor(10 * MiB), 32 * 1024);
  assert.equal(pieceSizeFor(700 * MiB), 512 * 1024);
  assert.equal(pieceSizeFor(5 * GiB), 4 * MiB);
  assert.equal(pieceSizeFor(100 * GiB), 16 * MiB);
  const seq = [1, 100, 300, 400, 800, 1500, 3000, 6000, 12000, 50000].map((m) => pieceSizeFor(m * MiB));
  assert.deepEqual(seq, [...seq].sort((x, y) => x - y));
  assert.equal(PIECE_TABLE.length, 10);
});
