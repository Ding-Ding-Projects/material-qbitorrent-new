import test from 'node:test';
import assert from 'node:assert/strict';
import * as TS from '../src/renderer/shell/tabstate.js';
import { nextTextSize, clampText } from '../src/renderer/shell/a11y.js';
import { parseEntries, filterEntries, trimEntries, unreadCount, MAX_ENTRIES } from '../src/renderer/shell/notify.js';

const ALL = ['transfers', 'machines', 'activity', 'tools', 'rss'];
const mem = (obj = {}) => ({ getItem: (k) => (k in obj ? obj[k] : null) });

test('fresh install opens every tab in page order', () => {
  const s = TS.loadState(mem(), ALL);
  assert.deepEqual(TS.openTabs(s), ALL); assert.deepEqual(s.offered, ALL); assert.deepEqual(s.closed, []);
});
test('an old install keeps its closed tabs and counts every known tab as offered', () => {
  const s = TS.loadState(mem({ 'mqb.closedTabs': '["rss"]' }), ALL);
  assert.deepEqual(s.closed, ['rss']); assert.deepEqual(TS.openTabs(s), ['transfers', 'machines', 'activity', 'tools']);
});
test('an update opens only never-offered tabs; closed tabs stay closed', () => {
  const before = { offered: ALL, closed: ['rss'], order: ALL, pinned: [] };
  const s = TS.loadState(mem({ 'mqb.tabs': JSON.stringify(before) }), [...ALL, 'brandnew']);
  assert.ok(TS.isOpen(s, 'brandnew')); assert.ok(!TS.isOpen(s, 'rss')); assert.ok(s.offered.includes('brandnew'));
  // a stale closed entry for a tab that was never offered cannot hide it
  const odd = TS.reconcile({ offered: ALL, closed: ['brandnew', 'rss'], order: ALL, pinned: [] }, [...ALL, 'brandnew']);
  assert.ok(TS.isOpen(odd, 'brandnew')); assert.ok(!TS.isOpen(odd, 'rss'));
});
test('closing then reloading keeps it closed; Open every tab reopens', () => {
  let s = TS.loadState(mem(), ALL);
  s = TS.closeTab(s, 'tools');
  const again = TS.loadState(mem({ 'mqb.tabs': TS.serialize(s) }), ALL);
  assert.ok(!TS.isOpen(again, 'tools'));
  assert.deepEqual(TS.closedTabs(TS.openEvery(again)), []);
});
test('home tab and pinned tabs cannot be closed', () => {
  let s = TS.loadState(mem(), ALL);
  assert.equal(TS.closeTab(s, 'transfers'), s);
  s = TS.togglePin(s, 'activity');
  assert.equal(TS.closeTab(s, 'activity'), s);
  assert.deepEqual(s.order.slice(0, 1), ['activity']); // pinned region first
  assert.equal(TS.isPinned(TS.togglePin(s, 'activity'), 'activity'), false);
});
test('reorder stays inside its region', () => {
  let s = TS.loadState(mem(), ALL);
  s = TS.moveTab(s, 'tools', -1);
  assert.deepEqual(s.order, ['transfers', 'machines', 'tools', 'activity', 'rss']);
  assert.equal(TS.moveTab(s, 'transfers', -1), s);
  s = TS.togglePin(s, 'rss');
  assert.equal(TS.placeBefore(s, 'tools', 'rss'), s); // cannot cross the pinned boundary
  s = TS.placeBefore(s, 'transfers', 'tools', true);
  assert.deepEqual(s.order, ['rss', 'machines', 'tools', 'transfers', 'activity']);
});
test('bulk close matching: empty and invalid are blocked, pinned excluded', () => {
  let s = TS.loadState(mem(), ALL);
  s = TS.togglePin(s, 'rss');
  const labels = { transfers: 'Transfers', machines: 'Download machines', activity: 'Activity', tools: 'Tools', rss: 'RSS' };
  assert.equal(TS.matchingTabs(s, labels, '  ').error, 'empty');
  assert.equal(TS.matchingTabs(s, labels, '(', { regex: true }).error, 'invalid');
  assert.deepEqual(TS.matchingTabs(s, labels, 'ti').ids, ['activity']);
  assert.deepEqual(TS.matchingTabs(s, labels, 'ti', { mode: 'not-contains' }).ids, ['machines', 'tools']); // not Transfers (home), not pinned RSS
  assert.deepEqual(TS.matchingTabs(s, labels, '^T', { regex: true }).ids, ['tools']);
  assert.deepEqual(TS.closedTabs(TS.closeMany(s, ['tools', 'activity'])), ['activity', 'tools']);
});

test('text size reaches 200% and cycles', () => {
  assert.equal(clampText(500), 200); assert.equal(clampText(10), 85);
  assert.equal(nextTextSize(175), 200); assert.equal(nextTextSize(200), 85); assert.equal(nextTextSize(100), 115);
});
test('notification helpers: cap, parse, search', () => {
  assert.equal(MAX_ENTRIES, 200);
  assert.equal(trimEntries(Array.from({ length: 250 }, (_, i) => i)).length, 200);
  const list = parseEntries(JSON.stringify([{ id: 'a', kind: 'warn', title: 'Disk low', body: 'x', at: 1, read: false }, { kind: 'bogus', title: 'Done', at: 2, read: true }, { nope: 1 }]));
  assert.equal(list.length, 2); assert.equal(list[1].kind, 'info'); assert.equal(unreadCount(list), 1);
  assert.deepEqual(filterEntries(list, 'disk').map((n) => n.id), ['a']);
  assert.equal(filterEntries(list, '^done', true).length, 1);
  assert.deepEqual(parseEntries('garbage'), []);
});
