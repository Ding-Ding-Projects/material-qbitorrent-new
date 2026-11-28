// Built-in engine: WebTorrent running in the main process.
// Works out of the box, speaks TCP/uTP/WebRTC, DHT and trackers, so magnet
// links resolve without any external service.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
const { ThrottleGroup } = createRequire(import.meta.url)('speed-limiter');

const STATE_FILE = 'builtin-session.json';

function stateOf(t, paused) {
  if (t.__error) return 'error';
  if (paused) return t.progress >= 1 ? 'completed' : 'paused';
  if (!t.ready) return 'metadata';
  if (t.done) return 'seeding';
  if (t.numPeers === 0) return 'stalled';
  return 'downloading';
}

export class BuiltinEngine {
  constructor({ dataDir, defaultSavePath, onEvent }) {
    this.kind = 'builtin';
    this.label = 'Built-in engine';
    this.dataDir = dataDir;
    this.defaultSavePath = defaultSavePath;
    this.onEvent = onEvent ?? (() => {});
    this.client = null;
    this.meta = new Map(); // infoHash -> { savePath, paused, addedOn, category, tags, magnet }
    this.limits = { dl: -1, up: -1 };
  }

  async start() {
    const { default: WebTorrent } = await import('webtorrent');
    const port = +(process.env.MQB_TORRENT_PORT || 0) || undefined;
    this.client = new WebTorrent({ dht: true, lsd: true, utp: true, torrentPort: port, dhtPort: port });
    this.client.on('error', (err) => this.onEvent({ type: 'error', message: String(err?.message ?? err) }));
    await this.#restore();
    return { name: this.label, version: WebTorrent.VERSION ?? 'webtorrent' };
  }

  async stop() {
    await this.#save();
    await new Promise((resolve) => (this.client ? this.client.destroy(() => resolve()) : resolve()));
    this.client = null;
  }

  async #restore() {
    try {
      const raw = await fs.readFile(path.join(this.dataDir, STATE_FILE), 'utf8');
      const saved = JSON.parse(raw);
      for (const item of saved.torrents ?? []) {
        await this.addMagnet(item.magnet, { savePath: item.savePath, paused: item.paused, addedOn: item.addedOn, category: item.category, tags: item.tags, limits: item.limits, restoring: true });
      }
      if (saved.limits) this.setLimits(saved.limits);
    } catch {
      /* first run */
    }
  }

  async #save() {
    const torrents = [...this.meta.entries()].map(([hash, m]) => ({ hash, ...m }));
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.writeFile(path.join(this.dataDir, STATE_FILE), JSON.stringify({ torrents, limits: this.limits }, null, 2));
  }

  #find(id) {
    return this.client?.torrents.find((t) => t.infoHash === id) ?? null;
  }

  #wire(torrent, meta) {
    torrent.on('error', (err) => {
      torrent.__error = String(err?.message ?? err);
      this.onEvent({ type: 'torrent-error', id: torrent.infoHash, name: torrent.name, message: torrent.__error });
    });
    torrent.on('metadata', () => {
      meta.magnet = torrent.magnetURI;
      this.#save().catch(() => {});
      this.onEvent({ type: 'metadata', id: torrent.infoHash, name: torrent.name });
    });
    torrent.on('done', () => this.onEvent({ type: 'finished', id: torrent.infoHash, name: torrent.name }));
  }

  async addMagnet(uri, opts = {}) {
    if (!this.client) throw new Error('Engine is not running.');
    const savePath = opts.savePath || this.defaultSavePath;
    await fs.mkdir(savePath, { recursive: true });
    return new Promise((resolve, reject) => {
      let torrent;
      try {
        torrent = this.client.add(uri, { path: savePath, paused: !!opts.paused, deselect: false });
      } catch (err) {
        return reject(err);
      }
      const meta = {
        magnet: uri,
        savePath,
        paused: !!opts.paused,
        addedOn: opts.addedOn ?? Date.now(),
        category: opts.category ?? '',
        tags: opts.tags ?? [],
        limits: opts.limits ?? null,
      };
      const finish = () => {
        this.meta.set(torrent.infoHash, meta);
        this.#wire(torrent, meta);
        if (opts.paused) torrent.pause();
        if (opts.limits && (opts.limits.dl > 0 || opts.limits.up > 0)) { meta.limits = opts.limits; this.#applyTorrentLimits(torrent, opts.limits); }
        if (!opts.restoring) this.#save().catch(() => {});
        resolve({ id: torrent.infoHash });
      };
      if (torrent.infoHash) finish();
      else torrent.once('infoHash', finish);
      torrent.once('error', (e) => reject(e));
    });
  }

  async addTorrentFile(buffer, opts = {}) {
    if (!this.client) throw new Error('Engine is not running.');
    const parsed = await import('parse-torrent').then((m) => m.default(Buffer.from(buffer)));
    const { default: toMagnetURI } = await import('parse-torrent').then((m) => ({ default: m.toMagnetURI }));
    return this.addMagnet(toMagnetURI(parsed), opts);
  }

  pause(ids) {
    for (const id of ids) {
      const t = this.#find(id);
      const m = this.meta.get(id);
      if (t) {
        t.pause();
        for (const w of t.wires ?? []) w.destroy?.();
      }
      if (m) m.paused = true;
    }
    return this.#save();
  }

  resume(ids) {
    for (const id of ids) {
      this.#find(id)?.resume();
      const m = this.meta.get(id);
      if (m) m.paused = false;
    }
    return this.#save();
  }

  async remove(ids, deleteFiles = false) {
    for (const id of ids) {
      const t = this.#find(id);
      if (t) await new Promise((r) => t.destroy({ destroyStore: deleteFiles }, () => r()));
      this.meta.delete(id);
    }
    return this.#save();
  }

  setLimits({ dl = -1, up = -1 }) {
    this.limits = { dl, up };
    this.client?.throttleDownload?.(dl > 0 ? dl : -1);
    this.client?.throttleUpload?.(up > 0 ? up : -1);
    for (const t of this.client?.torrents || []) { const m = this.meta.get(t.infoHash); if (m?.limits) this.#applyTorrentLimits(t, m.limits); }
    this.#save().catch(() => {});
  }

  list() {
    if (!this.client) return [];
    return this.client.torrents
      .filter((t) => t.infoHash)
      .map((t) => {
        const m = this.meta.get(t.infoHash) ?? {};
        const paused = !!m.paused;
        const size = t.length || 0;
        return {
          id: t.infoHash,
          name: t.name || t.infoHash,
          size,
          progress: t.progress || 0,
          state: stateOf(t, paused),
          dlspeed: paused ? 0 : t.downloadSpeed || 0,
          upspeed: paused ? 0 : t.uploadSpeed || 0,
          eta: !paused && t.timeRemaining && Number.isFinite(t.timeRemaining) ? Math.round(t.timeRemaining / 1000) : null,
          ratio: t.downloaded ? t.uploaded / t.downloaded : 0,
          peers: t.numPeers || 0,
          downloaded: t.downloaded || 0,
          uploaded: t.uploaded || 0,
          savePath: m.savePath ?? t.path,
          addedOn: m.addedOn ?? Date.now(),
          category: m.category ?? '',
          tags: m.tags ?? [],
          magnet: t.magnetURI || m.magnet,
          error: t.__error ?? null,
          sequential: !!m.sequential,
          dlLimit: m.limits?.dl > 0 ? m.limits.dl : -1,
          upLimit: m.limits?.up > 0 ? m.limits.up : -1,
        };
      });
  }

  details(id) {
    const t = this.#find(id);
    if (!t) return null;
    return {
      files: (t.files ?? []).map((f, i) => ({ index: i, name: f.path, size: f.length, progress: f.progress ?? 0, priority: this.meta.get(id)?.filePriority?.[i] ?? 1 })),
      peers: (t.wires ?? []).map((w) => ({
        address: `${w.remoteAddress ?? '?'}:${w.remotePort ?? ''}`,
        client: w.peerExtendedHandshake?.v?.toString?.() ?? w.type ?? 'peer',
        dl: w.downloadSpeed?.() ?? 0,
        up: w.uploadSpeed?.() ?? 0,
      })),
      trackers: (t.announce ?? []).map((url) => ({ url, status: 'announced' })),
      pieces: t.pieces?.length ?? 0,
      pieceLength: t.pieceLength ?? 0,
      infoHash: t.infoHash,
      comment: t.comment ?? '',
      created: t.created ? new Date(t.created).toISOString() : null,
    };
  }

  async setFilePriority(id, index, priority) {
    const t = this.#find(id);
    const f = t?.files?.[index];
    if (!f) throw new Error('That file is not available yet.');
    if (priority > 0) f.select(); else f.deselect();
    const m = this.meta.get(id);
    if (m) { m.filePriority = { ...(m.filePriority || {}), [index]: priority }; await this.#save(); }
    return { ok: true };
  }

  async setCategory(ids, category) {
    for (const id of ids) { const m = this.meta.get(id); if (m) m.category = category; }
    await this.#save();
    return { ok: true };
  }

  async setTags(ids, tags) {
    for (const id of ids) { const m = this.meta.get(id); if (m) m.tags = [...new Set(tags)]; }
    await this.#save();
    return { ok: true };
  }

  async setSequential(ids, on) {
    for (const id of ids) {
      const t = this.#find(id);
      if (t) { t.strategy = on ? 'sequential' : 'rarest'; t._strategy = t.strategy; }
      const m = this.meta.get(id);
      if (m) m.sequential = on;
    }
    await this.#save();
    return { ok: true };
  }

  /**
   * Per-torrent speed caps. Connections the torrent opens itself go through
   * the torrent's own throttle; the global limit still caps the total.
   */
  async setTorrentLimits(ids, { dl = -1, up = -1 } = {}) {
    for (const id of ids) {
      const t = this.#find(id);
      const m = this.meta.get(id);
      if (m) m.limits = { dl, up };
      if (t) this.#applyTorrentLimits(t, { dl, up });
    }
    await this.#save();
    return { ok: true };
  }

  #applyTorrentLimits(t, { dl = -1, up = -1 }) {
    const g = (t.__mqbGroups ||= { down: new ThrottleGroup({ rate: 0, enabled: false }), up: new ThrottleGroup({ rate: 0, enabled: false }) });
    const glob = this.limits;
    const eff = (own, all) => { const v = [own, all].map(Number).filter((x) => x > 0); return v.length ? Math.min(...v) : -1; };
    const d = eff(dl, glob.dl); const u = eff(up, glob.up);
    g.down.setEnabled(d > 0); if (d > 0) g.down.setRate(d);
    g.up.setEnabled(u > 0); if (u > 0) g.up.setRate(u);
    if (!t.__mqbClientProxy && (dl > 0 || up > 0)) {
      // The torrent reads client.throttleGroups when it opens connections.
      const real = t.client;
      t.__mqbClientProxy = Object.create(real, { throttleGroups: { get: () => g } });
      t.client = t.__mqbClientProxy;
    }
  }

  async recheck() {
    throw new Error('Force recheck needs the qBittorrent engine. The built-in engine verifies pieces as they arrive.');
  }

  async reannounce(ids) {
    for (const id of ids) this.#find(id)?.discovery?.tracker?.update?.();
    return { ok: true };
  }

  async addTrackers() {
    throw new Error('Adding trackers to a running torrent needs the qBittorrent engine. Add them to the magnet link (tr=) instead.');
  }

  async exportTorrent(id) {
    const t = this.#find(id);
    return t?.torrentFile ? Buffer.from(t.torrentFile) : null;
  }

  /** Create a torrent from local files or a folder and start seeding it. */
  async createTorrent(paths, { name, comment, trackers = [], isPrivate = false, pieceLength } = {}) {
    if (!this.client) throw new Error('Engine is not running.');
    return new Promise((resolve, reject) => {
      const opts = { name: name || undefined, comment: comment || undefined, announceList: trackers.length ? trackers.map((t) => [t]) : undefined, private: !!isPrivate, pieceLength: pieceLength || undefined, createdBy: 'Material qBittorrent' };
      try {
        this.client.seed(paths.length === 1 ? paths[0] : paths, opts, (torrent) => {
          const meta = { magnet: torrent.magnetURI, savePath: path.dirname(paths[0]), paused: false, addedOn: Date.now(), category: '', tags: ['created'] };
          this.meta.set(torrent.infoHash, meta);
          this.#wire(torrent, meta);
          this.#save().catch(() => {});
          resolve({ id: torrent.infoHash, magnet: torrent.magnetURI, torrentFile: Buffer.from(torrent.torrentFile), name: torrent.name });
        });
      } catch (err) { reject(err); }
    });
  }

  stats() {
    const c = this.client;
    return {
      dl: c?.downloadSpeed ?? 0,
      up: c?.uploadSpeed ?? 0,
      dhtNodes: c?.dht?.nodes?.count?.() ?? c?.dht?.nodes?.toArray?.().length ?? 0,
      limits: this.limits,
    };
  }
}
