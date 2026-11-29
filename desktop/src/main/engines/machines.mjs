// Download machines engine: torrents run inside one or more machines
// (see ../vm.mjs). Each download machine is driven through its qBittorrent Web API;
// this engine merges them into one list and routes every action to the
// download machine that holds the torrent.
import { QbittorrentEngine } from './qbittorrent.mjs';
import { parseMagnet } from '../../shared/magnet.js';

export class MachinesEngine {
  constructor({ manager, getOptions, onEvent }) {
    this.kind = 'machines';
    this.label = 'Download machines';
    this.manager = manager;
    this.getOptions = getOptions; // () => ({ mode: 'shared' | 'per-download', os, provider, disposable, nordvpn })
    this.onEvent = onEvent ?? (() => {});
    this.engines = new Map();
    this.pending = []; // { machineId, kind: 'magnet'|'file', payload, opts }
    this.owner = new Map(); // torrent id -> download machine id
    this.timer = null;
    this.limits = { dl: -1, up: -1 };
  }

  async start() {
    this.timer = setInterval(() => this.#tick().catch((e) => this.onEvent({ type: 'error', message: e.message })), 3000);
    await this.#tick();
    return { name: this.label, version: `${this.manager.machines.length} machine(s)` };
  }
  async stop() { clearInterval(this.timer); for (const e of this.engines.values()) await e.stop().catch(() => {}); }

  async #connect(m) {
    if (this.engines.has(m.id) || m.state !== 'ready' || !m.url) return;
    const e = new QbittorrentEngine({ url: m.url, username: m.username, password: m.password, onEvent: (ev) => this.onEvent({ ...ev, machine: m.id }) });
    try { await e.start(); this.engines.set(m.id, e); await e.setLimits(this.limits).catch(() => {}); } catch { /* retried next tick */ }
  }

  async #tick() {
    for (const m of this.manager.machines) await this.#connect(m);
    for (const [id, e] of this.engines) if (!this.manager.get(id)) { await e.stop(); this.engines.delete(id); }
    // Deliver torrents that were waiting for their download machine.
    for (const p of [...this.pending]) {
      const e = this.engines.get(p.machineId);
      const pm = this.manager.get(p.machineId);
      if (!e) {
        if (!pm || pm.state === 'failed') { this.#drop(p); await p.onFailed?.(pm ? `The download machine failed: ${pm.message}` : 'The download machine was deleted.'); }
        continue;
      }
      // With NordVPN on, nothing starts until the VPN inside the download machine is connected.
      if (pm?.nordvpn && pm.vpnState !== 'connected') {
        if (!this.lastVpnCheck?.[pm.id] || Date.now() - this.lastVpnCheck[pm.id] > 15_000) { (this.lastVpnCheck ||= {})[pm.id] = Date.now(); this.manager.vpnCheck(pm).catch(() => {}); }
        continue;
      }
      if (p.track) { await this.#deliverMove(e, p); continue; }
      this.#drop(p);
      await this.#hand(e, p);
      this.onEvent({ type: 'machine-added', id: p.machineId, name: p.name });
    }
    // Disposable per-download machines delete themselves once their torrent is done and copied out.
    for (const m of this.manager.machines) {
      if (m.purpose !== 'per-download' || !m.disposable || m.state !== 'ready') continue;
      const e = this.engines.get(m.id);
      if (!e) continue;
      const list = e.list();
      if (list.length && list.every((t) => t.progress >= 1) && this.pending.every((p) => p.machineId !== m.id)) {
        await this.manager.copyOut();
        const fs = await import('node:fs/promises');
        const left = (await fs.readdir(m.outbox).catch(() => [])).filter((n) => !['machine-ip.txt', 'setup.log'].includes(n));
        if (!left.length && (m.copied || 0) > 0) {
          this.onEvent({ type: 'machine-finished', id: m.id, name: list[0].name });
          await e.stop(); this.engines.delete(m.id);
          await this.manager.destroy(m.id);
        }
      }
    }
  }

  #drop(p) { const i = this.pending.indexOf(p); if (i >= 0) this.pending.splice(i, 1); }
  #hand(e, p) { return p.kind === 'magnet' ? e.addMagnet(p.payload, { ...p.opts, savePath: undefined }) : e.addTorrentFile(p.payload, { ...p.opts, savePath: undefined }); }

  // A download being moved stays waiting until the machine lists it, so it is never lost.
  async #deliverMove(e, p) {
    if (p.busy) return;
    p.busy = true;
    try {
      const there = () => e.list().some((t) => t.id === p.track);
      if (!there() && !p.sent) { await this.#hand(e, p); p.sent = Date.now(); }
      if (there()) {
        this.#drop(p);
        this.owner.set(p.track, p.machineId);
        await p.onDelivered();
      } else if (Date.now() - p.sent > 60_000) throw new Error('The download machine did not take the download.');
    } catch (err) {
      this.#drop(p);
      await p.onFailed(err.message);
    } finally { p.busy = false; }
  }

  /** Queues a download that is moving from this computer. Returns the id of the machine it goes to. */
  async moveIn({ hash, name, machine = 'new', magnet, file, onDelivered, onFailed }) {
    let id = machine;
    if (machine === 'new') id = await this.#create(name);
    else if (!this.manager.get(machine) || this.manager.get(machine).state === 'failed') throw new Error('That download machine is not available. Choose another one.');
    this.pending.push({ machineId: id, kind: file ? 'file' : 'magnet', payload: file || magnet, opts: {}, name, track: hash, onDelivered, onFailed });
    this.#tick().catch((e) => this.onEvent({ type: 'error', message: e.message }));
    return id;
  }

  cancelMove(hash) { for (const p of this.pending.filter((x) => x.track === hash)) this.#drop(p); }

  async #target(name) {
    if (this.getOptions().mode !== 'per-download') {
      const shared = this.manager.machines.find((m) => m.purpose === 'shared' && m.state !== 'failed');
      if (shared) return shared.id;
    }
    return this.#create(name);
  }

  async #create(name) {
    const o = this.getOptions();
    const r = await this.manager.create({ os: o.os, provider: o.provider, disposable: o.disposable, nordvpn: o.nordvpn, iso: o.provider === 'virtualbox' ? o.iso : '', purpose: o.mode === 'per-download' ? 'per-download' : 'shared', name: o.mode === 'per-download' ? `For ${name}` : '' });
    if (!r.ok) throw new Error(r.error);
    return r.id;
  }

  async addMagnet(uri, opts = {}) {
    const m = parseMagnet(uri);
    const name = m.name || m.infoHash || 'torrent';
    const id = await this.#target(name);
    this.pending.push({ machineId: id, kind: 'magnet', payload: uri, opts, name });
    if (m.infoHash) this.owner.set(m.infoHash, id);
    this.onEvent({ type: 'machine-queued', id, name });
    await this.#tick();
    return { id: m.infoHash || null, machine: id };
  }

  async addTorrentFile(buffer, opts = {}) {
    const id = await this.#target('torrent file');
    this.pending.push({ machineId: id, kind: 'file', payload: buffer, opts, name: 'torrent file' });
    await this.#tick();
    return { id: null, machine: id };
  }

  list() {
    const out = [];
    for (const [mid, e] of this.engines) for (const t of e.list()) { this.owner.set(t.id, mid); out.push({ ...t, machine: mid, tags: [...t.tags, this.manager.get(mid)?.name || mid] }); }
    for (const p of this.pending) {
      const h = p.kind === 'magnet' ? parseMagnet(p.payload).infoHash : null;
      const pm = this.manager.get(p.machineId);
      const why = pm?.nordvpn && pm.state === 'ready' && pm.vpnState !== 'connected' ? (pm.vpnState === 'needs-sign-in' || pm.vpnState === 'waiting-for-browser' ? 'waiting for NordVPN sign-in' : 'waiting for NordVPN') : 'waiting for download machine';
      if (h && !out.some((t) => t.id === h)) out.push({ id: h, name: p.name, size: 0, progress: 0, state: 'queued', dlspeed: 0, upspeed: 0, eta: null, ratio: 0, peers: 0, downloaded: 0, uploaded: 0, savePath: 'machine', addedOn: Date.now(), category: '', tags: [why], magnet: p.payload, error: null, machine: p.machineId });
    }
    return out;
  }

  #by(ids) {
    const groups = new Map();
    for (const id of ids) { const mid = this.owner.get(id); const e = this.engines.get(mid); if (e) { if (!groups.has(e)) groups.set(e, []); groups.get(e).push(id); } }
    return groups;
  }
  async #each(ids, fn) { for (const [e, list] of this.#by(ids)) await fn(e, list); return { ok: true }; }
  pause(ids) { return this.#each(ids, (e, l) => e.pause(l)); }
  resume(ids) { return this.#each(ids, (e, l) => e.resume(l)); }
  remove(ids, del) { return this.#each(ids, (e, l) => e.remove(l, del)); }
  setCategory(ids, c) { return this.#each(ids, (e, l) => e.setCategory(l, c)); }
  setTags(ids, t) { return this.#each(ids, (e, l) => e.setTags(l, t)); }
  setTorrentLimits(ids, l) { return this.#each(ids, (e, x) => e.setTorrentLimits(x, l)); }
  setSequential(ids, on) { return this.#each(ids, (e, l) => e.setSequential(l, on)); }
  recheck(ids) { return this.#each(ids, (e, l) => e.recheck(l)); }
  reannounce(ids) { return this.#each(ids, (e, l) => e.reannounce(l)); }
  async setFilePriority(id, i, p) { const e = this.engines.get(this.owner.get(id)); return e ? e.setFilePriority(id, i, p) : { ok: false }; }
  async addTrackers(id, urls) { const e = this.engines.get(this.owner.get(id)); return e ? e.addTrackers(id, urls) : { ok: false }; }
  async exportTorrent(id) { const e = this.engines.get(this.owner.get(id)); return e ? e.exportTorrent(id) : null; }
  async details(id) { const e = this.engines.get(this.owner.get(id)); const d = e ? await e.details(id) : null; return d ? { ...d, machine: this.owner.get(id) } : null; }
  async setLimits(l) { this.limits = l; for (const e of this.engines.values()) await e.setLimits(l).catch(() => {}); }
  stats() {
    let dl = 0; let up = 0;
    for (const e of this.engines.values()) { const s = e.stats(); dl += s.dl; up += s.up; }
    return { dl, up, dhtNodes: 0, limits: this.limits, machines: this.manager.machines.length };
  }
}
