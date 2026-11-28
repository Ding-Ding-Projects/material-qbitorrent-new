// Material qBittorrent Deployer: one-click deployment of the hosted web app
// (with FTP harvest, optional NordVPN) to this PC or a remote Docker host.
// It carries the exact repository source it was built from, so a deployment
// never needs a separate checkout.
import { app, BrowserWindow, ipcMain, shell, dialog } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const RES = app.isPackaged ? process.resourcesPath : path.join(here, '..', 'resources');
const BUNDLE = path.join(RES, 'source.tar.gz');
const BUNDLE_META = path.join(RES, 'source.json');
let win;

function run(cmd, args, { cwd, env, onLine } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, windowsHide: true });
    let out = '';
    const feed = (d) => { const t = d.toString(); out += t; t.split(/\r?\n/).filter(Boolean).forEach((l) => onLine?.(l)); };
    p.stdout.on('data', feed);
    p.stderr.on('data', feed);
    p.on('error', (e) => resolve({ code: -1, out: String(e.message) }));
    p.on('close', (code) => resolve({ code, out }));
  });
}
const send = (ch, data) => win?.webContents.send(ch, data);
const step = (id, state, detail = '') => send('deploy:step', { id, state, detail });
const line = (l) => send('deploy:log', l.replace(/(password|token|secret)=\S+/gi, '$1=***'));

async function sourceInfo() {
  try {
    const meta = JSON.parse(await fs.readFile(BUNDLE_META, 'utf8'));
    const hash = crypto.createHash('sha256').update(await fs.readFile(BUNDLE)).digest('hex');
    return { ...meta, verified: hash === meta.sha256, actual: hash };
  } catch (e) {
    return { commit: null, verified: false, error: 'No bundled source found in this build.' };
  }
}

async function extractSource() {
  const info = await sourceInfo();
  if (!info.verified) throw new Error('The bundled source failed its checksum check. Re-download the deployer.');
  const dir = path.join(app.getPath('userData'), 'source', info.commit);
  if (!fssync.existsSync(path.join(dir, 'compose.yaml'))) {
    await fs.mkdir(dir, { recursive: true });
    const r = await run('tar', ['-xzf', BUNDLE, '-C', dir]);
    if (r.code !== 0) throw new Error(`Could not unpack the bundled source: ${r.out.slice(-200)}`);
  }
  return { dir, info };
}

function lanIp() {
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return '127.0.0.1';
}

async function waitHealthy(host, port, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`http://${host}:${port}/healthz`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) return await r.json();
    } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 3000));
  }
  return null;
}

async function deploy({ target, sshHost, vpn, webPort = 8080, preferLocalBuild = false }) {
  const compose = vpn ? 'compose.vpn.yaml' : 'compose.yaml';
  const remote = target === 'ssh';
  if (remote && !/^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+$/.test(sshHost || '')) throw new Error('Enter the SSH host as user@host.');
  const env = remote ? { DOCKER_HOST: `ssh://${sshHost}` } : {};
  const host = remote ? sshHost.split('@')[1] : lanIp();
  env.MQB_PUBLIC_HOST = host;
  env.MQB_WEB_PORT = String(webPort);

  step('docker', 'active');
  const d = await run('docker', ['info', '--format', '{{.ServerVersion}}'], { env, onLine: line });
  if (d.code !== 0) { step('docker', 'failed', remote ? 'Docker is not reachable over SSH on that host.' : 'Docker is not running. Start Docker Desktop.'); return { ok: false, step: 'docker' }; }
  step('docker', 'done', `Docker ${d.out.trim()}`);

  step('source', 'active');
  const { dir, info } = await extractSource();
  step('source', 'done', `Bundled source ${info.commit.slice(0, 7)}, checksum verified`);

  step('image', 'active');
  let ok = false;
  if (!preferLocalBuild) {
    const p = await run('docker', ['compose', '-f', compose, 'pull'], { cwd: dir, env, onLine: line });
    ok = p.code === 0;
    if (ok) step('image', 'done', 'Pulled the published image');
  }
  if (!ok && !preferLocalBuild) {
    // Pull failed: use images already present on the Docker host if they are all there.
    const imgs = await run('docker', ['compose', '-f', compose, 'config', '--images'], { cwd: dir, env });
    const names = imgs.out.split(/\s+/).filter(Boolean);
    const checks = await Promise.all(names.map((n) => run('docker', ['image', 'inspect', n], { env })));
    if (names.length && checks.every((c) => c.code === 0)) { ok = true; step('image', 'done', 'Using images already on the Docker host'); }
  }
  if (!ok) {
    line('Building the image from the bundled source…');
    const env2 = { ...env, MQB_IMAGE: 'material-qbittorrent:local', MQB_VPN_IMAGE: 'material-qbittorrent-nordvpn:local' };
    const b = await run('docker', ['compose', '-f', compose, 'build'], { cwd: dir, env: env2, onLine: line });
    if (b.code !== 0) { step('image', 'failed', 'Could not pull or build the image.'); return { ok: false, step: 'image' }; }
    Object.assign(env, env2);
    step('image', 'done', 'Built from the bundled source');
  }

  step('start', 'active');
  const u = await run('docker', ['compose', '-f', compose, 'up', '-d'], { cwd: dir, env, onLine: line });
  if (u.code !== 0) { step('start', 'failed', 'docker compose up failed. See the log.'); return { ok: false, step: 'start' }; }
  step('start', 'done', 'Containers started');

  step('health', 'active');
  const h = await waitHealthy(host, webPort);
  if (!h) { step('health', 'failed', `No healthy answer from http://${host}:${webPort}/healthz after 2 minutes.`); return { ok: false, step: 'health' }; }
  step('health', 'done', `Healthy, version ${h.version}`);
  return { ok: true, web: `http://${host}:${webPort}/`, ftp: `ftp://${host}:2121/`, vpn: !!vpn, commit: info.commit };
}

ipcMain.handle('source:info', () => sourceInfo());
ipcMain.handle('deploy', async (_e, opts) => {
  try { return await deploy(opts || {}); } catch (e) { line(e.message); return { ok: false, error: e.message }; }
});
ipcMain.handle('open', (_e, url) => (/^(https?|ftp):\/\//.test(url) ? shell.openExternal(url) : null));
ipcMain.handle('appliance:open', async () => {
  shell.openExternal('https://github.com/Ding-Ding-Projects/material-qbitorrent-new/releases/latest');
  return { ok: true };
});
ipcMain.handle('window', (_e, a) => { if (a === 'close') win.close(); else if (a === 'minimize') win.minimize(); });

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 640, frame: false, backgroundColor: '#0E0F14', title: 'Material qBittorrent Deployer',
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.loadFile(path.join(here, 'index.html'));
  if (process.env.MQB_SMOKE === '1') {
    win.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 2000));
      await fs.writeFile(process.env.MQB_SMOKE_SHOT || '/tmp/deployer.png', (await win.webContents.capturePage()).toPNG());
      if (process.env.MQB_SMOKE_DEPLOY) {
        const r = await deploy(JSON.parse(process.env.MQB_SMOKE_DEPLOY)).catch((e) => ({ ok: false, error: e.message }));
        console.log('SMOKE_DEPLOY', JSON.stringify(r));
        await new Promise((r2) => setTimeout(r2, 1200));
        await fs.writeFile((process.env.MQB_SMOKE_SHOT || '/tmp/deployer.png').replace('.png', '-done.png'), (await win.webContents.capturePage()).toPNG());
      }
      app.exit(0);
    });
  }
});
app.on('window-all-closed', () => app.quit());
