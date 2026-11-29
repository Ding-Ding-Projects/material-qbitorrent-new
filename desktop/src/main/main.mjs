// Material qBittorrent: desktop main process.
import { app, BrowserWindow, ipcMain, dialog, shell, Notification, safeStorage, nativeTheme, Tray, Menu, nativeImage, powerSaveBlocker, powerMonitor } from 'electron';
import { createShareHandlers } from './share/index.mjs';
import { startHidden, busyReasons, loginItem, autostartDesktopEntry, squirrelEvent, CrashBudget, START_MODES } from './lifecycle.mjs';
import { spawnSync } from 'node:child_process';
import { Automation } from '../core/automation.mjs';
import { MachineManager, ImageCache } from './vm.mjs';
import { checkOvpn, OVPN_MAX_BYTES } from './ovpn.mjs';
import { passwordProblem } from './login.mjs';
import { MachinesEngine } from './engines/machines.mjs';
import { CombinedEngine } from './engines/combined.mjs';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { BuiltinEngine } from './engines/builtin.mjs';
import { QbittorrentEngine, testQbittorrent } from './engines/qbittorrent.mjs';
import { parseMagnet, findMagnetArg, findTorrentFileArg } from '../shared/magnet.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// The Windows installer starts the app to make or remove its shortcuts, and waits for it to end.
const installing = squirrelEvent(process.argv, process.execPath, process.platform);
if (installing) {
  if (installing.updateArgs) spawnSync(path.resolve(path.dirname(process.execPath), '..', 'Update.exe'), installing.updateArgs, { timeout: 10_000, windowsHide: true });
  process.exit(0);
}
const APP_VERSION = app.getVersion();
const SMOKE = process.env.MQB_SMOKE === '1';
let BUILD = {};
try { BUILD = JSON.parse(fssync.readFileSync(path.join(here, '../build-info.json'), 'utf8')); } catch { /* development build */ }

// The name shown to the person using the app. Renaming changes display text only: the data folder,
// installer identity, update feed and crash/diagnostic strings keep the shipped name.
const SHIPPED_NAME = 'Material qBittorrent';
let settings = null;
const displayName = () => { const n = String(settings?.appearance?.displayName ?? '').replace(/[\u0000-\u001f]/g, '').trim(); return n ? n.slice(0, 60) : SHIPPED_NAME; };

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
  preventSleep: true,
  startWithSystem: false,
  startMode: 'normal',
  minimizeToTray: true,
  confirmQuit: true,
  crashRecovery: true,
  trayHintShown: false,
  machines: { mode: 'per-download', os: 'ubuntu', provider: 'multipass', disposable: true, nordvpn: false, prefetch: true, iso: '' },
  machineLogin: { ubuntuEnc: '', windowsEnc: '' },
  machineVpn: { method: 'app', tokenEnc: '', serviceUserEnc: '', servicePassEnc: '', country: '', ovpnEnc: '', ovpnName: '' },
});

async function loadSettings() {
  try {
    const raw = JSON.parse(await fs.readFile(settingsFile(), 'utf8'));
    const d = DEFAULTS();
    settings = { ...d, ...raw, machines: { ...d.machines, ...raw.machines }, machineVpn: { ...d.machineVpn, ...raw.machineVpn }, machineLogin: { ...d.machineLogin, ...raw.machineLogin }, qbt: { ...d.qbt, ...raw.qbt }, appearance: { ...d.appearance, ...raw.appearance }, limits: { ...d.limits, ...raw.limits } };
  } catch {
    settings = DEFAULTS();
  }
}
async function saveSettings() {
  await fs.mkdir(path.dirname(settingsFile()), { recursive: true });
  // Write to a temporary file first so a crash or power cut never leaves half-written settings.
  const tmp = `${settingsFile()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(settings, null, 2));
  await fs.rename(tmp, settingsFile());
}
function publicSettings() {
  const { qbt, machineVpn, machineLogin, ...rest } = settings;
  return { ...rest, machineLogin: { hasUbuntu: !!machineLogin?.ubuntuEnc, hasWindows: !!machineLogin?.windowsEnc }, qbt: { url: qbt.url, username: qbt.username, hasPassword: !!qbt.passwordEnc }, machineVpn: { country: machineVpn.country, method: machineVpn.method, hasOvpn: !!machineVpn.ovpnEnc, ovpnName: machineVpn.ovpnName, hasToken: !!machineVpn.tokenEnc, hasService: !!machineVpn.serviceUserEnc }, isMagnetHandler: isMagnetHandler() };
}
const dec = (enc) => {
  if (!enc) return '';
  try { return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(enc, 'base64')) : Buffer.from(enc, 'base64').toString('utf8'); } catch { return ''; }
};
let machines = null;
let images = null;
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
    new Notification({ title: `${displayName()}: Download finished`, body: evt.name ?? 'A torrent finished downloading.' }).show();
  }
}
async function startEngine() {
  if (engine) await engine.stop().catch(() => {});
  engine = null;
  const dataDir = app.getPath('userData');
  try {
    if (settings.engine === 'machines') {
      engine = new MachinesEngine({ manager: machines, getOptions: () => settings.machines, onEvent: onEngineEvent });
    } else if (settings.engine === 'qbittorrent') {
      engine = new QbittorrentEngine({ url: settings.qbt.url, username: settings.qbt.username, password: decryptPassword(), onEvent: onEngineEvent });
    } else {
      engine = new BuiltinEngine({ dataDir, defaultSavePath: settings.savePath, onEvent: onEngineEvent });
    }
    // Downloads on this computer can be moved into download machines, and show in the same list.
    if (settings.engine !== 'machines') {
      engine = new CombinedEngine({ primary: engine, manager: machines, storeFile: path.join(dataDir, 'moves.json'), onEvent: onEngineEvent,
        machines: new MachinesEngine({ manager: machines, getOptions: () => settings.machines, onEvent: onEngineEvent }) });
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

// ---------- automation, tray, sleep ----------
let automation = null;
let tray = null;
let sleepBlock = null;
function updateTrayAndSleep() {
  const list = engine?.list() ?? [];
  const active = list.filter((t) => t.progress < 1 && t.state !== 'paused' && t.state !== 'error');
  const st = engine?.stats() ?? { dl: 0, up: 0 };
  const fmt = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB/s` : `${Math.round(n / 1024)} KB/s`);
  if (tray) tray.setToolTip(`${displayName()}\n↓ ${fmt(st.dl)}  ↑ ${fmt(st.up)}\n${active.length} downloading`);
  const want = settings.preventSleep && active.length > 0;
  if (want && sleepBlock == null) sleepBlock = powerSaveBlocker.start('prevent-app-suspension');
  if (!want && sleepBlock != null) { powerSaveBlocker.stop(sleepBlock); sleepBlock = null; }
}
function createTray() {
  if (tray || SMOKE) return;
  try {
    tray = new Tray(nativeImage.createFromPath(path.join(here, '../../assets/icon.png')).resize({ width: 16, height: 16 }));
    buildTrayMenu();
    tray.on('click', () => { if (win?.isVisible()) win.focus(); else win?.show(); });
  } catch { tray = null; }
}
function buildTrayMenu() {
  if (!tray) return;
  const all = () => (engine?.list() ?? []).map((t) => t.id);
  try {
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: `Show ${displayName()}`, click: () => { win?.show(); win?.focus(); } },
      { type: 'separator' },
      { label: 'Resume all', click: () => engine?.resume(all()) },
      { label: 'Pause all', click: () => engine?.pause(all()) },
      { label: 'Alternative speed limits', type: 'checkbox', checked: !!settings.automation?.altEnabled, click: (item) => automation?.handlers()['auto:set']({ altEnabled: item.checked }) },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]));
  } catch { /* the tray menu is optional */ }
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
// NordVPN assisted sign-in: while a machine waits for sign-in, this app catches
// the browser's nordvpn://login link and hands it to the machine.
let vpnCatchFor = null;
function deliverNordCallback(url) {
  if (!vpnCatchFor) return false;
  const id = vpnCatchFor; vpnCatchFor = null;
  machines.vpnSignInFinish(id, url).then((r) => send('engine:event', { type: 'machine-vpn', id, state: r.connected ? 'connected' : 'connecting', error: r.error }));
  try { app.removeAsDefaultProtocolClient('nordvpn'); } catch {}
  return true;
}
function handleArgv(argv) {
  const nord = argv.find((a) => typeof a === 'string' && /^nordvpn:\/\/login\?/i.test(a));
  if (nord && deliverNordCallback(nord)) { win?.show(); win?.focus(); return; }
  const magnet = findMagnetArg(argv);
  if (magnet) deliver({ kind: 'magnet', uri: magnet, parsed: parseMagnet(magnet) });
  const file = findTorrentFileArg(argv);
  if (file && fssync.existsSync(file)) deliver({ kind: 'file', path: file, name: path.basename(file) });
}
app.on('second-instance', (_e, argv) => handleArgv(argv));
app.on('open-url', (event, url) => {
  event.preventDefault();
  if (/^nordvpn:\/\/login\?/i.test(url)) { deliverNordCallback(url); return; }
  if (/^magnet:/i.test(url)) deliver({ kind: 'magnet', uri: url, parsed: parseMagnet(url) });
});
app.on('open-file', (event, file) => {
  event.preventDefault();
  deliver({ kind: 'file', path: file, name: path.basename(file) });
});

// ---------- fail safes: start-up mode, quit guard, crash log ----------
const launchHidden = startHidden(process.argv, (() => { try { return app.getLoginItemSettings(); } catch { return {}; } })());
const crashBudget = new CrashBudget();
let systemShuttingDown = false;
let quitDialogOpen = false;
function logCrash(line) {
  try { fssync.appendFileSync(path.join(app.getPath('userData'), 'crash.log'), `${new Date().toISOString()} ${line}\n`); } catch { /* best effort */ }
}
process.on('uncaughtException', (err) => logCrash(`main error: ${err?.stack || err}`));
process.on('unhandledRejection', (err) => logCrash(`main rejection: ${err?.stack || err}`));

/** Resolves true when quitting is fine: nothing running, the user agreed, or the system is shutting down. */
async function confirmQuit(source) {
  if (systemShuttingDown || SMOKE || !settings.confirmQuit) return true;
  const reasons = busyReasons(engine?.list() ?? [], machines?.machines ?? [], images ? [...images.jobs.values()] : []);
  if (!reasons.length) return true;
  if (quitDialogOpen) return false;
  quitDialogOpen = true;
  try {
    const canHide = !!tray;
    const buttons = canHide ? ['Keep running in the tray', 'Quit anyway', 'Cancel'] : ['Quit anyway', 'Cancel'];
    const { response, checkboxChecked } = await dialog.showMessageBox(win && !win.isDestroyed() && win.isVisible() ? win : undefined, {
      type: 'warning',
      title: `Quit ${displayName()}?`,
      message: source === 'close' ? 'Closing the window will quit the app.' : `Quit ${displayName()}?`,
      detail: `Still running: ${reasons.join(', ')}.\nEverything resumes the next time you open the app.`,
      buttons,
      defaultId: 0,
      cancelId: buttons.length - 1,
      checkboxLabel: 'Don\'t ask again',
    });
    const choice = buttons[response];
    if (checkboxChecked && choice !== 'Cancel') { settings.confirmQuit = false; saveSettings().catch(() => {}); }
    if (choice === 'Keep running in the tray') {
      if (!settings.minimizeToTray) { settings.minimizeToTray = true; saveSettings().catch(() => {}); }
      win?.hide();
      return false;
    }
    return choice === 'Quit anyway';
  } finally { quitDialogOpen = false; }
}

async function applyLoginItem() {
  if (SMOKE) return;
  const enabled = !!settings.startWithSystem;
  const mode = settings.startMode === 'minimized' ? 'minimized' : 'normal';
  if (process.platform === 'linux') {
    const dir = path.join(os.homedir(), '.config', 'autostart');
    const file = path.join(dir, 'material-qbittorrent.desktop');
    if (enabled) {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(file, autostartDesktopEntry({ execPath: process.execPath, mode, appImage: process.env.APPIMAGE }));
    } else await fs.rm(file, { force: true });
    return;
  }
  app.setLoginItemSettings(loginItem({ enabled, mode, execPath: process.execPath, platform: process.platform, exists: (f) => fssync.existsSync(f) }));
}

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
    title: displayName(),
    icon: path.join(here, '../../assets/icon.png'),
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.once('ready-to-show', () => {
    if (!launchHidden) return win.show();
    // Started at sign-in in "minimized" mode: stay in the tray, or sit minimized on the taskbar.
    if (!(settings.minimizeToTray && tray)) { win.showInactive(); win.minimize(); }
  });
  win.on('close', (e) => {
    if (app.isQuitting) return;
    if (settings.minimizeToTray && tray) {
      e.preventDefault();
      win.hide();
      if (!settings.trayHintShown && Notification.isSupported()) {
        new Notification({ title: `${displayName()}: still running in the tray`, body: 'Downloads keep going. Click the tray icon to open the app, or choose Quit from its menu.' }).show();
        settings.trayHintShown = true; saveSettings().catch(() => {});
      }
      return;
    }
    // Closing would quit: ask first if something would be interrupted.
    e.preventDefault();
    confirmQuit('close').then((go) => { if (go) { app.isQuitting = true; app.quit(); } });
  });
  // Fail safes: a crashed or frozen page reloads instead of leaving a blank window.
  win.webContents.on('render-process-gone', (_e, details) => {
    logCrash(`renderer gone: ${details.reason} (${details.exitCode})`);
    if (details.reason === 'clean-exit' || !settings.crashRecovery) return;
    if (crashBudget.take()) setTimeout(() => win && !win.isDestroyed() && win.reload(), 500);
    else dialog.showMessageBox(win, { type: 'error', title: 'The window keeps crashing', message: 'The window crashed several times in a minute.', detail: 'Downloads are still running in the background. Choose Reload to try again.', buttons: ['Reload', 'Leave it'] }).then(({ response }) => { if (response === 0) win.reload(); });
  });
  win.on('unresponsive', () => {
    logCrash('window unresponsive');
    dialog.showMessageBox(win, { type: 'warning', title: 'The window is not responding', message: 'The window stopped responding.', detail: 'Downloads keep running. You can wait, or reload the window.', buttons: ['Wait', 'Reload the window'], defaultId: 0, cancelId: 0 }).then(({ response }) => { if (response === 1) win.webContents.forcefullyCrashRenderer(); });
  });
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
  builtAt: BUILD.builtAt ?? process.env.MQB_BUILT_AT ?? null,
  sourceCommit: BUILD.commit ?? process.env.MQB_COMMIT ?? null,
  codeName: BUILD.codeName ?? BUILD.dimSum?.en ?? null,
  codeNameZh: BUILD.codeNameZh ?? BUILD.dimSum?.zhHant ?? null,
  shippedName: SHIPPED_NAME,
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
  let renamed = false;
  if (patch.appearance) {
    const before = displayName();
    settings.appearance = { ...settings.appearance, ...patch.appearance };
    delete patch.appearance;
    renamed = displayName() !== before;
  }
  if ('startMode' in patch && !START_MODES.includes(patch.startMode)) delete patch.startMode;
  const loginChanged = 'startWithSystem' in patch || 'startMode' in patch;
  if ('magnetHandler' in patch) {
    if (patch.magnetHandler) registerMagnetHandler();
    else app.removeAsDefaultProtocolClient('magnet');
  }
  if (patch.limits) {
    settings.limits = { ...settings.limits, ...patch.limits };
    await engine?.setLimits(settings.limits);
    if (automation) automation.appliedKey = null;
    delete patch.limits;
  }
  Object.assign(settings, patch);
  await saveSettings();
  if (loginChanged) await applyLoginItem();
  if (renamed) { if (win && !win.isDestroyed()) win.setTitle(displayName()); buildTrayMenu(); updateTrayAndSleep(); }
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
ipcMain.handle('torrents:add-magnet', async (_e, { uri, savePath, paused, category, limits }) => {
  const parsed = parseMagnet(uri);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  if (!engine) return { ok: false, error: 'The engine is not running. Open Settings > Engine.' };
  try {
    const r = await engine.addMagnet(parsed.uri, { savePath: savePath || settings.savePath, paused: paused ?? settings.addPaused, category, limits: (l => (l && (+l.dl > 0 || +l.up > 0) ? { dl: +l.dl > 0 ? Math.round(+l.dl) : -1, up: +l.up > 0 ? Math.round(+l.up) : -1 } : undefined))(limits) });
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
ipcMain.handle('torrents:move', async (_e, { ids, machine, deleteFiles } = {}) => {
  if (!engine?.move) return { ok: false, error: 'Downloads are already in download machines, or no engine is running.' };
  return engine.move(okIds(ids), { machine: String(machine || 'new'), deleteFiles: !!deleteFiles }).catch((e) => ({ ok: false, error: e.message }));
});
ipcMain.handle('torrents:pause', (_e, ids) => engine?.pause(okIds(ids)));
ipcMain.handle('torrents:resume', (_e, ids) => engine?.resume(okIds(ids)));
ipcMain.handle('torrents:remove', (_e, { ids, deleteFiles }) => engine?.remove(okIds(ids), !!deleteFiles));
ipcMain.handle('torrents:details', (_e, id) => (okIds([id]).length ? engine?.details(id) : null));
ipcMain.handle('torrents:open-folder', (_e, p) => (typeof p === 'string' ? shell.openPath(p) : null));
ipcMain.handle('shell:copy-magnet', (_e, text) => text);
// Download machines (flagship): create, list, delete, power, options, VPN details.
const MACHINE_OPTS = { mode: ['shared', 'per-download'], os: ['ubuntu', 'windows'], provider: ['multipass', 'virtualbox', 'vmware', 'hyperv', 'sandbox'] };
ipcMain.handle('machines:list', () => machines.list());
ipcMain.handle('machines:tools', () => machines.tools());
ipcMain.handle('machines:install', (_e, tool) => (['multipass', 'vagrant', 'virtualbox', 'vmwareUtility'].includes(tool) ? machines.install(tool) : { ok: false }));
ipcMain.handle('machines:create', (_e, o = {}) => machines.create({
  os: MACHINE_OPTS.os.includes(o.os) ? o.os : 'ubuntu', provider: MACHINE_OPTS.provider.includes(o.provider) ? o.provider : 'multipass',
  disposable: o.disposable !== false, nordvpn: !!o.nordvpn, purpose: 'shared', name: String(o.name || '').slice(0, 60), iso: o.provider === 'virtualbox' ? String(o.iso || '') : '',
  cpus: Math.min(16, Math.max(1, +o.cpus || 2)), memoryGb: Math.min(64, Math.max(1, +o.memoryGb || 2)), diskGb: Math.min(2000, Math.max(20, +o.diskGb || 40)),
}));
ipcMain.handle('machines:destroy', (_e, id) => machines.destroy(String(id)));
ipcMain.handle('machines:power', (_e, { id, on }) => machines.power(String(id), !!on));
ipcMain.handle('machines:set-options', async (_e, o = {}) => {
  const m = settings.machines;
  for (const k of ['mode', 'os', 'provider']) if (MACHINE_OPTS[k].includes(o[k])) m[k] = o[k];
  for (const k of ['disposable', 'nordvpn']) if (typeof o[k] === 'boolean') m[k] = o[k];
  if (o.iso === '' || images.isos().some((i) => i.id === o.iso)) m.iso = o.iso;
  if (m.provider === 'sandbox') { m.os = 'windows'; m.disposable = true; }
  if (m.provider === 'multipass') m.os = 'ubuntu';
  await saveSettings();
  // Automatic: fetch the image for the new choice in the background.
  if (m.prefetch !== false) prefetchImage();
  return publicSettings();
});
ipcMain.handle('machines:set-vpn', async (_e, o = {}) => {
  const v = settings.machineVpn;
  if (typeof o.token === 'string' && o.token) v.tokenEnc = encryptPassword(o.token.trim());
  if (typeof o.serviceUser === 'string' && o.serviceUser) v.serviceUserEnc = encryptPassword(o.serviceUser.trim());
  if (typeof o.servicePass === 'string' && o.servicePass) v.servicePassEnc = encryptPassword(o.servicePass);
  if (typeof o.country === 'string') v.country = o.country.replace(/[^A-Za-z_ ]/g, '').slice(0, 40);
  if (['app', 'openvpn'].includes(o.method)) v.method = o.method;
  if (o.clearOvpn) Object.assign(v, { ovpnEnc: '', ovpnName: '' });
  if (o.clear) Object.assign(v, { tokenEnc: '', serviceUserEnc: '', servicePassEnc: '', ovpnEnc: '', ovpnName: '' });
  await saveSettings();
  // Machines already waiting for NordVPN use the new token right away.
  if (typeof o.token === 'string' && o.token.trim()) machines.useSavedLogin().catch(() => {});
  return publicSettings();
});
// The passwords the user wants for their own download machines, saved encrypted.
ipcMain.handle('machines:set-login', async (_e, o = {}) => {
  const login = (settings.machineLogin ||= { ubuntuEnc: '', windowsEnc: '' });
  for (const os of ['ubuntu', 'windows']) {
    if (o.clear === os) login[`${os}Enc`] = '';
    if (typeof o[os] !== 'string' || !o[os]) continue;
    const problem = passwordProblem(o[os]);
    if (problem) return { ok: false, error: `${os === 'ubuntu' ? 'Ubuntu' : 'Windows'} password: ${problem}` };
    login[`${os}Enc`] = encryptPassword(o[os]);
  }
  await saveSettings();
  return { ok: true };
});
ipcMain.handle('machines:sign-in', (_e, id) => machines.signIn(String(id)));
// Saves the user's OpenVPN profile (dropped on the window, or picked in a dialog), encrypted.
ipcMain.handle('machines:vpn-file', async (_e, file) => {
  let chosen = typeof file === 'string' ? file : '';
  if (!chosen) {
    const r = await dialog.showOpenDialog(win, { title: 'Add your OpenVPN file', properties: ['openFile'], filters: [{ name: 'OpenVPN files', extensions: ['ovpn'] }] });
    if (r.canceled) return { ok: false, canceled: true };
    [chosen] = r.filePaths;
  }
  if (!/\.ovpn$/i.test(chosen)) return { ok: false, error: 'Choose a file that ends in .ovpn.' };
  const st = await fs.stat(chosen).catch(() => null);
  if (!st?.isFile() || st.size > OVPN_MAX_BYTES) return { ok: false, error: 'That file cannot be read, or it is too large for an OpenVPN file.' };
  const checked = checkOvpn(await fs.readFile(chosen, 'utf8'));
  if (!checked.ok) return checked;
  Object.assign(settings.machineVpn, { ovpnEnc: encryptPassword(checked.config), ovpnName: path.basename(chosen), method: 'openvpn' });
  await saveSettings();
  return { ok: true, name: settings.machineVpn.ovpnName };
});
ipcMain.handle('machines:vpn-signin', async (_e, id) => {
  const r = await machines.vpnSignInStart(String(id));
  if (r.ok && r.url) {
    // Catch the Continue link automatically when the official NordVPN app is not installed here.
    const taken = process.platform !== 'linux' && app.getApplicationNameForProtocol?.('nordvpn://login') && !/material/i.test(app.getApplicationNameForProtocol('nordvpn://login'));
    if (!taken) { app.setAsDefaultProtocolClient('nordvpn', ...(process.defaultApp && process.argv.length >= 2 ? [process.execPath, [path.resolve(process.argv[1])]] : [])); vpnCatchFor = String(id); }
    shell.openExternal(r.url);
    return { ok: true, autoCatch: !taken };
  }
  return r;
});
ipcMain.handle('machines:vpn-callback', (_e, { id, callback } = {}) => machines.vpnSignInFinish(String(id), String(callback || '')));
ipcMain.handle('images:list', () => images.list());
ipcMain.handle('images:download', (_e, { os, provider, iso } = {}) => (iso ? images.ensureIso(String(iso)) : provider === 'multipass' || !provider ? images.downloadUbuntu() : images.addBox(os === 'windows' ? 'windows' : 'ubuntu', ['virtualbox', 'vmware_desktop', 'hyperv'].includes(provider) ? provider : 'virtualbox')));
// Adds the user's own ISO: the file dropped on the window, or one picked in a dialog.
ipcMain.handle('images:add-iso', async (_e, file) => {
  let chosen = typeof file === 'string' ? file : '';
  if (!chosen) {
    const r = await dialog.showOpenDialog(win, { title: 'Add an ISO for download machines', properties: ['openFile'], filters: [{ name: 'Disc images', extensions: ['iso'] }] });
    if (r.canceled) return { ok: false, canceled: true };
    [chosen] = r.filePaths;
  }
  return images.addIso(chosen);
});
ipcMain.handle('images:remove', async (_e, id) => {
  const r = await images.remove(String(id));
  // The Ubuntu installer can be downloaded again, so only a removed file of the user's own clears the choice.
  if (r.ok && settings.machines.iso && !images.isos().some((i) => i.id === settings.machines.iso)) { settings.machines.iso = ''; await saveSettings(); }
  return r;
});
ipcMain.handle('images:prefetch', async (_e, on) => { settings.machines.prefetch = !!on; await saveSettings(); if (on) prefetchImage(); return { ok: true }; });
ipcMain.handle('machines:use', async () => { settings.engine = 'machines'; await saveSettings(); await startEngine(); if (settings.machines.prefetch !== false) prefetchImage(); return publicSettings(); });
function prefetchImage() { const m = settings.machines; images.ensure(m.os, m.provider, m.iso).catch(() => {}); }

// Feature modules (see src/renderer/features/README.md): main-process actions.
const featureGroups = await Promise.all(['tools', 'personal', 'safety', 'system', 'docs'].map((g) => import(`../main/features/group-${g}.mjs`).then((m) => m.default).catch(() => ({}))));
const FEATURE_HANDLERS = Object.assign({}, ...featureGroups);
ipcMain.handle('feature', async (_e, id, action, args = []) => {
  const fn = FEATURE_HANDLERS[id]?.[action];
  if (!fn) return { ok: false, error: 'Unknown feature action.' };
  try { return await fn(...(Array.isArray(args) ? args : []), { app, shell, dialog, dataDir: app.getPath('userData'), settings, send, win }); }
  catch (err) { return { ok: false, error: err.message }; }
});

// Share links: a public download page through a free Cloudflare Quick Tunnel, hosted here or in a disposable Docker server.
let shareHandlers = null;
ipcMain.handle('share', async (_e, channel, args) => {
  const fn = shareHandlers?.[channel];
  if (!fn) return { ok: false, message: 'Unknown share action.' };
  try { return await fn(args ?? {}); } catch (err) { return { ok: false, code: 'START_FAILED', message: err.message }; }
});
// Shared automation, RSS, search and torrent tools (same channels as the hosted server).
ipcMain.handle('core', async (_e, channel, args = []) => {
  const fn = automation?.handlers()[channel];
  if (!fn) return { ok: false, error: 'Unknown action.' };
  try { return await fn(...(Array.isArray(args) ? args : [])); } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('torrents:create', async (_e, opts = {}) => {
  if (!engine?.createTorrent) return { ok: false, error: 'Creating torrents needs the built-in engine.' };
  const pick = await dialog.showOpenDialog(win, { title: 'Files or folder to share', properties: [opts.folder ? 'openDirectory' : 'openFile', ...(opts.folder ? [] : ['multiSelections'])] });
  if (pick.canceled || !pick.filePaths.length) return { ok: false, canceled: true };
  try {
    const r = await engine.createTorrent(pick.filePaths, opts);
    const save = await dialog.showSaveDialog(win, { title: 'Save the .torrent file', defaultPath: `${r.name}.torrent`, filters: [{ name: 'Torrent', extensions: ['torrent'] }] });
    if (!save.canceled && save.filePath) await fs.writeFile(save.filePath, r.torrentFile);
    return { ok: true, id: r.id, magnet: r.magnet, name: r.name, savedTo: save.filePath || null };
  } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('file:save', async (_e, { name, base64, text } = {}) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: String(name || 'export') });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  await fs.writeFile(r.filePath, base64 ? Buffer.from(base64, 'base64') : String(text ?? ''));
  return { ok: true, path: r.filePath };
});
ipcMain.handle('settings:export', () => { const { qbt, ...rest } = settings; return { ...rest, qbt: { url: qbt.url, username: qbt.username } }; });
ipcMain.handle('settings:import', async (_e, data = {}) => {
  if (typeof data !== 'object' || !data) return { ok: false, error: 'That is not a settings file.' };
  const keep = settings.qbt.passwordEnc;
  const d = DEFAULTS();
  settings = { ...d, ...data, qbt: { ...d.qbt, ...(data.qbt || {}), passwordEnc: keep }, appearance: { ...d.appearance, ...(data.appearance || {}) }, limits: { ...d.limits, ...(data.limits || {}) } };
  await saveSettings();
  await startEngine();
  automation?.restartWatch();
  return { ok: true };
});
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
  images = new ImageCache({ vagrantHome: process.env.MQB_VAGRANT_HOME || path.join(app.getPath('home'), '.mqb-vagrant'), dir: path.join(app.getPath('userData'), 'images'), onEvent: (e) => send('engine:event', e) });
  await images.load();
  machines = new MachineManager({ images, dataDir: app.getPath('userData'), onEvent: (e) => send('engine:event', e), getSavePath: () => settings.savePath,
    getLogin: () => ({ ubuntu: dec(settings.machineLogin?.ubuntuEnc), windows: dec(settings.machineLogin?.windowsEnc) }),
    getVpn: () => ({ method: settings.machineVpn.method, ovpn: dec(settings.machineVpn.ovpnEnc), token: dec(settings.machineVpn.tokenEnc), serviceUser: dec(settings.machineVpn.serviceUserEnc), servicePass: dec(settings.machineVpn.servicePassEnc), country: settings.machineVpn.country }) });
  await machines.load();
  // Download the images machines will need ahead of time, so the first download starts fast.
  if (settings.machines.prefetch !== false && settings.engine === 'machines' && !SMOKE) prefetchImage();
  await startEngine();
  const { execFile } = await import('node:child_process');
  const listProcesses = () => new Promise((resolve) => {
    if (process.platform === 'win32') execFile('powershell.exe', ['-NoProfile', '-Command', 'Get-Process | ForEach-Object { if ($_.Path) { $_.Path } else { $_.ProcessName + ".exe" } }'], { windowsHide: true, maxBuffer: 8 << 20 }, (e, out) => resolve(e ? [] : out.split(/\r?\n/).filter(Boolean)));
    else execFile('ps', ['-A', '-o', 'comm='], { maxBuffer: 8 << 20 }, (e, out) => resolve(e ? [] : out.split('\n').map((x) => x.trim()).filter(Boolean)));
  });
  const getVpnOn = async () => {
    const ifs = Object.keys(os.networkInterfaces()).map((n) => n.toLowerCase());
    if (ifs.some((n) => n.includes('nordlynx') || n.includes('nordvpn') || n === 'nordtun')) return true;
    if (settings.engine === 'machines' && machines?.machines.some((m) => m.nordvpn && m.vpnState === 'connected')) return true;
    return false;
  };
  automation = new Automation({ listProcesses, getVpnOn, encrypt: encryptPassword, decrypt: dec, getRotator: (key) => (key !== 'local' && machines?.get(key)?.nordvpn ? () => machines.rotateVpn(key, { sameCountry: settings.automation?.vpnRotation?.sameCountry !== false }) : null), getEngine: () => engine, getSettings: () => settings, saveSettings, dataDir: app.getPath('userData'), onEvent: (e) => send('engine:event', e) });
  await automation.start();
  if (!SMOKE) shareHandlers = createShareHandlers({ dialog, shell, app, dataDir: app.getPath('userData'), send, getEngine: () => engine });
  createTray();
  if (launchHidden && !tray && win && !win.isVisible()) { win.showInactive(); win.minimize(); }
  setInterval(updateTrayAndSleep, 2000);
  // The system is shutting down or signing out: save and quit without asking.
  for (const ev of ['shutdown']) powerMonitor.on(ev, () => { systemShuttingDown = true; });
  app.on('session-end', () => { systemShuttingDown = true; });
  if (settings.startWithSystem) applyLoginItem().catch(() => {}); // keep the start-up entry pointing at this install
  handleArgv(process.argv);
  if (process.env.MQB_SMOKE_MAGNET) deliver({ kind: 'magnet', uri: process.env.MQB_SMOKE_MAGNET, parsed: parseMagnet(process.env.MQB_SMOKE_MAGNET) });
});
let quitConfirmed = false;
app.on('before-quit', (e) => {
  if (!quitConfirmed && !app.isQuitting) {
    // Quit from the tray menu, the keyboard or the dock: check before interrupting downloads.
    e.preventDefault();
    confirmQuit('quit').then((go) => { if (go) { quitConfirmed = true; app.isQuitting = true; app.quit(); } });
    return;
  }
  app.isQuitting = true; automation?.stop(); machines?.stop();
});
app.on('window-all-closed', async () => {
  await engine?.stop().catch(() => {});
  app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
