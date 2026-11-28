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

test('download goals pause at a percentage or size and clear on resume', async () => {
  const { Automation, goalReached } = await import('../src/core/automation.mjs');
  assert.equal(goalReached({ type: 'percent', value: 50 }, { progress: 0.49, size: 100 }), false);
  assert.equal(goalReached({ type: 'percent', value: 50 }, { progress: 0.5, size: 100 }), true);
  assert.equal(goalReached({ type: 'bytes', value: 10 * 2 ** 30 }, { progress: 0.2, size: 50 * 2 ** 30 }), true);
  let t = { id: 'a'.repeat(40), name: 'Sintel', progress: 0.6, size: 1000, state: 'downloading', ratio: 0, addedOn: 1 };
  const paused = [];
  const engine = { kind: 'qbittorrent', list: () => [t], pause: async (ids) => { paused.push(...ids); t = { ...t, state: 'paused' }; }, resume: async () => {}, setLimits: async () => {}, remove: async () => {} };
  const settings = { limits: { dl: -1, up: -1 } };
  const events = [];
  const a = new Automation({ getEngine: () => engine, getSettings: () => settings, saveSettings: async () => {}, dataDir: '/tmp', onEvent: (e) => events.push(e) });
  const h = a.handlers();
  assert.equal((await h['goals:set']({ ids: [t.id], type: 'percent', value: 150 })).ok, false);
  await h['goals:set']({ ids: [t.id], type: 'percent', value: 50 });
  assert.deepEqual(paused, [t.id]);
  assert.ok(events.some((e) => e.type === 'goal-reached'));
  assert.equal(settings.automation.goals[t.id].reached, true);
  t = { ...t, state: 'downloading' }; // the user pressed Resume
  await a.tick();
  assert.equal(settings.automation.goals[t.id], undefined, 'goal cleared so the rest finishes');
});

test('seeding is off by default: finished torrents stop, and turning it on resumes them', async () => {
  const { Automation } = await import('../src/core/automation.mjs');
  let t = { id: 'b'.repeat(40), name: 'Big Buck Bunny', progress: 1, size: 10, state: 'seeding', ratio: 0.1, addedOn: 1, downloaded: 10 };
  const calls = [];
  const engine = { kind: 'qbittorrent', list: () => [t], pause: async (ids) => { calls.push(['pause', ids]); t = { ...t, state: 'completed' }; }, resume: async (ids) => { calls.push(['resume', ids]); t = { ...t, state: 'seeding' }; }, setLimits: async () => {}, remove: async () => {} };
  const settings = { limits: {} };
  const a = new Automation({ getEngine: () => engine, getSettings: () => settings, saveSettings: async () => {}, dataDir: '/tmp' });
  await a.tick();
  assert.deepEqual(calls[0], ['pause', [t.id]]);
  assert.equal((await a.handlers()['seeding:get']()).seeding, false);
  await a.handlers()['seeding:set'](true);
  assert.deepEqual(calls[1], ['resume', [t.id]]);
  assert.equal(t.state, 'seeding');
});

test('NordVPN server rotation every N GB downloaded', async () => {
  const { Automation } = await import('../src/core/automation.mjs');
  const GB = 1073741824;
  let t = { id: 'c'.repeat(40), name: 'Sintel', progress: 0.1, size: 20 * GB, state: 'downloading', ratio: 0, addedOn: 1, downloaded: 0, dlspeed: 1, upspeed: 0 };
  const engine = { kind: 'builtin', list: () => [t], pause: async () => {}, resume: async () => {}, setLimits: async () => {}, remove: async () => {} };
  const settings = { limits: {} };
  let rotations = 0;
  const a = new Automation({ getEngine: () => engine, getSettings: () => settings, saveSettings: async () => {}, dataDir: '/tmp', getRotator: () => async () => { rotations++; return { ok: true, server: 'ca1234.nordvpn.com' }; } });
  const h = a.handlers();
  assert.equal((await h['rotation:set']({ enabled: true, everyGb: 0, everyMinutes: 0 })).ok, false);
  await h['rotation:set']({ enabled: true, everyGb: 2, everyMinutes: 0 });
  await a.tick();
  t = { ...t, downloaded: 1.5 * GB }; await a.tick();
  assert.equal(rotations, 0);
  t = { ...t, downloaded: 2.1 * GB }; await a.tick();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(rotations, 1);
  t = { ...t, downloaded: 3 * GB }; await a.tick();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(rotations, 1, 'counter restarted after the switch');
  const st = await h['rotation:get']();
  assert.ok(st.status[0].nextInBytes > 0);
});

test('smart speed rules: conditions and lowest-cap-wins', async () => {
  const { ruleActive, combineLimits } = await import('../src/core/automation.mjs');
  const GB = 1073741824;
  const facts = { now: new Date(2026, 10, 23, 20, 0), torrents: [{ progress: 0.2, state: 'downloading', size: 40 * GB }], processes: ['C:\\Program Files (x86)\\Steam\\steamapps\\common\\Counter-Strike Global Offensive\\game\\bin\\win64\\cs2.exe', 'explorer.exe'], vpnOn: true, ha: new Map([['person.brother', 'home']]) };
  assert.equal(ruleActive({ enabled: true, when: { type: 'schedule', from: '18:00', to: '23:00', days: [1] } }, facts), true);
  assert.equal(ruleActive({ enabled: true, when: { type: 'size', minGb: 30 } }, facts), true);
  assert.equal(ruleActive({ enabled: true, when: { type: 'size', minGb: 50 } }, facts), false);
  assert.equal(ruleActive({ enabled: true, when: { type: 'process', steam: true, names: '' } }, facts), true);
  assert.equal(ruleActive({ enabled: true, when: { type: 'process', steam: false, names: 'VALORANT.exe, cs2.exe' } }, facts), true);
  assert.equal(ruleActive({ enabled: true, when: { type: 'process', steam: false, names: 'VALORANT.exe' } }, facts), false);
  assert.equal(ruleActive({ enabled: true, when: { type: 'vpn', state: 'off' } }, facts), false);
  assert.equal(ruleActive({ enabled: true, when: { type: 'homeassistant', entity: 'person.brother', op: 'is', value: 'Home' } }, facts), true);
  assert.equal(ruleActive({ enabled: true, when: { type: 'homeassistant', entity: 'person.brother', op: 'not', value: 'home' } }, facts), false);
  assert.equal(ruleActive({ enabled: false, when: { type: 'vpn', state: 'on' } }, facts), false);
  assert.deepEqual(combineLimits({ dl: -1, up: 500 }, [{ dl: 300 * 1024, up: 0 }, { dl: 100 * 1024, up: 50 * 1024 }]), { dl: 100 * 1024, up: 500 > 50 * 1024 ? 50 * 1024 : 500 });
  assert.deepEqual(combineLimits({ dl: -1, up: -1 }, []), { dl: -1, up: -1 });
});

test('Home Assistant rule caps speed while the entity matches', async () => {
  const http = await import('node:http');
  let state = 'home';
  const srv = http.createServer((req, res) => {
    if (req.headers.authorization !== 'Bearer t0k') { res.writeHead(401); return res.end(); }
    if (req.url === '/api/') { res.writeHead(200); return res.end('{"message":"API running."}'); }
    if (req.url === '/api/states/person.brother') { res.writeHead(200); return res.end(JSON.stringify({ state, attributes: { friendly_name: 'Brother' } })); }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const { Automation } = await import('../src/core/automation.mjs');
  const limits = [];
  const engine = { kind: 'builtin', list: () => [], pause: async () => {}, resume: async () => {}, setLimits: async (l) => limits.push(l), remove: async () => {} };
  const settings = { limits: { dl: -1, up: -1 } };
  const a = new Automation({ getEngine: () => engine, getSettings: () => settings, saveSettings: async () => {}, dataDir: '/tmp' });
  const h = a.handlers();
  assert.equal((await h['ha:connect']({ url, token: 'bad' })).ok, false);
  assert.equal((await h['ha:connect']({ url, token: 't0k' })).ok, true);
  assert.equal((await h['ha:state']({ entity: 'person.brother' })).state, 'home');
  await h['speed:save-rule']({ name: 'Brother home', when: { type: 'homeassistant', entity: 'person.brother', op: 'is', value: 'home' }, dlKb: 300, upKb: 50 });
  assert.deepEqual(limits.at(-1), { dl: 300 * 1024, up: 50 * 1024 });
  assert.deepEqual((await h['speed:get']()).active, ['Brother home']);
  state = 'not_home'; a.facts.at = 0;
  await a.tick();
  assert.deepEqual(limits.at(-1), { dl: -1, up: -1 });
  srv.close();
});
