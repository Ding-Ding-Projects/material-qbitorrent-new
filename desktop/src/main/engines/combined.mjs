// Downloads on this computer and in download machines in one list, and the way from one to
// the other. "Primary" is the built-in engine or a connected qBittorrent; "machines" is the
// download machines engine (./machines.mjs).
//
// A download being moved is paused here, handed to the machine, and removed from this
// computer only after the machine lists it. If that fails, it stays here as it was.
import fs from 'node:fs/promises';

// Things only some engines can do; they always act on this computer's engine.
const PRIMARY_ONLY = ['createTorrent', 'searchPlugins', 'searchStart', 'searchResults', 'searchStop', 'searchInstallPlugin'];

export class CombinedEngine {
  constructor({ primary, machines, manager, storeFile, onEvent }) {
    this.primary = primary;
    this.machines = machines;
    this.manager = manager;
    this.storeFile = storeFile;
    this.onEvent = onEvent ?? (() => {});
    this.moves = new Map(); // torrent id -> { hash, name, magnet, file, wasPaused, deleteFiles, machineId }
    for (const name of PRIMARY_ONLY) if (primary[name]) this[name] = (...a) => primary[name](...a);
  }

  get kind() { return this.primary.kind; }
  get label() { return this.primary.label; }
  get client() { return this.primary.client; }

  async start() {
    const info = await this.primary.start();
    await this.machines.start();
    await this.#restore();
    return info;
  }

  async stop() {
    await this.machines.stop();
    await this.primary.stop();
  }

  // ---------- moving a download into a machine ----------
  /** machine: the id of a download machine, or "new". All the chosen downloads go to the same one. */
  async move(ids, { machine = 'new', deleteFiles = false } = {}) {
    const here = this.primary.list().filter((t) => ids.includes(t.id) && !this.moves.has(t.id));
    if (!here.length) return { ok: false, error: 'Pick a download that is on this computer and is not already moving.' };
    let target = machine;
    let moved = 0;
    for (const t of here) {
      const file = await Promise.resolve(this.primary.exportTorrent(t.id)).catch(() => null);
      const entry = { hash: t.id, name: t.name, magnet: t.magnet, file: file ? Buffer.from(file).toString('base64') : null, wasPaused: t.state === 'paused', deleteFiles: !!deleteFiles, machineId: null };
      if (!entry.file && !entry.magnet) return { ok: false, moved, error: `${t.name} has no magnet link or .torrent file to send.` };
      await this.primary.pause([t.id]);
      this.moves.set(t.id, entry);
      try {
        target = await this.#send(entry, target);
      } catch (e) {
        await this.#giveBack(entry);
        return { ok: false, moved, error: e.message };
      }
      moved++;
      await this.#save();
    }
    return { ok: true, moved, machine: target };
  }

  async #send(entry, machine) {
    entry.machineId = await this.machines.moveIn({
      hash: entry.hash, name: entry.name, machine,
      magnet: entry.magnet, file: entry.file ? Buffer.from(entry.file, 'base64') : null,
      onDelivered: () => this.#delivered(entry),
      onFailed: async (error) => {
        if (this.moves.get(entry.hash) !== entry) return;
        await this.#giveBack(entry);
        this.onEvent({ type: 'move-failed', id: entry.hash, name: entry.name, error });
      },
    });
    return entry.machineId;
  }

  async #delivered(entry) {
    if (this.moves.get(entry.hash) !== entry) return; // cancelled meanwhile
    await this.primary.remove([entry.hash], entry.deleteFiles);
    this.moves.delete(entry.hash);
    await this.#save();
    this.onEvent({ type: 'moved', id: entry.hash, name: entry.name, machine: this.manager.get(entry.machineId)?.name || entry.machineId });
  }

  async #giveBack(entry) {
    this.moves.delete(entry.hash);
    if (!entry.wasPaused) await this.primary.resume([entry.hash]);
    await this.#save();
  }

  #cancel(ids) {
    let any = false;
    for (const id of ids) if (this.moves.delete(id)) { this.machines.cancelMove(id); any = true; }
    return any ? this.#save() : Promise.resolve();
  }

  async #save() {
    const list = [...this.moves.values()].filter((m) => m.machineId);
    await fs.writeFile(this.storeFile, JSON.stringify(list));
  }

  // Moves that were still waiting when the app closed carry on.
  async #restore() {
    let saved = [];
    try { saved = JSON.parse(await fs.readFile(this.storeFile, 'utf8')); } catch { return; }
    const here = new Set(this.primary.list().map((t) => t.id));
    for (const entry of saved) {
      if (!here.has(entry.hash) || !this.manager.get(entry.machineId)) continue;
      this.moves.set(entry.hash, entry);
      await this.#send(entry, entry.machineId).catch(() => this.moves.delete(entry.hash));
    }
    await this.#save();
  }

  // ---------- one list, and every action goes to where the download is ----------
  list() {
    const here = this.primary.list().map((t) => {
      const move = this.moves.get(t.id);
      if (!move) return t;
      const m = this.manager.get(move.machineId);
      const why = m?.nordvpn && m.state === 'ready' && m.vpnState !== 'connected' ? 'waiting for NordVPN' : 'waiting for the download machine';
      return { ...t, state: 'queued', moving: true, tags: [...t.tags, `moving: ${why}`] };
    });
    const mine = new Set(here.map((t) => t.id));
    return [...here, ...this.machines.list().filter((t) => !mine.has(t.id))];
  }

  #split(ids) {
    const mine = new Set(this.primary.list().map((t) => t.id));
    return [ids.filter((id) => mine.has(id)), ids.filter((id) => !mine.has(id))];
  }
  async #both(ids, method, ...rest) {
    const [here, there] = this.#split(ids);
    if (here.length) await this.primary[method](here, ...rest);
    if (there.length) await this.machines[method](there, ...rest);
    return { ok: true };
  }
  #owner(id) { return this.#split([id])[0].length ? this.primary : this.machines; }

  addMagnet(...a) { return this.primary.addMagnet(...a); }
  addTorrentFile(...a) { return this.primary.addTorrentFile(...a); }
  pause(ids) { return this.#both(ids, 'pause'); }
  // Resuming a download that is waiting to move keeps it on this computer.
  async resume(ids) { await this.#cancel(ids); return this.#both(ids, 'resume'); }
  async remove(ids, deleteFiles) { await this.#cancel(ids); return this.#both(ids, 'remove', deleteFiles); }
  setCategory(ids, c) { return this.#both(ids, 'setCategory', c); }
  setTags(ids, t) { return this.#both(ids, 'setTags', t); }
  setTorrentLimits(ids, l) { return this.#both(ids, 'setTorrentLimits', l); }
  setSequential(ids, on) { return this.#both(ids, 'setSequential', on); }
  recheck(ids) { return this.#both(ids, 'recheck'); }
  reannounce(ids) { return this.#both(ids, 'reannounce'); }
  setFilePriority(id, ...a) { return this.#owner(id).setFilePriority(id, ...a); }
  addTrackers(id, urls) { return this.#owner(id).addTrackers(id, urls); }
  exportTorrent(id) { return this.#owner(id).exportTorrent(id); }
  details(id) { return this.#owner(id).details(id); }
  async setLimits(l) { await this.primary.setLimits(l); await this.machines.setLimits(l); }
  stats() {
    const a = this.primary.stats();
    const b = this.machines.stats();
    return { ...a, dl: a.dl + b.dl, up: a.up + b.up };
  }
}
