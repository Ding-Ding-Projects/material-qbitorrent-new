import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CombinedEngine } from '../src/main/engines/combined.mjs';
import { MachinesEngine } from '../src/main/engines/machines.mjs';

// A pretend engine on this computer, and a pretend qBittorrent inside a machine.
function fake(torrents = []) {
  const calls = [];
  const e = {
    kind: 'builtin', label: 'Built-in engine', torrents, calls,
    async start() { return { name: this.label, version: '1' }; }, async stop() {},
    list() { return this.torrents.map((t) => ({ tags: [], progress: 0.2, ...t })); },
    async pause(ids) { calls.push(['pause', ids]); for (const t of this.torrents) if (ids.includes(t.id)) t.state = 'paused'; },
    async resume(ids) { calls.push(['resume', ids]); for (const t of this.torrents) if (ids.includes(t.id)) t.state = 'downloading'; },
    async remove(ids, files) { calls.push(['remove', ids, files]); this.torrents = this.torrents.filter((t) => !ids.includes(t.id)); },
    async exportTorrent() { return Buffer.from('torrent file'); },
    async setLimits() {}, stats() { return { dl: 1, up: 2, dhtNodes: 3, limits: {} }; },
    async recheck(ids) { calls.push(['recheck', ids]); },
  };
  return e;
}

function setup(t, { ready = true, accept = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mqb-move-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const manager = { machines: [], created: 0, get(id) { return this.machines.find((m) => m.id === id) || null; },
    async create() { const m = { id: `m${++this.created}`, name: `Machine ${this.created}`, state: ready ? 'ready' : 'working', purpose: 'per-download', message: 'broken' }; this.machines.push(m); return { ok: true, id: m.id }; },
    async copyOut() {} };
  const inside = fake([]);
  const added = [];
  inside.addTorrentFile = async (buf) => { added.push(String(buf)); if (accept) inside.torrents.push({ id: 'a'.repeat(40), name: 'film', state: 'downloading' }); };
  const events = [];
  const machines = new MachinesEngine({ manager, getOptions: () => ({ mode: 'per-download', provider: 'virtualbox' }), onEvent: (e) => events.push(e) });
  // Stand in for connecting to the machine's own qBittorrent.
  const tick = async () => { for (const m of manager.machines) if (m.state === 'ready' && !machines.engines.has(m.id)) machines.engines.set(m.id, inside); await machines.cancelMove('none'); };
  const primary = fake([{ id: 'a'.repeat(40), name: 'film', state: 'downloading', magnet: 'magnet:?xt=urn:btih:a' }]);
  const make = () => new CombinedEngine({ primary, machines, manager, storeFile: path.join(dir, 'moves.json'), onEvent: (e) => events.push(e) });
  return { engine: make(), make, primary, inside, machines, manager, events, added, dir, tick };
}
const ID = 'a'.repeat(40);
const settle = async (s) => { await s.tick(); await s.engine.start(); await new Promise((r) => setTimeout(r, 50)); await s.engine.machines.stop(); };

test('a moved download leaves this computer only once the machine lists it', async (t) => {
  const s = setup(t);
  s.machines.engines.clear();
  const r = await s.engine.move([ID], { deleteFiles: false });
  assert.deepEqual([r.ok, r.moved, r.machine], [true, 1, 'm1']);
  const waiting = s.engine.list();
  assert.equal(waiting.length, 1, 'one row while it waits');
  assert.equal(waiting[0].state, 'queued');
  assert.match(waiting[0].tags[0], /moving: waiting/);
  assert.equal(s.primary.torrents[0].state, 'paused');
  assert.ok(!s.primary.calls.some((c) => c[0] === 'remove'));
  await settle(s);
  assert.deepEqual(s.added, ['torrent file']);
  assert.deepEqual(s.primary.calls.find((c) => c[0] === 'remove'), ['remove', [ID], false]);
  assert.equal(s.engine.moves.size, 0);
  assert.equal(s.engine.list().length, 1);
  assert.equal(s.engine.list()[0].machine, 'm1');
  assert.ok(s.events.some((e) => e.type === 'moved' && e.machine === 'Machine 1'));
});

test('if the machine fails, the download stays here and runs again', async (t) => {
  const s = setup(t, { ready: false });
  await s.engine.move([ID]);
  s.manager.machines[0].state = 'failed';
  await settle(s);
  assert.ok(!s.primary.calls.some((c) => c[0] === 'remove'));
  assert.equal(s.primary.torrents[0].state, 'downloading');
  assert.ok(s.events.some((e) => e.type === 'move-failed' && /broken/.test(e.error)));
});

test('a machine that cannot be made leaves the download as it was', async (t) => {
  const s = setup(t);
  s.manager.create = async () => ({ ok: false, error: 'Add your OpenVPN file first.' });
  s.primary.torrents[0].state = 'paused';
  const r = await s.engine.move([ID]);
  assert.deepEqual([r.ok, r.error], [false, 'Add your OpenVPN file first.']);
  assert.equal(s.primary.torrents[0].state, 'paused', 'a paused download stays paused');
  assert.equal(s.engine.moves.size, 0);
});

test('resume or remove cancels a waiting move', async (t) => {
  const s = setup(t, { ready: false });
  await s.engine.move([ID]);
  await s.engine.resume([ID]);
  assert.equal(s.engine.moves.size, 0);
  assert.equal(s.machines.pending.length, 0);
  await s.engine.move([ID]);
  await s.engine.remove([ID], true);
  assert.equal(s.machines.pending.length, 0);
  assert.equal(s.primary.torrents.length, 0);
});

test('a waiting move carries on after the app restarts', async (t) => {
  const s = setup(t, { ready: false });
  await s.engine.move([ID]);
  await s.engine.machines.stop();
  s.machines.pending.length = 0;
  const again = s.make();
  await again.start();
  await again.machines.stop();
  assert.equal(again.moves.size, 1);
  assert.equal(s.machines.pending.length, 1);
  assert.equal(s.manager.created, 1, 'no second machine');
});

test('actions go to where each download is', async (t) => {
  const s = setup(t);
  await s.engine.recheck([ID]);
  assert.equal(s.primary.calls.filter((c) => c[0] === 'recheck').length, 1);
  assert.equal(s.engine.stats().dl, 1);
  assert.equal(s.engine.kind, 'builtin');
});
