// Update checks against GitHub releases, and verified installer downloads.
import fs from 'node:fs/promises';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { compareRelease, parseRelease, assetsFor } from './semver.mjs';
import { downloadResumable } from '../../download.mjs';

export const REPO = 'Ding-Ding-Projects/material-qbitorrent-new';
const API = `https://api.github.com/repos/${REPO}/releases`;
const defaultAllow = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)(github\.com|githubusercontent\.com)$/.test(x.hostname); } catch { return false; } };

// The record the release build writes into the app; a development build has none.
function readBuild() {
  try { return JSON.parse(readFileSync(new URL('../../../build-info.json', import.meta.url), 'utf8')); } catch { return {}; }
}

/** How this copy was installed, which decides the file an update needs. */
export function installKind({ platform = process.platform, execPath = process.execPath, env = process.env, exists = existsSync } = {}) {
  if (platform === 'win32') {
    if (env.PORTABLE_EXECUTABLE_FILE) return 'portable';
    return exists(path.win32.resolve(path.win32.dirname(execPath), '..', 'Update.exe')) ? 'squirrel' : 'other';
  }
  return env.APPIMAGE ? 'appimage' : 'other';
}

// Windows cannot replace a running program, so a hidden helper waits for this app to end
// and only then opens the installer. It is started through "cmd /c start": PowerShell started
// as a detached process by itself ends without running anything. The script travels encoded,
// so no character in the file path is read by cmd.
export function startAfterExit(file, { pid = process.pid, spawnImpl = spawn } = {}) {
  const script = `Wait-Process -Id ${Number(pid)} -Timeout 120 -ErrorAction SilentlyContinue; Start-Process -FilePath '${String(file).replace(/'/g, "''")}'`;
  const args = ['/d', '/s', '/c', 'start', '""', '/b', 'powershell.exe', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
  spawnImpl('cmd.exe', args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

export function createUpdater({ app, shell, dataDir, send = () => {}, fetchImpl = fetch, api = API, allow = defaultAllow, platform = process.platform, build = readBuild(), kind = installKind({ platform }), afterExit = startAfterExit, retryWait } = {}) {
  let last = null; // the release found by the last check
  let waiting = null; // the installer that opens once the app has closed
  const dir = path.join(dataDir, 'updates');
  const label = (tag) => { const r = parseRelease(tag); return r ? [r.version, r.codeName, r.run === null ? '' : `(run ${r.run})`].filter(Boolean).join(' ') : String(tag); };

  async function check({ channel = 'stable' } = {}) {
    const url = channel === 'prerelease' ? `${api}?per_page=10` : `${api}/latest`;
    const res = await fetchImpl(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'material-qbittorrent-updater' }, signal: AbortSignal.timeout(15000) });
    if (res.status === 404) return { ok: true, current: app.getVersion(), newer: false, none: true };
    if (!res.ok) return { ok: false, error: `GitHub answered ${res.status}` };
    let rel = await res.json();
    if (Array.isArray(rel)) rel = rel.find((r) => !r.draft);
    if (!rel) return { ok: true, current: app.getVersion(), newer: false, none: true };
    const current = app.getVersion();
    const cmp = compareRelease(rel.tag_name, { version: current, run: build.run });
    last = rel;
    return { ok: true, current, latest: label(rel.tag_name), prerelease: !!rel.prerelease, newer: cmp === 1, comparable: cmp !== null, page: rel.html_url || '', notes: String(rel.body || '').slice(0, 2000), published: rel.published_at || '', assets: assetsFor(rel.assets, platform, kind) };
  }

  async function download({ name }) {
    if (!last) return { ok: false, error: 'Check for updates first.' };
    const asset = assetsFor(last.assets, platform, kind).find((a) => a.name === name);
    if (!asset) return { ok: false, error: 'That file is not part of the latest release.' };
    if (!allow(asset.url)) return { ok: false, error: 'The download address is not a GitHub address, so it was not used.' };
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, path.basename(asset.name));
    const part = `${file}.${String(last.tag_name).replace(/[^A-Za-z0-9.-]/g, '_')}.part`; // a part belongs to one release
    const total = asset.size || 0;
    let lastEmit = 0;
    // A dropped connection is continued from where it stopped until the whole file is there.
    try {
      await downloadResumable({
        url: asset.url, part, expected: total, headers: { 'user-agent': 'material-qbittorrent-updater' }, fetchImpl, ...(retryWait ? { wait: retryWait } : {}),
        onData: ({ bytes, total: all }) => { if (Date.now() - lastEmit > 250) { lastEmit = Date.now(); send('engine:event', { type: 'update-download', name, got: bytes, total: all, percent: all ? Math.round(bytes / all * 100) : null }); } },
      });
    } catch (e) { return { ok: false, error: e.message }; }
    const m = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest || '');
    if (m) {
      const hash = crypto.createHash('sha256');
      await new Promise((resolve, reject) => createReadStream(part).on('data', (d) => hash.update(d)).on('end', resolve).on('error', reject));
      if (hash.digest('hex') !== m[1].toLowerCase()) { await fs.rm(part, { force: true }); return { ok: false, error: 'The downloaded file does not match the published checksum, so it was deleted.' }; }
    }
    await fs.rename(part, file);
    const ready = { ok: true, path: file, version: label(last.tag_name), verified: m ? 'size and SHA-256' : 'size' };
    send('engine:event', { type: 'update-ready', version: ready.version, name });
    return ready;
  }

  async function install({ name, quit = false }) {
    const file = path.join(dir, path.basename(String(name || '')));
    if (!(await fs.stat(file).then((s) => s.isFile(), () => false))) return { ok: false, error: 'The installer is no longer there. Download it again.' };
    if (quit && platform === 'win32') {
      // If the user keeps the app running, the installer waits for the next time it closes.
      if (!waiting) app.once('will-quit', () => afterExit(waiting));
      waiting = file;
      setTimeout(() => app.quit(), 300);
      return { ok: true, afterQuit: true };
    }
    const err = await shell.openPath(file);
    if (err) return { ok: false, error: err };
    if (quit) setTimeout(() => app.quit(), 1500);
    return { ok: true };
  }

  return { check, download, install };
}

let inst;
export function updatesHandlers() {
  const u = (ctx) => (inst ||= createUpdater({ app: ctx.app, shell: ctx.shell, dataDir: ctx.dataDir, send: ctx.send }));
  const guard = (fn) => async (a, ctx) => { try { return await fn(u(ctx), a || {}); } catch (e) { return { ok: false, error: e.message }; } };
  return {
    info: async (_a, ctx) => ({ ok: true, version: ctx.app.getVersion(), platform: process.platform, repo: REPO }),
    check: guard((x, a) => x.check(a)),
    download: guard((x, a) => x.download(a)),
    install: guard((x, a) => x.install(a)),
    openPage: async (a, ctx) => { if (!defaultAllow(a?.url)) return { ok: false, error: 'Not a GitHub address.' }; await ctx.shell.openExternal(a.url); return { ok: true }; },
  };
}
