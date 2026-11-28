// qBittorrent Web API engine: drives a running qbittorrent-nox (built from
// this repository's C++ sources) or any qBittorrent with the Web UI enabled.
// Docs: WebAPI_Changelog.md and https://github.com/qbittorrent/qBittorrent/wiki

const STATE_MAP = {
  downloading: 'downloading', forcedDL: 'downloading', metaDL: 'metadata', forcedMetaDL: 'metadata',
  stalledDL: 'stalled', queuedDL: 'queued', checkingDL: 'checking', checkingUP: 'checking',
  checkingResumeData: 'checking', allocating: 'checking', moving: 'checking',
  uploading: 'seeding', forcedUP: 'seeding', stalledUP: 'seeding', queuedUP: 'queued',
  pausedDL: 'paused', stoppedDL: 'paused', pausedUP: 'completed', stoppedUP: 'completed',
  error: 'error', missingFiles: 'error', unknown: 'stalled',
};

export class QbittorrentEngine {
  constructor({ url, username, password, onEvent }) {
    this.kind = 'qbittorrent';
    this.label = 'qBittorrent Web API';
    this.base = String(url || 'http://127.0.0.1:8080').replace(/\/+$/, '');
    this.username = username ?? '';
    this.password = password ?? '';
    this.onEvent = onEvent ?? (() => {});
    this.cookie = '';
    this.cache = [];
    this.transfer = {};
    this.timer = null;
    this.apiVersion = '';
    this.known = new Map();
  }

  async #request(pathname, { method = 'GET', form, body, raw } = {}) {
    const headers = { Referer: this.base, Origin: this.base };
    if (this.cookie) headers.Cookie = this.cookie;
    let payload = body;
    if (form) {
      payload = new URLSearchParams(form).toString();
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    const res = await fetch(`${this.base}/api/v2/${pathname}`, { method, headers, body: payload });
    if (res.status === 403 && !pathname.startsWith('auth/')) {
      await this.login();
      return this.#request(pathname, { method, form, body, raw });
    }
    if (!res.ok) throw new Error(`qBittorrent answered ${res.status} for ${pathname}`);
    if (raw) return res;
    const text = await res.text();
    try { return JSON.parse(text); } catch { return text; }
  }

  async login() {
    const res = await fetch(`${this.base}/api/v2/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: this.base, Origin: this.base },
      body: new URLSearchParams({ username: this.username, password: this.password }).toString(),
    });
    const text = await res.text();
    if (!res.ok || text.trim() === 'Fails.') throw new Error('qBittorrent rejected the username or password.');
    const sid = res.headers.get('set-cookie')?.match(/(SID|QBT_SID_\d+)=[^;]+/)?.[0];
    if (sid) this.cookie = sid;
  }

  async start() {
    await this.login();
    this.apiVersion = String(await this.#request('app/webapiVersion'));
    const version = String(await this.#request('app/version'));
    await this.refresh();
    this.timer = setInterval(() => this.refresh().catch((e) => this.onEvent({ type: 'error', message: e.message })), 1000);
    return { name: this.label, version: `${version} (API ${this.apiVersion})` };
  }

  async stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  async refresh() {
    const [list, transfer] = await Promise.all([this.#request('torrents/info'), this.#request('transfer/info')]);
    this.transfer = transfer ?? {};
    this.cache = (Array.isArray(list) ? list : []).map((t) => ({
      id: t.hash,
      name: t.name,
      size: t.size,
      progress: t.progress,
      state: STATE_MAP[t.state] ?? 'stalled',
      dlspeed: t.dlspeed,
      upspeed: t.upspeed,
      eta: t.eta >= 8640000 ? null : t.eta,
      ratio: t.ratio,
      peers: (t.num_leechs ?? 0) + (t.num_seeds ?? 0),
      downloaded: t.downloaded,
      uploaded: t.uploaded,
      savePath: t.save_path,
      addedOn: (t.added_on ?? 0) * 1000,
      category: t.category ?? '',
      tags: t.tags ? t.tags.split(',').map((s) => s.trim()).filter(Boolean) : [],
      magnet: t.magnet_uri,
      error: t.state === 'error' || t.state === 'missingFiles' ? t.state : null,
    }));
    for (const t of this.cache) {
      const before = this.known.get(t.id);
      if (before !== undefined && before < 1 && t.progress >= 1) this.onEvent({ type: 'finished', id: t.id, name: t.name });
      this.known.set(t.id, t.progress);
    }
  }

  list() { return this.cache; }

  async addMagnet(uri, opts = {}) {
    const form = { urls: uri };
    if (opts.savePath) form.savepath = opts.savePath;
    if (opts.category) form.category = opts.category;
    if (opts.paused) { form.paused = 'true'; form.stopped = 'true'; }
    const fd = new FormData();
    for (const [k, v] of Object.entries(form)) fd.append(k, v);
    await this.#request('torrents/add', { method: 'POST', body: fd });
    await this.refresh();
    return { id: null };
  }

  async addTorrentFile(buffer, opts = {}) {
    const fd = new FormData();
    fd.append('torrents', new Blob([buffer], { type: 'application/x-bittorrent' }), 'upload.torrent');
    if (opts.savePath) fd.append('savepath', opts.savePath);
    if (opts.paused) { fd.append('paused', 'true'); fd.append('stopped', 'true'); }
    await this.#request('torrents/add', { method: 'POST', body: fd });
    await this.refresh();
    return { id: null };
  }

  async #both(newName, oldName, ids) {
    const form = { hashes: ids.join('|') };
    try { await this.#request(`torrents/${newName}`, { method: 'POST', form }); }
    catch { await this.#request(`torrents/${oldName}`, { method: 'POST', form }); }
    await this.refresh();
  }

  pause(ids) { return this.#both('stop', 'pause', ids); }
  resume(ids) { return this.#both('start', 'resume', ids); }

  async remove(ids, deleteFiles = false) {
    await this.#request('torrents/delete', { method: 'POST', form: { hashes: ids.join('|'), deleteFiles: String(deleteFiles) } });
    await this.refresh();
  }

  async setLimits({ dl = -1, up = -1 }) {
    await this.#request('transfer/setDownloadLimit', { method: 'POST', form: { limit: String(dl > 0 ? dl : 0) } });
    await this.#request('transfer/setUploadLimit', { method: 'POST', form: { limit: String(up > 0 ? up : 0) } });
  }

  async details(id) {
    const [files, trackers, peers, props] = await Promise.all([
      this.#request(`torrents/files?hash=${id}`),
      this.#request(`torrents/trackers?hash=${id}`),
      this.#request(`sync/torrentPeers?hash=${id}&rid=0`),
      this.#request(`torrents/properties?hash=${id}`),
    ]);
    return {
      files: (files ?? []).map((f) => ({ name: f.name, size: f.size, progress: f.progress })),
      trackers: (trackers ?? []).filter((t) => !t.url.startsWith('** [')).map((t) => ({ url: t.url, status: t.msg || ['disabled', 'not contacted', 'working', 'updating', 'not working'][t.status] || '' })),
      peers: Object.values(peers?.peers ?? {}).map((p) => ({ address: `${p.ip}:${p.port}`, client: p.client, dl: p.dl_speed, up: p.up_speed })),
      pieces: props?.pieces_num ?? 0,
      pieceLength: props?.piece_size ?? 0,
      infoHash: id,
      comment: props?.comment ?? '',
      created: props?.creation_date > 0 ? new Date(props.creation_date * 1000).toISOString() : null,
    };
  }

  stats() {
    return {
      dl: this.transfer.dl_info_speed ?? 0,
      up: this.transfer.up_info_speed ?? 0,
      dhtNodes: this.transfer.dht_nodes ?? 0,
      limits: { dl: this.transfer.dl_rate_limit || -1, up: this.transfer.up_rate_limit || -1 },
    };
  }
}

export async function testQbittorrent(opts) {
  const e = new QbittorrentEngine(opts);
  await e.login();
  const version = await fetch(`${e.base}/api/v2/app/version`, { headers: { Cookie: e.cookie, Referer: e.base } }).then((r) => r.text());
  return { ok: true, version };
}
