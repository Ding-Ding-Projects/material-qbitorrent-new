import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, ruleMatches, scheduleActive } from '../src/core/automation.mjs';

const RSS = `<?xml version="1.0"?><rss version="2.0" xmlns:torrent="http://xmlns.ezrss.it/0.1/"><channel><title>Linux ISOs</title>
<item><title>ubuntu-24.04.1-desktop-amd64.iso</title><guid>u1</guid><link>https://example.org/u.torrent</link><enclosure url="https://example.org/u.torrent" length="6000000000" type="application/x-bittorrent"/></item>
<item><title>debian-12.8.0 beta</title><guid>d1</guid><torrent:magnetURI>magnet:?xt=urn:btih:dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c</torrent:magnetURI></item>
</channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title><entry><id>a1</id><title>Sintel</title><link rel="enclosure" type="application/x-bittorrent" href="https://example.org/s.torrent"/></entry></feed>`;

test('parses RSS with enclosures and magnet URIs', () => {
  const f = parseFeed(RSS);
  assert.equal(f.title, 'Linux ISOs');
  assert.equal(f.items.length, 2);
  assert.equal(f.items[0].link, 'https://example.org/u.torrent');
  assert.equal(f.items[0].size, 6000000000);
  assert.match(f.items[1].link, /^magnet:/);
});

test('parses Atom torrent links', () => {
  const f = parseFeed(ATOM);
  assert.equal(f.items[0].link, 'https://example.org/s.torrent');
});

test('rejects non-feeds', () => assert.throws(() => parseFeed('<html></html>'), /RSS or Atom/));

test('rules: must contain, must not contain, disabled, bad pattern', () => {
  const r = { enabled: true, mustContain: 'debian|ubuntu', mustNotContain: 'beta' };
  assert.equal(ruleMatches(r, 'ubuntu-24.04'), true);
  assert.equal(ruleMatches(r, 'debian-12.8.0 beta'), false);
  assert.equal(ruleMatches({ ...r, enabled: false }, 'ubuntu'), false);
  assert.equal(ruleMatches({ enabled: true, mustContain: '(' }, 'x'), false);
});

test('schedule windows, including across midnight', () => {
  const at = (d, h, m) => { const x = new Date(2026, 10, 22 + d, h, m); return x; }; // 2026-11-22 is a Sunday
  const s = { enabled: true, from: '08:00', to: '17:00', days: [1] };
  assert.equal(scheduleActive(s, at(1, 9, 0)), true);
  assert.equal(scheduleActive(s, at(1, 17, 0)), false);
  assert.equal(scheduleActive(s, at(2, 9, 0)), false);
  const night = { enabled: true, from: '22:00', to: '06:00', days: [0, 1, 2, 3, 4, 5, 6] };
  assert.equal(scheduleActive(night, at(0, 23, 30)), true);
  assert.equal(scheduleActive(night, at(0, 5, 59)), true);
  assert.equal(scheduleActive(night, at(0, 12, 0)), false);
  assert.equal(scheduleActive({ ...s, enabled: false }, at(1, 9, 0)), false);
});
