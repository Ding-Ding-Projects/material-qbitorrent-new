// Find, download, verify and run cloudflared for free Quick Tunnels.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';

export const RELEASE_API = 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest';
export const TUNNEL_URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;

const exeName = (platform = process.platform) => (platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');

/** First trycloudflare URL in the text. The API host in error lines is not a tunnel. */
export function parseTunnelUrl(text) {
  const re = new RegExp(TUNNEL_URL_RE.source, 'g');
  for (const m of String(text).matchAll(re)) {
    if (m[0] !== 'https://api.trycloudflare.com') return m[0];
  }
  return null;
}

/** Release asset name for this platform and CPU, or null when none exists. */
export function assetNameFor(platform = process.platform, arch = process.arch) {
  if (platform === 'win32') return arch === 'ia32' ? 'cloudflared-windows-386.exe' : 'cloudflared-windows-amd64.exe'; // arm64 Windows runs x64 builds
  if (platform === 'darwin') return arch === 'arm64' ? 'cloudflared-darwin-arm64.tgz' : arch === 'x64' ? 'cloudflared-darwin-amd64.tgz' : null;
  if (platform === 'linux') return arch === 'arm64' ? 'cloudflared-linux-arm64' : arch === 'x64' ? 'cloudflared-linux-amd64' : null;
  return null;
}

/** Look up the SHA-256 for `assetName` in the release body (or the asset digest). */
export function findChecksum(release, assetName) {
  const asset = (release.assets || []).find((a) => a.name === assetName);
  const digest = /^sha256:([a-f0-9]{64})$/i.exec(asset?.digest || '');
  if (digest) return digest[1].toLowerCase();
  const body = String(release.body || '');
  const esc = assetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const a = new RegExp(`${esc}\\s*[:=|]?\\s*\`?([a-f0-9]{64})\\b`, 'i').exec(body);
  if (a) return a[1].toLowerCase();
  const b = new RegExp(`\\b([a-f0-9]{64})\\b\\s*[:=|*]?\\s*\`?${esc}`, 'i').exec(body);
  return b ? b[1].toLowerCase() : null;
}

export function pickAsset(release, platform = process.platform, arch = process.arch) {
  const name = assetNameFor(platform, arch);
  if (!name) throw new Error(`cloudflared has no download for ${platform}/${arch}. Install it yourself and put it on PATH.`);
  const asset = (release.assets || []).find((a) => a.name === name);
  if (!asset) throw new Error(`The latest cloudflared release has no file named ${name}.`);
  return { name, url: asset.browser_download_url, size: asset.size ?? 0, sha256: findChecksum(release, name), isTgz: name.endsWith('.tgz') };
}

function isExecutable(p, platform) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return false;
    if (platform === 'win32') return true;
    fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch { return false; }
}

/** cloudflared on PATH, else dataDir/bin. Returns an absolute path or null. */
export function findCloudflared(dataDir, { env = process.env, platform = process.platform } = {}) {
  const exe = exeName(platform);
  const own = path.join(dataDir, 'bin', exe);
  if (isExecutable(own, platform)) return own;
  const sep = platform === 'win32' ? ';' : ':';
  for (const dir of String(env.PATH ?? env.Path ?? '').split(sep).filter(Boolean)) {
    const p = path.join(dir, exe);
    if (isExecutable(p, platform)) return p;
  }
  return null;
}

export function cloudflaredVersion(bin) {
  return new Promise((resolve) => {
    execFile(bin, ['--version'], { timeout: 5000, windowsHide: true }, (err, out) => resolve(err ? null : String(out).trim().split('\n')[0]));
  });
}

/**
 * Download the right cloudflared build into dataDir/bin.
 * onProgress({ received, total, percent }). Returns { path, verified, sha256, version }.
 */
export async function downloadCloudflared({ dataDir, platform = process.platform, arch = process.arch, onProgress = () => {}, fetchImpl = fetch, signal } = {}) {
  const headers = { 'User-Agent': 'material-qbittorrent', Accept: 'application/vnd.github+json' };
  const rel = await fetchImpl(RELEASE_API, { headers, signal });
  if (!rel.ok) throw new Error(`Could not read the cloudflared release list (HTTP ${rel.status}).`);
  const release = await rel.json();
  const asset = pickAsset(release, platform, arch);

  const binDir = path.join(dataDir, 'bin');
  await fsp.mkdir(binDir, { recursive: true });
  const work = await fsp.mkdtemp(path.join(binDir, '.dl-'));
  try {
    const res = await fetchImpl(asset.url, { headers: { 'User-Agent': headers['User-Agent'] }, signal, redirect: 'follow' });
    if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status}).`);
    const total = Number(res.headers.get('content-length')) || asset.size || 0;
    const tmp = path.join(work, asset.name);
    const out = fs.createWriteStream(tmp);
    const hash = crypto.createHash('sha256');
    let received = 0;
    let last = 0;
    for await (const chunk of res.body) {
      hash.update(chunk);
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      received += chunk.length;
      const now = Date.now();
      if (now - last > 120) { last = now; onProgress({ received, total, percent: total ? Math.min(100, Math.round((received / total) * 100)) : 0 }); }
    }
    await new Promise((resolve, reject) => { out.end((e) => (e ? reject(e) : resolve())); });
    onProgress({ received, total: total || received, percent: 100 });

    const actual = hash.digest('hex');
    let verified = false;
    if (asset.sha256) {
      if (actual !== asset.sha256) throw new Error('The downloaded cloudflared did not match the published SHA-256 checksum, so it was discarded.');
      verified = true;
    }

    const dest = path.join(binDir, exeName(platform));
    let built = tmp;
    if (asset.isTgz) {
      const xdir = path.join(work, 'x');
      await fsp.mkdir(xdir);
      await new Promise((resolve, reject) => execFile('tar', ['-xzf', tmp, '-C', xdir], { windowsHide: true }, (e) => (e ? reject(new Error(`Could not extract cloudflared: ${e.message}`)) : resolve())));
      built = path.join(xdir, 'cloudflared');
      if (!fs.existsSync(built)) throw new Error('The cloudflared archive did not contain a cloudflared file.');
    }
    if (platform !== 'win32') await fsp.chmod(built, 0o755);
    await fsp.rename(built, dest).catch(async () => { await fsp.copyFile(built, dest); });
    if (platform !== 'win32') await fsp.chmod(dest, 0o755);
    return { path: dest, verified, sha256: actual, version: await cloudflaredVersion(dest) };
  } finally {
    await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Start a Quick Tunnel to http://127.0.0.1:port.
 * Resolves { url, stop, child } once the trycloudflare URL appears.
 */
export function runQuickTunnel({ bin, port, timeoutMs = 30000, spawnImpl = spawn, onExit = () => {} }) {
  return new Promise((resolve, reject) => {
    const child = spawnImpl(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let buf = '';
    let settled = false;
    const kill = () => { try { child.kill(); } catch { /* already gone */ } };
    const fail = (msg) => {
      if (settled) return;
      settled = true; clearTimeout(timer); kill();
      const tail = buf.trim().split('\n').slice(-4).join('\n');
      reject(new Error(tail ? `${msg}\n${tail}` : msg));
    };
    const timer = setTimeout(() => fail(`cloudflared did not give a public link within ${Math.round(timeoutMs / 1000)} seconds. Check your internet connection and try again.`), timeoutMs);
    const onData = (d) => {
      buf = (buf + d.toString()).slice(-8000);
      if (settled) return;
      const url = parseTunnelUrl(buf);
      if (url) {
        settled = true; clearTimeout(timer);
        resolve({ url, child, stop: kill });
      }
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.once('error', (e) => fail(`Could not start cloudflared: ${e.message}`));
    child.once('exit', (code) => {
      if (!settled) fail(`cloudflared stopped early (exit code ${code}).`);
      else onExit(code);
    });
  });
}
