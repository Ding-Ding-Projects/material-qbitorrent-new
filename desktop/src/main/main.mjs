// Material qBittorrent: desktop main process.
import { app, BrowserWindow, ipcMain, dialog, shell, Notification, safeStorage, nativeTheme } from 'electron';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BuiltinEngine } from './engines/builtin.mjs';
import { QbittorrentEngine, testQbittorrent } from './engines/qbittorrent.mjs';
import { parseMagnet, findMagnetArg, findTorrentFileArg } from '../shared/magnet.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP_VERSION = app.getVersion();
const SMOKE = process.env.MQB_SMOKE === '1';

if (process.env.MQB_USER_DATA) app.setPath('userData', process.env.MQB_USER_DATA);

// ---------- single instance + magnet protocol ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

function registerMagnetHandler() {
  if (process.defaultApp && process.argv.length >= 2) {
    return app.setAsDefaultProtocolClient('magnet', process.execPath, [path.resolve(process.argv[1])]);
  }
  return app.setAsDefaultProtocolClient('magnet');
}
function isMagnetHandler() {
  if (process.defaultApp && process.argv.length >= 2) {
    return app.isDefaultProtocolClient('magnet', process.execPath, [path.resolve(process.argv[1])]);
  }
  return app.isDefaultProtocolClient('magnet');
}

let win = null;
let engine = null;
let engineInfo = { name: 'Starting', version: '' };
let settings = null;
const pending = []; // magnet links or files that arrived before the window was ready
let rendererReady = false;

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const DEFAULTS = () => ({
  firstRunDone: false,
  engine: 'builtin',
  savePath: path.join(app.getPath('downloads'), 'Material qBittorrent'),
  qbt: { url: 'http://127.0.0.1:8080', username: 'admin', passwordEnc: '' },
  limits: { dl: -1, up: -1 },
  appearance: { accent: '#7C5CFF', theme: 'dark', motion: 'system', density: 'comfortable' },
  addPaused: false,
  confirmDelete: true,
  notifications: true,
  magnetHandler: true,
});

async function loadSettings() {
  try {
    const raw = JSON.parse(await fs.readFile(settingsFile(), 'utf8'));
    const d = DEFAULTS();
    settings = { ...d, ...raw, qbt: { ...d.qbt, ...raw.qbt }, appearance: { ...d.appearance, ...raw.appearance }, limits: { ...d.limits, ...raw.limits } };
  } catch {
    settings = DEFAULTS();
  }
}
async function saveSettings() {
  await fs.mkdir(path.dirname(settingsFile()), { recursive: true });
  await fs.writeFile(settingsFile(), JSON.stringify(settings, null, 2));
}
function publicSettings() {
  const { qbt, ...rest } = settings;
  return { ...rest, qbt: { url: qbt.url, username: qbt.username, hasPassword: !!qbt.passwordEnc }, isMagnetHandler: isMagnetHandler() };
}
function decryptPassword() {
  const enc = settings.qbt.passwordEnc;
  if (!enc) return '';
  try {
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(enc, 'base64')) : Buffer.from(enc, 'base64').toString('utf8');
  } catch {
    return '';
  }
}
function encryptPassword(pw) {
  if (!pw) return '';
  return safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(pw).toString('base64') : Buffer.from(pw, 'utf8').toString('base64');
}

// ---------- engine ----------
function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}
function onEngineEvent(evt) {
  send('engine:event', evt);
  if (evt.type === 'finished' && settings.notifications && Notification.isSupported()) {
    new Notification({ title: 'Download finished', body: evt.name ?? 'A torrent finished downloading.' }).show();
  }
}
async function startEngine() {
  if (engine) await engine.stop().catch(() => {});
  engine = null;
  const dataDir = app.getPath('userData');
  try {
    if (settings.engine === 'qbittorrent') {
      engine = new QbittorrentEngine({ url: settings.qbt.url, username: settings.qbt.username, password: decryptPassword(), onEvent: onEngineEvent });
    } else {
      engine = new BuiltinEngine({ dataDir, defaultSavePath: settings.savePath, onEvent: onEngineEvent });
    }
    engineInfo = await engine.start();
    if (settings.limits) await engine.setLimits(settings.limits);
    send('engine:status', { ok: true, kind: engine.kind, ...engineInfo });
  } catch (err) {
    engineInfo = { name: engine?.label ?? 'Engine', version: '', error: err.message };
    send('engine:status', { ok: false, kind: settings.engine, ...engineInfo });
    engine = null;
  }
}

// ---------- arrivals (magnet links and .torrent files from the OS) ----------
function deliver(item) {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  if (rendererReady) send('arrival', item);
  else pending.push(item);
}
function handleArgv(argv) {
  const magnet = findMagnetArg(argv);
  if (magnet) deliver({ kind: 'magnet', uri: magnet, parsed: parseMagnet(magnet) });
  const file = findTorrentFileArg(argv);
  if (file && fssync.existsSync(file)) deliver({ kind: 'file', path: file, name: path.basename(file) });
}
app.on('second-instance', (_e, argv) => handleArgv(argv));
app.on('open-url', (event, url) => {
  event.preventDefault();
  if (/^magnet:/i.test(url)) deliver({ kind: 'magnet', uri: url, parsed: parseMagnet(url) });
});
app.on('open-file', (event, file) => {
  event.preventDefault();
  deliver({ kind: 'file', path: file, name: path.basename(file) });
});

// ---------- window ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    backgroundColor: '#0E0F14',
    show: false,
    title: 'Material qBittorrent',
    icon: path.join(here, '../../assets/icon.png'),
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('maximize', () => send('window:state', { maximized: true }));
  win.on('unmaximize', () => send('window:state', { maximized: false }));
  win.loadFile(path.join(here, '../renderer/index.html'));
  if (SMOKE) {
    win.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 2500));
      const img = await win.webContents.capturePage();
      const out = process.env.MQB_SMOKE_SHOT || path.join(app.getPath('userData'), 'smoke.png');
      await fs.writeFile(out, img.toPNG());
      const probe = await win.webContents.executeJavaScript('JSON.stringify(window.__mqbProbe ? window.__mqbProbe() : null)');
      console.log('SMOKE_PROBE', probe);
      if (process.env.MQB_SMOKE_HOLD !== '1') app.quit();
    });
  }
}

// ---------- IPC ----------
const okIds = (ids) => (Array.isArray(ids) ? ids.filter((x) => typeof x === 'string' && /^[a-f0-9]{40,64}$/i.test(x)) : []);

ipcMain.handle('app:info', () => ({
  version: APP_VERSION,
  electron: process.versions.electron,
  platform: process.platform,
  builtAt: process.env.MQB_BUILT_AT ?? null,
  sourceCommit: process.env.MQB_COMMIT ?? null,
  engine: { kind: engine?.kind ?? settings.engine, ...engineInfo, ok: !!engine },
  dark: nativeTheme.shouldUseDarkColors,
}));
ipcMain.handle('renderer:ready', () => {
  rendererReady = true;
  const items = pending.splice(0);
  return items;
});
ipcMain.handle('settings:get', () => publicSettings());
ipcMain.handle('settings:set', async (_e, patch = {}) => {
  const restart = ('engine' in patch && patch.engine !== settings.engine) || 'qbt' in patch || ('savePath' in patch && settings.engine === 'builtin');
  if (patch.qbt) {
    const { password, ...rest } = patch.qbt;
    settings.qbt = { ...settings.qbt, ...rest };
    if (typeof password === 'string' && password.length) settings.qbt.passwordEnc = encryptPassword(password);
    delete patch.qbt;
  }
  if (patch.appearance) {
    settings.appearance = { ...settings.appearance, ...patch.appearance };
    delete patch.appearance;
  }
  if ('magnetHandler' in patch) {
    if (patch.magnetHandler) registerMagnetHandler();
    else app.removeAsDefaultProtocolClient('magnet');
  }
  if (patch.limits) {
    settings.limits = { ...settings.limits, ...patch.limits };
    await engine?.setLimits(settings.limits);
    delete patch.limits;
  }
  Object.assign(settings, patch);
  await saveSettings();
  if (restart) await startEngine();
  return publicSettings();
});
ipcMain.handle('magnet:register', () => ({ ok: registerMagnetHandler(), isMagnetHandler: isMagnetHandler() }));
ipcMain.handle('magnet:parse', (_e, uri) => parseMagnet(uri));
ipcMain.handle('engine:test-qbt', async (_e, opts) => {
  try {
    return await testQbittorrent({ url: opts.url, username: opts.username, password: opts.password || decryptPassword() });
  } catch (err) {
    return { ok: false, error: err.message };
  }
});
ipcMain.handle('engine:restart', () => startEngine());
ipcMain.handle('torrents:list', () => ({ torrents: engine?.list() ?? [], stats: engine?.stats() ?? { dl: 0, up: 0, dhtNodes: 0 }, engine: { ok: !!engine, kind: engine?.kind ?? settings.engine, ...engineInfo } }));
ipcMain.handle('torrents:add-magnet', async (_e, { uri, savePath, paused, category }) => {
  const parsed = parseMagnet(uri);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  if (!engine) return { ok: false, error: 'The engine is not running. Open Settings > Engine.' };
  try {
    const r = await engine.addMagnet(parsed.uri, { savePath: savePath || settings.savePath, paused: paused ?? settings.addPaused, category });
    return { ok: true, ...r };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});
ipcMain.handle('torrents:add-file', async (_e, { filePath, savePath, paused }) => {
  if (!engine) return { ok: false, error: 'The engine is not running.' };
  try {
    if (typeof filePath !== 'string' || !/\.torrent$/i.test(filePath)) throw new Error('Choose a .torrent file.');
    const buf = await fs.readFile(filePath);
    const r = await engine.addTorrentFile(buf, { savePath: savePath || settings.savePath, paused: paused ?? settings.addPaused });
    return { ok: true, ...r };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});
ipcMain.handle('torrents:pick-file', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Torrent files', extensions: ['torrent'] }] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('torrents:pick-folder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: settings.savePath });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('torrents:pause', (_e, ids) => engine?.pause(okIds(ids)));
ipcMain.handle('torrents:resume', (_e, ids) => engine?.resume(okIds(ids)));
ipcMain.handle('torrents:remove', (_e, { ids, deleteFiles }) => engine?.remove(okIds(ids), !!deleteFiles));
ipcMain.handle('torrents:details', (_e, id) => (okIds([id]).length ? engine?.details(id) : null));
ipcMain.handle('torrents:open-folder', (_e, p) => (typeof p === 'string' ? shell.openPath(p) : null));
ipcMain.handle('shell:copy-magnet', (_e, text) => text);
ipcMain.handle('window:control', (_e, action) => {
  if (!win) return;
  if (action === 'minimize') win.minimize();
  else if (action === 'maximize') (win.isMaximized() ? win.unmaximize() : win.maximize());
  else if (action === 'close') win.close();
  return { maximized: win.isMaximized() };
});

// ---------- lifecycle ----------
app.whenReady().then(async () => {
  await loadSettings();
  if (settings.magnetHandler && !SMOKE) registerMagnetHandler();
  createWindow();
  await startEngine();
  handleArgv(process.argv);
  if (process.env.MQB_SMOKE_MAGNET) deliver({ kind: 'magnet', uri: process.env.MQB_SMOKE_MAGNET, parsed: parseMagnet(process.env.MQB_SMOKE_MAGNET) });
});
app.on('window-all-closed', async () => {
  await engine?.stop().catch(() => {});
  app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
