// IPC handlers for "Share link". Wire each key as an ipcMain.handle channel;
// every handler takes one plain-object argument and returns a plain object.
import fs from 'node:fs';
import path from 'node:path';
import { magnetWithWebSeed, webSeedUrl } from './torrent-webseed.mjs';
import { createShareServer } from './share-server.mjs';
import { findCloudflared, cloudflaredVersion, downloadCloudflared, runQuickTunnel, assetNameFor } from './cloudflared.mjs';
import { dockerStatus, DOCKER_URL, startDockerShare, stopDockerShare, listDockerShares, sweepDockerShares } from './docker-share.mjs';

const fail = (code, message) => ({ ok: false, code, message });

/**
 * Work out files, torrent bytes, name and magnet for a finished torrent.
 * Uses only the engine's public methods (list, details, exportTorrent), plus
 * `engine.client` (WebTorrent) for the authoritative on-disk location.
 */
export async function shareSource(engine, id) {
  if (!engine) throw new Error('The engine is not running.');
  const item = engine.list().find((t) => t.id === id);
  if (!item) throw new Error('That torrent is not in the list any more.');
  if ((item.progress ?? 0) < 1) throw new Error('Finish downloading this torrent before sharing it.');
  const live = engine.client?.torrents?.find((t) => t.infoHash === id);
  let files;
  if (live?.files?.length) {
    files = live.files.map((f) => ({ path: f.path.split(path.sep).join('/'), abs: path.join(live.path, f.path), size: f.length }));
  } else {
    const d = engine.details(id);
    files = (d?.files ?? []).map((f) => ({ path: String(f.name).replace(/\\/g, '/'), abs: path.join(item.savePath, ...String(f.name).split(/[\\/]/)), size: f.size }));
  }
  if (!files.length) throw new Error('This torrent has no files to share yet.');
  for (const f of files) {
    let st;
    try { st = fs.statSync(f.abs); } catch { throw new Error(`The file "${f.path}" is not on disk where the torrent expects it, so it cannot be shared.`); }
    if (!st.isFile()) throw new Error(`"${f.path}" is not a file.`);
    f.size = st.size;
  }
  const torrentBuf = await engine.exportTorrent(id);
  if (!torrentBuf) throw new Error('The .torrent file is not available for this torrent.');
  return { name: item.name, files, torrentBuf: Buffer.from(torrentBuf), magnet: item.magnet, live };
}

export function createShareHandlers({ dialog, shell, app, dataDir, send, getEngine }) { // eslint-disable-line no-unused-vars
  const emit = (payload) => { try { send('engine:event', { type: 'share', ...payload }); } catch { /* window closed */ } };
  const locals = new Map(); // shareId -> record
  let installing = false;

  const present = (r) => {
    const origin = r.url;
    const ws = origin ? webSeedUrl(origin, r.files) : '';
    return {
      shareId: r.shareId, mode: r.mode, name: r.name, torrentId: r.torrentId, state: r.state || 'ready',
      url: origin, pageUrl: origin ? `${origin}/` : '', torrentUrl: origin ? `${origin}/torrent` : '',
      webSeed: ws, magnet: origin && r.magnet ? magnetWithWebSeed(r.magnet, ws) : '',
      downloads: r.downloads || 0, maxDownloads: r.maxDownloads || 0, expiresAt: r.expiresAt || 0, startedAt: r.startedAt || 0,
    };
  };

  async function stopLocal(shareId, reason = 'stopped') {
    const r = locals.get(shareId);
    if (!r) return false;
    locals.delete(shareId);
    clearTimeout(r.timer);
    r.tunnel?.stop();
    await r.srv?.close().catch(() => {});
    emit({ kind: 'ended', shareId, reason });
    return true;
  }

  async function startLocal({ id, expiresHours, maxDownloads, requestId }) {
    const phase = (p, message) => emit({ kind: 'phase', requestId, phase: p, message });
    phase('preparing', 'Checking files');
    const src = await shareSource(getEngine(), id);
    const bin = findCloudflared(dataDir);
    if (!bin) return fail('CLOUDFLARED_MISSING', 'cloudflared is not installed yet. Download it once and sharing from this computer will work.');
    phase('server', 'Starting the local share server');
    const rec = { shareId: Math.random().toString(16).slice(2, 12), mode: 'local', name: src.name, torrentId: id, files: src.files, magnet: src.magnet, maxDownloads: maxDownloads || 0, startedAt: Date.now(), downloads: 0 };
    rec.expiresAt = expiresHours > 0 ? Date.now() + expiresHours * 3600 * 1000 : 0;
    const srv = createShareServer({
      files: src.files, name: src.name, torrentBuf: src.torrentBuf, magnet: src.magnet, port: 0, host: '127.0.0.1',
      maxDownloads: rec.maxDownloads, expiresAt: rec.expiresAt,
      onDownload: ({ downloads, ended }) => {
        rec.downloads = downloads;
        emit({ kind: 'download', shareId: rec.shareId, downloads });
        if (ended) setTimeout(() => stopLocal(rec.shareId, 'download-limit'), 1500);
      },
    });
    rec.srv = srv;
    const port = await srv.listen();
    phase('tunnel', 'Opening the public tunnel');
    try {
      rec.tunnel = await runQuickTunnel({ bin, port, onExit: () => { if (locals.has(rec.shareId)) stopLocal(rec.shareId, 'tunnel-closed'); } });
    } catch (e) {
      await srv.close();
      return fail('TUNNEL_FAILED', e.message);
    }
    rec.url = rec.tunnel.url;
    rec.state = 'ready';
    locals.set(rec.shareId, rec);
    if (rec.expiresAt) rec.timer = setTimeout(() => stopLocal(rec.shareId, 'expired'), Math.max(1000, rec.expiresAt - Date.now()));
    try { src.live?.addWebSeed?.(webSeedUrl(rec.url, rec.files)); } catch { /* the torrent may already have it */ }
    phase('ready', 'Ready');
    return { ok: true, share: present(rec) };
  }

  async function startRemote({ id, expiresHours, maxDownloads, requestId }) {
    const phase = (p, message) => emit({ kind: 'phase', requestId, phase: p, message });
    const st = await dockerStatus();
    if (!st.ok) return fail(st.code, st.message);
    phase('preparing', 'Copying files');
    const src = await shareSource(getEngine(), id);
    const rec = await startDockerShare({
      dataDir, torrentId: id, name: src.name, files: src.files, torrentBuf: src.torrentBuf, magnet: src.magnet, expiresHours, maxDownloads,
      onStep: phase, onProgress: (p) => emit({ kind: 'progress', requestId, ...p }),
    });
    try { src.live?.addWebSeed?.(webSeedUrl(rec.url, src.files)); } catch { /* ignore */ }
    phase('ready', 'Ready');
    return { ok: true, share: present({ ...rec, files: src.files, magnet: src.magnet, state: 'ready' }) };
  }

  const handlers = {
    async 'share:status'(args = {}) {
      if (args.openDocker) { await shell?.openExternal?.(DOCKER_URL); return { ok: true }; }
      const bin = findCloudflared(dataDir);
      const docker = await dockerStatus();
      return {
        ok: true, platform: process.platform, arch: process.arch,
        cloudflared: { found: !!bin, path: bin, version: bin ? await cloudflaredVersion(bin) : null, canDownload: !!assetNameFor() },
        docker: docker.ok ? { ok: true, version: docker.version } : { ok: false, code: docker.code, message: docker.message, url: DOCKER_URL },
        installing,
      };
    },

    async 'share:start'(args = {}) {
      const { id, mode = 'local' } = args;
      if (!id) return fail('BAD_REQUEST', 'No torrent was chosen.');
      const opts = { id, requestId: args.requestId, expiresHours: Math.max(0, Number(args.expiresHours) || 0), maxDownloads: Math.max(0, Math.floor(Number(args.maxDownloads) || 0)) };
      try {
        const res = mode === 'docker' ? await startRemote(opts) : await startLocal(opts);
        if (!res.ok) emit({ kind: 'phase', requestId: args.requestId, phase: 'error', message: res.message, code: res.code });
        return res;
      } catch (e) {
        const code = e.code === 'DOCKER_MISSING' || e.code === 'DOCKER_NOT_RUNNING' ? e.code : 'START_FAILED';
        emit({ kind: 'phase', requestId: args.requestId, phase: 'error', message: e.message, code });
        return fail(code, e.message);
      }
    },

    async 'share:stop'({ shareId } = {}) {
      if (!shareId) return fail('BAD_REQUEST', 'No share was chosen.');
      if (locals.has(shareId)) { await stopLocal(shareId); return { ok: true }; }
      try { await stopDockerShare({ sid: shareId, dataDir }); emit({ kind: 'ended', shareId, reason: 'stopped' }); return { ok: true }; } catch (e) { return fail('STOP_FAILED', e.message); }
    },

    async 'share:list'() {
      const shares = [...locals.values()].map(present);
      let docker = null;
      try {
        for (const s of await listDockerShares({ dataDir })) {
          if (s.ended) { stopDockerShare({ sid: s.shareId, dataDir }).catch(() => {}); continue; }
          shares.push(present({ ...s, magnet: s.baseMagnet }));
        }
      } catch (e) { docker = e.code === 'DOCKER_MISSING' ? null : e.message; }
      return { ok: true, shares, dockerError: docker };
    },

    async 'share:install-cloudflared'() {
      if (installing) return fail('BUSY', 'cloudflared is already downloading.');
      installing = true;
      emit({ kind: 'progress', stage: 'cloudflared', percent: 0 });
      try {
        const r = await downloadCloudflared({ dataDir, onProgress: (p) => emit({ kind: 'progress', stage: 'cloudflared', ...p }) });
        emit({ kind: 'progress', stage: 'cloudflared', percent: 100, done: true, verified: r.verified });
        return { ok: true, path: r.path, verified: r.verified, version: r.version };
      } catch (e) {
        emit({ kind: 'progress', stage: 'cloudflared', error: e.message });
        return fail('DOWNLOAD_FAILED', e.message);
      } finally { installing = false; }
    },

    async 'share:sweep'() {
      try { const r = await sweepDockerShares({ dataDir }); if (r.removed.length) emit({ kind: 'swept', removed: r.removed }); return { ok: true, ...r }; } catch (e) { return { ok: true, removed: [], orphans: [], skipped: e.message }; }
    },
  };

  app?.on?.('will-quit', () => { for (const id of [...locals.keys()]) stopLocal(id, 'app-quit'); });
  // Clean up expired disposable servers shortly after start-up (silent when Docker is absent).
  setTimeout(() => { handlers['share:sweep']().catch(() => {}); }, 4000).unref?.();
  return handlers;
}
