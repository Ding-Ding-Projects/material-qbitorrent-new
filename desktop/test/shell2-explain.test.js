import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SETTINGS, SETTING_IDS, TABS, CARD_TAB, explanationFor, explanationById, fallbackExplanation, settingId, slug, tabForCard, provenance } from '../src/renderer/shell/explain.js';

const read = (p) => fs.readFileSync(new URL(`../src/renderer/${p}`, import.meta.url), 'utf8');

test('explanations: every entry has all four parts and a unique id', () => {
  assert.ok(SETTINGS.length >= 100);
  assert.equal(new Set(SETTING_IDS).size, SETTING_IDS.length, 'duplicate setting ids');
  for (const s of SETTINGS) {
    for (const k of ['does', 'def', 'when', 'risk']) assert.ok(typeof s[k] === 'string' && s[k].trim().length >= 2, `${s.id} is missing "${k}"`);
    assert.ok(TABS.some(([id]) => id === s.tab), `${s.id} has an unknown tab ${s.tab}`);
    assert.ok(!/TODO|lorem|placeholder/i.test(`${s.does}${s.when}${s.risk}`), `${s.id} has filler text`);
  }
});

test('explanations: lookup by card and label, and ids are stable slugs', () => {
  assert.equal(settingId('Speed', 'Download limit (KB/s)'), 'speed.download-limit');
  assert.equal(slug('  Hello,  World! '), 'hello-world');
  assert.equal(explanationFor('Speed', 'Download limit (KB/s)').id, 'speed.download-limit');
  assert.equal(explanationById('general.app-name').tab, 'general');
  assert.equal(explanationFor('Nope', 'Nothing'), null);
});

test('explanations: every row written in the Settings markup has a table entry', () => {
  const labels = new Set(SETTINGS.map((s) => slug(s.label)));
  const found = [];
  const collect = (src, re) => { for (const m of src.matchAll(re)) found.push(m[1].replace(/<[^>]*>/g, '').replace(/\$\{[^}]*\}/g, '').replace(/&amp;/g, '&').trim()); };
  const app = read('app.js');
  const settingsSrc = app.slice(app.indexOf('async function doRenderSettings'), app.indexOf('// States: none (no file)'));
  collect(settingsSrc, /class="setting"[^>]*>\s*(?:<span class="lbl"[^>]*>|<label[^>]*>)([^<$]+)/g);
  const feat = read('features.js');
  collect(feat.slice(0, feat.indexOf('// ---------- RSS ----------')), /\brow\('([^']+)'/g);
  collect(read('vpn.js'), /\brow\('([^']+)'/g);
  collect(read('vpn.js'), /\brow\(\s*`?([A-Za-z][^'`,]+)'?,/g);
  assert.ok(found.length > 40, `only ${found.length} rows found; the scan is broken`);
  const missing = [...new Set(found.filter((l) => l && !labels.has(slug(l))))];
  assert.deepEqual(missing, [], `rows without an explanation: ${missing.join(' | ')}`);
});

test('explanations: cards map to the eleven tabs and unknown cards go to Extras', () => {
  assert.deepEqual(TABS.map(([, l]) => l), ['General', 'Downloads', 'Connection', 'Speed', 'Download machines', 'VPN', 'Automation', 'Appearance', 'Accessibility', 'Extras', 'About']);
  assert.equal(tabForCard('Engine'), 'connection');
  assert.equal(tabForCard('Some extension card'), 'extras');
  for (const tab of Object.values(CARD_TAB)) assert.ok(TABS.some(([id]) => id === tab));
});

test('explanations: an unknown row gets an honest generic fallback, never invented facts', () => {
  const f = fallbackExplanation({ card: 'Ext', label: 'Thing', help: 'Does a thing.' });
  assert.equal(f.generic, true);
  assert.match(f.does, /Does a thing/);
  assert.match(f.def, /Not documented/);
});

test('explanations: provenance tells default from saved values', () => {
  const e = explanationFor('Accessibility', 'Text size');
  assert.match(provenance(e, { appearance: { textSize: 100 } }), /built-in default/);
  assert.match(provenance(e, { appearance: { textSize: 130 } }), /your saved value/);
  assert.match(provenance(fallbackExplanation({ card: 'X', label: 'Y' }), {}), /no built-in default/);
});
