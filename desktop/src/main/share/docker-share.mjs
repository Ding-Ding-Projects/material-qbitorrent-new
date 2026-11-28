// Disposable share server: two containers (file host + cloudflared) on a
// dedicated Docker network, labelled so they can be listed and swept.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseTunnelUrl } from './cloudflared.mjs';

export const DOCKER_URL = 'https://www.docker.com/products/docker-desktop/';
export const NODE_IMAGE = 'node:22-alpine';
export const CLOUDFLARED_IMAGE = 'cloudflare/cloudflared:latest';
const HERE = path.dirname(fileURLToPath(import.meta.url));

export class DockerError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

export const dockerHelp = 'The disposable server needs Docker. Install Docker Desktop (Windows or Mac) or Docker Engine (Linux), start it, then try again.';

/** Default runner: `docker <args>`. Maps common failures to clear errors. */
export function dockerRun(args, { timeout = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile('docker', args, { timeout, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (!err) return resolve({ stdout: String(stdout), stderr: String(stderr) });
      if (err.code === 'ENOENT') return reject(new DockerError(`Docker was not found. ${dockerHelp}`, 'DOCKER_MISSING'));
      const text = String(stderr || err.message);
      if (/cannot connect to the docker daemon|error during connect|is the docker daemon running|permission denied while trying to connect/i.test(text)) {
        return reject(new DockerError(`Docker is installed but not running (or not reachable). Start Docker Desktop or the Docker service, then try again.\n${text.trim().split('\n')[0]}`, 'DOCKER_NOT_RUNNING'));
      }
      reject(new DockerError(text.trim() || 'Docker command failed.', 'DOCKER_FAILED'));
    });
  });
}

export async function dockerStatus(run = dockerRun) {
  try {
    const { stdout } = await run(['version', '--format', '{{.Server.Version}}'], { timeout: 8000 });
    return { ok: true, version: stdout.trim() };
  } catch (e) {
    return { ok: false, code: e.code || 'DOCKER_FAILED', message: e.message, url: DOCKER_URL };
  }
}

/** "a=b,c=d" -> { a: 'b', c: 'd' } (values never contain commas: names are URI-encoded). */
export function parseLabels(labels) {
  if (labels && typeof labels === 'object') return { ...labels };
  const out = {};
  for (const part of String(labels || '').split(',')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i)] = part.slice(i + 1);
  }
  return out;
}

/** Parse `docker ... --format json` output: one JSON object per line (or a JSON array). */
export function parseJsonLines(text) {
  const t = String(text).trim();
  if (!t) return [];
  if (t.startsWith('[')) { try { return JSON.parse(t); } catch { return []; } }
  const rows = [];
  for (const line of t.split('\n')) {
    const s = line.trim();
    if (!s) continue;
    try { rows.push(JSON.parse(s)); } catch { /* skip junk lines */ }
  }
  return rows;
}

/** Share ids that carry an `mqb.expires` label in the past, from ps/network JSON output. */
export function selectExpired(output, nowSec = Math.floor(Date.now() / 1000)) {
  const ids = new Set();
  for (const row of parseJsonLines(output)) {
    const l = parseLabels(row.Labels);
    const exp = Number(l['mqb.expires']);
    if (l['mqb.share'] && Number.isFinite(exp) && exp > 0 && exp <= nowSec) ids.add(l['mqb.share']);
  }
  return [...ids];
}

/** Group container rows by share id. */
export function groupShares(output) {
  const shares = new Map();
  for (const row of parseJsonLines(output)) {
    const l = parseLabels(row.Labels);
    const sid = l['mqb.share'];
    if (!sid) continue;
    const s = shares.get(sid) || { shareId: sid, mode: 'docker', containers: [] };
    s.expiresAt = Number(l['mqb.expires']) > 0 ? Number(l['mqb.expires']) * 1000 : 0;
    s.maxDownloads = Number(l['mqb.max']) || 0;
    s.torrentId = l['mqb.torrent'] || '';
    try { s.name = decodeURIComponent(l['mqb.name'] || ''); } catch { s.name = l['mqb.name'] || ''; }
    s.containers.push({ id: row.ID, name: row.Names, role: l['mqb.role'] || '', state: row.State, status: row.Status });
    shares.set(sid, s);
  }
  return [...shares.values()];
}

const netName = (sid) => `mqb-share-${sid}`;
const sharesDir = (dataDir) => path.join(dataDir, 'shares');

async function copyWithProgress(src, dest, onBytes) {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  await new Promise((resolve, reject) => {
    const r = fs.createReadStream(src);
    const w = fs.createWriteStream(dest);
    r.on('data', (c) => onBytes(c.length));
    r.on('error', reject); w.on('error', reject); w.on('finish', resolve);
    r.pipe(w);
  });
}

export async function removeShare({ sid, dataDir, run = dockerRun }) {
  if (!/^[a-f0-9]{6,32}$/.test(sid)) throw new Error('Bad share id.');
  try {
    const { stdout } = await run(['ps', '-aq', '--filter', `label=mqb.share=${sid}`]);
    const ids = stdout.split(/\s+/).filter(Boolean);
    if (ids.length) await run(['rm', '-f', ...ids], { timeout: 60000 });
  } catch { /* nothing to remove */ }
  try { await run(['network', 'rm', netName(sid)]); } catch { /* already gone */ }
  await fsp.rm(path.join(sharesDir(dataDir), sid), { recursive: true, force: true });
}

export async function waitForTunnelUrl({ container, run = dockerRun, timeoutMs = 40000, intervalMs = 1000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const deadline = Date.now() + timeoutMs;
  let logs = '';
  while (Date.now() < deadline) {
    try {
      const r = await run(['logs', '--tail', '200', container]);
      logs = `${r.stdout}\n${r.stderr}`;
      const url = parseTunnelUrl(logs);
      if (url) return url;
      const st = await run(['inspect', '--format', '{{.State.Running}}', container]).catch(() => null);
      if (st && st.stdout.trim() === 'false') break;
    } catch { /* container may not be up yet */ }
    await sleep(intervalMs);
  }
  throw new Error(`The tunnel container did not report a public link in time.\n${logs.trim().split('\n').slice(-4).join('\n')}`);
}

/**
 * Start a disposable share. `files` = [{ path, abs, size }] (torrent-relative path).
 * onStep(phase, detail) phases: preparing | server | tunnel. Returns the share record.
 */
export async function startDockerShare({ dataDir, torrentId, name, files, torrentBuf, magnet, expiresHours = 0, maxDownloads = 0, onStep = () => {}, onProgress = () => {}, run = dockerRun }) {
  const st = await dockerStatus(run);
  if (!st.ok) throw new DockerError(st.message, st.code);

  const sid = crypto.randomBytes(5).toString('hex');
  const dir = path.join(sharesDir(dataDir), sid);
  const filesDir = path.join(dir, 'files');
  const hostDir = path.join(dir, 'host');
  const token = crypto.randomBytes(16).toString('hex');
  const expires = expiresHours > 0 ? Math.floor(Date.now() / 1000) + Math.round(expiresHours * 3600) : 0;
  try {
    onStep('preparing', 'Copying files');
    const total = files.reduce((a, f) => a + (f.size || 0), 0);
    let done = 0; let last = 0;
    for (const f of files) {
      const dest = path.join(filesDir, ...f.path.split('/'));
      if (!path.resolve(dest).startsWith(path.resolve(filesDir) + path.sep)) throw new Error('Unsafe file path in torrent.');
      await copyWithProgress(f.abs, dest, (n) => {
        done += n;
        const now = Date.now();
        if (now - last > 150) { last = now; onProgress({ stage: 'copy', received: done, total, percent: total ? Math.round((done / total) * 100) : 0 }); }
      });
    }
    await fsp.mkdir(hostDir, { recursive: true });
    for (const f of ['share-server.mjs', 'torrent-webseed.mjs']) await fsp.copyFile(path.join(HERE, f), path.join(hostDir, f));
    await fsp.writeFile(path.join(hostDir, 'config.json'), JSON.stringify({
      name, magnet, token, root: '/share/files', expiresAt: expires, maxDownloads,
      files: files.map((f) => ({ path: f.path, size: f.size })),
      torrent: torrentBuf ? Buffer.from(torrentBuf).toString('base64') : '',
    }));

    onStep('server', 'Pulling images and starting containers');
    const labels = (role) => ['--label', `mqb.share=${sid}`, '--label', `mqb.expires=${expires}`, '--label', `mqb.max=${maxDownloads || 0}`, '--label', `mqb.torrent=${torrentId}`, '--label', `mqb.name=${encodeURIComponent(name)}`, '--label', `mqb.role=${role}`];
    for (const img of [NODE_IMAGE, CLOUDFLARED_IMAGE]) {
      onProgress({ stage: 'pull', image: img });
      await run(['pull', '--quiet', img], { timeout: 10 * 60 * 1000 });
    }
    await run(['network', 'create', ...labels('network'), netName(sid)]);
    await run(['run', '-d', '--name', `${netName(sid)}-web`, '--network', netName(sid), '--network-alias', 'share', '--restart', 'unless-stopped',
      ...labels('web'), '--read-only', '--tmpfs', '/tmp', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
      '--mount', `type=bind,source=${filesDir},target=/share/files,readonly`,
      '--mount', `type=bind,source=${hostDir},target=/share/host,readonly`,
      NODE_IMAGE, 'node', '/share/host/share-server.mjs', '--config', '/share/host/config.json', '--port', '8080', '--host', '0.0.0.0']);

    onStep('tunnel', 'Opening the tunnel');
    const tunnel = `${netName(sid)}-tunnel`;
    await run(['run', '-d', '--name', tunnel, '--network', netName(sid), '--restart', 'unless-stopped', ...labels('tunnel'),
      '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
      CLOUDFLARED_IMAGE, 'tunnel', '--no-autoupdate', '--url', 'http://share:8080']);
    const url = await waitForTunnelUrl({ container: tunnel, run });
    return { shareId: sid, mode: 'docker', url, token, expiresAt: expires * 1000, maxDownloads, name, torrentId, startedAt: Date.now() };
  } catch (e) {
    await removeShare({ sid, dataDir, run }).catch(() => {});
    throw e;
  }
}

export const stopDockerShare = (opts) => removeShare(opts);

/** Current docker shares with a fresh tunnel URL (it changes if cloudflared restarts) and download count. */
export async function listDockerShares({ dataDir, run = dockerRun }) {
  const { stdout } = await run(['ps', '-a', '--filter', 'label=mqb.share', '--format', 'json']);
  const out = [];
  for (const s of groupShares(stdout)) {
    const web = s.containers.find((c) => c.role === 'web');
    const tun = s.containers.find((c) => c.role === 'tunnel');
    let url = '';
    if (tun) {
      try { const r = await run(['logs', '--tail', '400', tun.name]); const all = `${r.stdout}\n${r.stderr}`; const found = [...all.matchAll(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/g)].map((m) => m[0]).filter((u) => u !== 'https://api.trycloudflare.com'); url = found.at(-1) || ''; } catch { /* leave empty */ }
    }
    let stats = { downloads: 0, ended: false };
    let cfg = null;
    try { cfg = JSON.parse(await fsp.readFile(path.join(sharesDir(dataDir), s.shareId, 'host', 'config.json'), 'utf8')); } catch { /* folder missing */ }
    if (web && web.state === 'running' && cfg) {
      try {
        const r = await run(['exec', web.name, 'wget', '-qO-', `http://127.0.0.1:8080/_mqb/${cfg.token}/stats`], { timeout: 8000 });
        stats = JSON.parse(r.stdout);
      } catch { /* host not ready */ }
    }
    out.push({ shareId: s.shareId, mode: 'docker', baseMagnet: cfg?.magnet || '', files: (cfg?.files || []).map((f) => ({ path: f.path })), name: s.name, torrentId: s.torrentId, url, expiresAt: s.expiresAt, maxDownloads: s.maxDownloads, downloads: stats.downloads || 0, ended: !!stats.ended, state: web?.state === 'running' && tun?.state === 'running' ? 'ready' : 'stopped' });
  }
  return out;
}

/** Remove expired shares (containers, network, copied files) and orphaned share folders. */
export async function sweepDockerShares({ dataDir, run = dockerRun, nowSec = Math.floor(Date.now() / 1000) }) {
  const expired = new Set();
  const ps = await run(['ps', '-a', '--filter', 'label=mqb.share', '--format', 'json']);
  for (const id of selectExpired(ps.stdout, nowSec)) expired.add(id);
  const live = new Set(groupShares(ps.stdout).map((s) => s.shareId));
  try {
    const nets = await run(['network', 'ls', '--filter', 'label=mqb.share', '--format', 'json']);
    for (const id of selectExpired(nets.stdout, nowSec)) expired.add(id);
    for (const row of parseJsonLines(nets.stdout)) { const sid = parseLabels(row.Labels)['mqb.share']; if (sid) live.add(sid); }
  } catch { /* networks are optional */ }
  for (const sid of expired) await removeShare({ sid, dataDir, run }).catch(() => {});
  // Folders with no containers or network, untouched for an hour, are leftovers.
  let orphans = [];
  try {
    for (const d of await fsp.readdir(sharesDir(dataDir))) {
      if (live.has(d) || expired.has(d)) continue;
      const st = await fsp.stat(path.join(sharesDir(dataDir), d)).catch(() => null);
      if (st && Date.now() - st.mtimeMs > 3600 * 1000) { await fsp.rm(path.join(sharesDir(dataDir), d), { recursive: true, force: true }); orphans.push(d); }
    }
  } catch { /* no shares folder yet */ }
  return { removed: [...expired], orphans };
}
