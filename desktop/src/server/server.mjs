// Material qBittorrent hosted server: the same window and engines served to a
// browser over the LAN, with owner sign-in and an FTP server for harvesting
// finished downloads. Used by the Docker image and the appliance image.
import http from 'node:http';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { BuiltinEngine } from '../main/engines/builtin.mjs';
import { QbittorrentEngine, testQbittorrent } from '../main/engines/qbittorrent.mjs';
import { parseMagnet } from '../shared/magnet.js';
import { FtpHarvest } from './ftp.mjs';
import { Automation } from '../core/automation.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '..');
const PKG = JSON.parse(fssync.readFileSync(path.join(SRC, '..', 'package.json'), 'utf8'));
const PORT = +(process.env.MQB_PORT || 8080);
const HOST = process.env.MQB_HOST || '0.0.0.0';
const DATA = process.env.MQB_DATA || path.join(os.homedir(), '.material-qbittorrent');
const DOWNLOADS = process.env.MQB_DOWNLOADS || path.join(DATA, 'downloads');
const SETTINGS_FILE = path.join(DATA, 'settings.json');
const ACCOUNT_FILE = path.join(DATA, 'owner.json');

const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---------- settings ----------
const DEFAULTS = () => ({
  firstRunDone: false, engine: 'builtin', savePath: DOWNLOADS,
  qbt: { url: 'http://127.0.0.1:8081', username: 'admin', passwordEnc: '' },
  limits: { dl: -1, up: -1 },
  appearance: { accent: '#7C5CFF', theme: 'dark', motion: 'system', density: 'comfortable' },
  addPaused: false, notifications: true,
  ftp: { enabled: process.env.MQB_FTP !== '0', readOnly: true, port: +(process.env.MQB_FTP_PORT || 2121), pasvMin: +(process.env.MQB_FTP_PASV_MIN || 30000), pasvMax: +(process.env.MQB_FTP_PASV_MAX || 30009) },
});
let settings;
async function loadSettings() {
  try {
    const raw = JSON.parse(await fs.readFile(SETTINGS_FILE, 'utf8'));
    const d = DEFAULTS();
    settings = { ...d, ...raw, qbt: { ...d.qbt, ...raw.qbt }, appearance: { ...d.appearance, ...raw.appearance }, limits: { ...d.limits, ...raw.limits }, ftp: { ...d.ftp, ...raw.ftp } };
  } catch { settings = DEFAULTS(); }
}
const saveSettings = () => fs.writeFile(SETTINGS_FILE, JSON.stringify(settings, null, 2));
// Secrets at rest: AES-256-GCM with a key file only this server reads.
let secretKey;
async function key() {
  if (secretKey) return secretKey;
  const f = path.join(DATA, '.secret-key');
  try { secretKey = await fs.readFile(f); } catch { secretKey = crypto.randomBytes(32); await fs.writeFile(f, secretKey, { mode: 0o600 }); }
  return secretKey;
}
async function encrypt(text) {
  if (!text) return '';
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', await key(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
async function decrypt(b64) {
  if (!b64) return '';
  try {
    const buf = Buffer.from(b64, 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', await key(), buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
  } catch { return ''; }
}

// ---------- owner account (first account created becomes the owner) ----------
let owner = null;
const sessions = new Map(); // token -> expiry
async function loadOwner() { try { owner = JSON.parse(await fs.readFile(ACCOUNT_FILE, 'utf8')); } catch { owner = null; } }
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}
function checkPassword(username, password) {
  if (!owner || typeof username !== 'string' || typeof password !== 'string') return false;
  if (username !== owner.username) return false;
  const { hash } = hashPassword(password, owner.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(owner.hash, 'hex'));
}
function newSession() { const t = crypto.randomBytes(32).toString('hex'); sessions.set(t, Date.now() + 7 * 864e5); return t; }
function authed(req) {
  const t = /(?:^|;\s*)mqb_session=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
  const exp = t && sessions.get(t);
  if (!exp || exp < Date.now()) return false;
  return true;
}
const loginAttempts = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (loginAttempts.get(ip) || []).filter((t) => now - t < 60_000);
  list.push(now);
  loginAttempts.set(ip, list);
  return list.length > 10;
}

// ---------- engine ----------
let engine = null;
let engineInfo = { name: 'Starting', version: '' };
const clients = new Set(); // SSE responses
function broadcast(event, payload) {
  for (const res of clients) res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}
async function startEngine() {
  if (engine) await engine.stop().catch(() => {});
  engine = null;
  try {
    engine = settings.engine === 'qbittorrent'
      ? new QbittorrentEngine({ url: settings.qbt.url, username: settings.qbt.username, password: await decrypt(settings.qbt.passwordEnc), onEvent: (e) => broadcast('engine:event', e) })
      : new BuiltinEngine({ dataDir: DATA, defaultSavePath: settings.savePath, onEvent: (e) => broadcast('engine:event', e) });
    engineInfo = await engine.start();
    await engine.setLimits(settings.limits);
    broadcast('engine:status', { ok: true, kind: engine.kind, ...engineInfo });
  } catch (err) {
    engineInfo = { name: engine?.label ?? 'Engine', version: '', error: err.message };
    broadcast('engine:status', { ok: false, kind: settings.engine, ...engineInfo });
    engine = null;
  }
}

// ---------- FTP ----------
const ftp = new FtpHarvest({ root: () => settings.savePath, check: checkPassword, log });
let seenHost = null; // the LAN address the browser used to reach us
function lanAddress() {
  if (settings?.ftp?.publicHost) return settings.ftp.publicHost;
  if (process.env.MQB_PUBLIC_HOST) return process.env.MQB_PUBLIC_HOST;
  if (seenHost) return seenHost;
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return '127.0.0.1';
}
async function applyFtp() {
  await ftp.stop();
  if (settings.ftp.enabled && owner) await ftp.start({ ...settings.ftp, publicHost: lanAddress() }).catch((e) => log('ftp failed', e.message));
}
const ftpStatus = () => ({ ...settings.ftp, detectedHost: seenHost || process.env.MQB_PUBLIC_HOST || null, running: ftp.running, url: `ftp://${lanAddress()}:${settings.ftp.port}/`, pasvRange: `${settings.ftp.pasvMin}-${settings.ftp.pasvMax}`, error: ftp.error });

// ---------- NordVPN (hosted forms only) ----------
const VPN_ON = process.env.MQB_VPN === '1';
const VPN_AGENT = process.env.MQB_VPN_AGENT || 'http://127.0.0.1:8090';
let vpnState = { available: VPN_ON, connected: false, state: VPN_ON ? 'Checking' : 'Not installed' };
const autoPaused = new Set();
async function vpnCall(pathname, body) {
  if (!VPN_ON) return { ok: false, error: 'NordVPN is only included when started with the VPN option (host.bat --vpn).' };
  try {
    const res = await fetch(VPN_AGENT + pathname, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    return await res.json();
  } catch (e) {
    return { ok: false, error: 'The VPN container is not answering.' };
  }
}
async function vpnTick() {
  const st = await vpnCall('/status');
  const was = vpnState.connected;
  vpnState = { available: true, ...st, connected: !!st.connected, state: st.state || (st.ok === false ? 'Unavailable' : 'Unknown') };
  if (settings.vpn?.appKillSwitch !== false && engine) {
    if (!vpnState.connected) {
      const active = engine.list().filter((t) => t.state !== 'paused' && t.state !== 'completed').map((t) => t.id);
      if (active.length) {
        await engine.pause(active);
        active.forEach((id) => autoPaused.add(id));
        broadcast('engine:event', { type: 'vpn-killswitch', paused: active.length, message: 'VPN is down. Torrents are paused until it reconnects.' });
      }
    } else if (autoPaused.size) {
      const ids = [...autoPaused];
      autoPaused.clear();
      await engine.resume(ids);
      broadcast('engine:event', { type: 'vpn-restored', resumed: ids.length, message: 'VPN is back. Paused torrents resumed.' });
    }
  }
  if (was !== vpnState.connected) broadcast('engine:event', { type: 'vpn', connected: vpnState.connected, state: vpnState.state });
}

// ---------- API handlers (same channel names as the desktop app) ----------
const okIds = (ids) => (Array.isArray(ids) ? ids.filter((x) => typeof x === 'string' && /^[a-f0-9]{40,64}$/i.test(x)) : []);
function publicSettings() {
  const { qbt, ...rest } = settings;
  return { ...rest, qbt: { url: qbt.url, username: qbt.username, hasPassword: !!qbt.passwordEnc }, isMagnetHandler: false };
}
const handlers = {
  'app:info': () => ({ version: PKG.version, electron: null, platform: 'web', builtAt: process.env.MQB_BUILT_AT ?? null, sourceCommit: process.env.MQB_COMMIT ?? null, engine: { kind: engine?.kind ?? settings.engine, ...engineInfo, ok: !!engine }, hosted: true }),
  'renderer:ready': () => [],
  'settings:get': () => publicSettings(),
  'settings:set': async (patch = {}) => {
    const restart = ('engine' in patch && patch.engine !== settings.engine) || 'qbt' in patch || 'savePath' in patch;
    if (patch.qbt) { const { password, ...r } = patch.qbt; settings.qbt = { ...settings.qbt, ...r }; if (password) settings.qbt.passwordEnc = await encrypt(password); delete patch.qbt; }
    if (patch.appearance) { settings.appearance = { ...settings.appearance, ...patch.appearance }; delete patch.appearance; }
    if (patch.limits) { settings.limits = { ...settings.limits, ...patch.limits }; await engine?.setLimits(settings.limits); automation.appliedKey = null; delete patch.limits; }
    delete patch.ftp; delete patch.magnetHandler;
    if ('savePath' in patch) patch.savePath = String(patch.savePath || DOWNLOADS);
    Object.assign(settings, patch);
    await saveSettings();
    if (restart) { await startEngine(); await applyFtp(); }
    return publicSettings();
  },
  'magnet:parse': (uri) => parseMagnet(uri),
  'engine:test-qbt': async (o = {}) => { try { return await testQbittorrent({ url: o.url, username: o.username, password: o.password || (await decrypt(settings.qbt.passwordEnc)) }); } catch (e) { return { ok: false, error: e.message }; } },
  'engine:restart': () => startEngine(),
  'torrents:list': () => ({ torrents: engine?.list() ?? [], stats: engine?.stats() ?? { dl: 0, up: 0, dhtNodes: 0 }, engine: { ok: !!engine, kind: engine?.kind ?? settings.engine, ...engineInfo } }),
  'torrents:add-magnet': async ({ uri, savePath, paused, category, limits } = {}) => {
    const p = parseMagnet(uri);
    if (!p.ok) return { ok: false, error: p.error };
    if (!engine) return { ok: false, error: 'The engine is not running.' };
    try { return { ok: true, ...(await engine.addMagnet(p.uri, { savePath: savePath || settings.savePath, paused: paused ?? settings.addPaused, category, limits: (l => (l && (+l.dl > 0 || +l.up > 0) ? { dl: +l.dl > 0 ? Math.round(+l.dl) : -1, up: +l.up > 0 ? Math.round(+l.up) : -1 } : undefined))(limits) })) }; }
    catch (e) { return { ok: false, error: e.message }; }
  },
  'torrents:pause': (ids) => engine?.pause(okIds(ids)),
  'torrents:resume': (ids) => engine?.resume(okIds(ids)),
  'torrents:remove': ({ ids, deleteFiles } = {}) => engine?.remove(okIds(ids), !!deleteFiles),
  'torrents:details': (id) => (okIds([id]).length ? engine?.details(id) : null),
  'ftp:status': () => ftpStatus(),
  'vpn:status': () => ({ ...vpnState, appKillSwitch: settings.vpn?.appKillSwitch !== false, autoPaused: autoPaused.size }),
  'vpn:login-url': () => vpnCall('/login/url', {}),
  'vpn:login-callback': (o = {}) => vpnCall('/login/callback', { callback: String(o.callback || '') }),
  'vpn:login-token': (o = {}) => vpnCall('/login/token', { token: String(o.token || '') }),
  'vpn:logout': () => vpnCall('/logout', {}),
  'vpn:connect': (o = {}) => vpnCall('/connect', { target: o.target || [], group: o.group || '' }).then(async (r) => { await vpnTick(); return r; }),
  'vpn:disconnect': () => vpnCall('/disconnect', {}).then(async (r) => { await vpnTick(); return r; }),
  'vpn:set': (o = {}) => vpnCall('/set', { key: String(o.key || ''), value: String(o.value ?? '') }),
  'vpn:allowlist': (o = {}) => vpnCall('/allowlist', { subnet: String(o.subnet || ''), remove: !!o.remove }),
  'vpn:countries': () => vpnCall('/countries', {}),
  'vpn:allowlist-port': (o = {}) => vpnCall('/allowlist-port', { port: +o.port, protocol: String(o.protocol || ''), remove: !!o.remove }),
  'vpn:defaults': () => vpnCall('/defaults', {}),
  'vpn:meshnet-peers': () => vpnCall('/meshnet/peers', {}),
  'vpn:cities': (o = {}) => vpnCall('/cities', { country: String(o.country || '') }),
  'vpn:groups': () => vpnCall('/groups', {}),
  'vpn:app-killswitch': async (on) => { settings.vpn = { ...(settings.vpn || {}), appKillSwitch: !!on }; await saveSettings(); return { ok: true }; },
  'ftp:set': async (patch = {}) => {
    for (const k of ['enabled', 'readOnly']) if (typeof patch[k] === 'boolean') settings.ftp[k] = patch[k];
    if (typeof patch.publicHost === 'string') settings.ftp.publicHost = /^[A-Za-z0-9.-]{0,253}$/.test(patch.publicHost) ? patch.publicHost : settings.ftp.publicHost;
    if (Number.isInteger(patch.port) && patch.port > 1023 && patch.port < 65536) settings.ftp.port = patch.port;
    await saveSettings();
    await applyFtp();
    return ftpStatus();
  },
};

const encSync = (text) => { if (!text || !secretKey) return ''; const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', secretKey, iv); const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64'); };
const decSync = (b64) => { try { const buf = Buffer.from(b64, 'base64'); const d = crypto.createDecipheriv('aes-256-gcm', secretKey, buf.subarray(0, 12)); d.setAuthTag(buf.subarray(12, 28)); return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8'); } catch { return ''; } };
const automation = new Automation({ encrypt: encSync, decrypt: decSync, getVpnOn: async () => (VPN_ON ? !!vpnState.connected : null), getRotator: (key) => (VPN_ON && key === 'local' ? () => vpnCall('/rotate', { sameCountry: settings.automation?.vpnRotation?.sameCountry !== false }) : null), getEngine: () => engine, getSettings: () => settings, saveSettings: () => saveSettings(), dataDir: DATA, onEvent: (e) => broadcast('engine:event', e) });
Object.assign(handlers, automation.handlers(), {
  'settings:export': () => { const { qbt, ...rest } = settings; return { ...rest, qbt: { url: qbt.url, username: qbt.username } }; },
  'settings:import': async (data = {}) => {
    if (typeof data !== 'object' || !data) return { ok: false, error: 'That is not a settings file.' };
    const keep = settings.qbt.passwordEnc; const ftpKeep = settings.ftp; const d = DEFAULTS();
    settings = { ...d, ...data, qbt: { ...d.qbt, ...(data.qbt || {}), passwordEnc: keep }, ftp: ftpKeep, appearance: { ...d.appearance, ...(data.appearance || {}) }, limits: { ...d.limits, ...(data.limits || {}) } };
    await saveSettings(); await startEngine(); automation.restartWatch();
    return { ok: true };
  },
  'torrents:create-from-path': async ({ relPath, name, comment, trackers, isPrivate } = {}) => {
    if (!engine?.createTorrent) return { ok: false, error: 'Creating torrents needs the built-in engine.' };
    const base = path.resolve(settings.savePath);
    const full = path.resolve(base, String(relPath || ''));
    if (full !== base && !full.startsWith(base + path.sep)) return { ok: false, error: 'Pick something inside the download folder.' };
    if (!fssync.existsSync(full)) return { ok: false, error: 'That file or folder does not exist in the download folder.' };
    try { const r = await engine.createTorrent([full], { name, comment, trackers: (trackers || []).filter(Boolean), isPrivate }); return { ok: true, id: r.id, magnet: r.magnet, name: r.name, base64: r.torrentFile.toString('base64') }; }
    catch (e) { return { ok: false, error: e.message }; }
  },
});

// ---------- HTTP ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const SECURITY = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' };
function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SECURITY });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
async function readBody(req, limit = 10 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw new Error('Request too large'); chunks.push(c); }
  return Buffer.concat(chunks);
}
async function serveStatic(res, urlPath) {
  let rel = decodeURIComponent(urlPath);
  if (rel === '/' || rel === '') rel = '/index.html';
  const base = rel.startsWith('/shared/') ? SRC : path.join(SRC, 'renderer');
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) return send(res, 404, 'Not found', 'text/plain');
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', ...SECURITY });
    res.end(data);
  } catch { send(res, 404, 'Not found', 'text/plain'); }
}
const cookie = (t, maxAge) => `mqb_session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const hostName = String(req.headers.host || '').replace(/:\d+$/, '');
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(hostName) && !hostName.startsWith('127.') && hostName !== seenHost) {
    const first = !seenHost;
    seenHost = hostName;
    if (first && ftp.running && !settings.ftp.publicHost && !process.env.MQB_PUBLIC_HOST) applyFtp();
  }
  try {
    if (p === '/healthz') return send(res, 200, { ok: true, engine: !!engine, ftp: ftp.running, version: PKG.version });
    if (p === '/api/auth/state') return send(res, 200, { hasOwner: !!owner, signedIn: authed(req) });
    if (p === '/api/auth/setup' && req.method === 'POST') {
      if (owner) return send(res, 409, { error: 'An owner account already exists.' });
      const { username, password } = JSON.parse((await readBody(req, 4096)).toString() || '{}');
      if (!/^[A-Za-z0-9._-]{3,32}$/.test(username || '')) return send(res, 400, { error: 'Use 3 to 32 letters, digits, dots, dashes or underscores.' });
      if (typeof password !== 'string' || password.length < 10) return send(res, 400, { error: 'Use a password of at least 10 characters.' });
      // Re-check after the body arrives and create the file exclusively, so two parallel first
      // sign-ups can never both become the owner.
      if (owner) return send(res, 409, { error: 'An owner account already exists.' });
      const candidate = { username, ...hashPassword(password), createdAt: new Date().toISOString() };
      try { await fs.writeFile(ACCOUNT_FILE, JSON.stringify(candidate), { mode: 0o600, flag: 'wx' }); }
      catch (err) { if (err.code === 'EEXIST') return send(res, 409, { error: 'An owner account already exists.' }); throw err; }
      if (owner) return send(res, 409, { error: 'An owner account already exists.' });
      owner = candidate;
      log('owner account created');
      await applyFtp();
      res.setHeader('Set-Cookie', cookie(newSession(), 7 * 86400));
      return send(res, 200, { ok: true });
    }
    if (p === '/api/auth/login' && req.method === 'POST') {
      if (rateLimited(req.socket.remoteAddress)) return send(res, 429, { error: 'Too many attempts. Wait a minute.' });
      const { username, password } = JSON.parse((await readBody(req, 4096)).toString() || '{}');
      if (!checkPassword(username, password)) return send(res, 401, { error: 'Wrong username or password.' });
      res.setHeader('Set-Cookie', cookie(newSession(), 7 * 86400));
      return send(res, 200, { ok: true });
    }
    if (p === '/api/logout' && req.method === 'POST') {
      const t = /mqb_session=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
      if (t) sessions.delete(t);
      res.setHeader('Set-Cookie', cookie('', 0));
      return send(res, 200, { ok: true });
    }
    const open = ['/login.html', '/login.js', '/styles.css', '/fonts.css'].includes(p) || p.startsWith('/fonts/') || p.startsWith('/shared/');
    if (!authed(req)) {
      if (p.startsWith('/api/')) return send(res, 401, { error: 'Sign in first.' });
      if (!open) { res.writeHead(302, { Location: '/login.html' }); return res.end(); }
      return serveStatic(res, p);
    }
    if (p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', ...SECURITY });
      res.write(': connected\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (p === '/api/upload' && req.method === 'POST') {
      if (!engine) return send(res, 200, { ok: false, error: 'The engine is not running.' });
      const buf = await readBody(req);
      try { return send(res, 200, { ok: true, ...(await engine.addTorrentFile(buf, { savePath: url.searchParams.get('savePath') || settings.savePath, paused: url.searchParams.get('paused') === '1' })) }); }
      catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    const m = /^\/api\/call\/([a-z:-]+)$/.exec(p);
    if (m && req.method === 'POST') {
      const fn = handlers[m[1]];
      if (!fn) return send(res, 404, { __error: 'Unknown call' });
      if (req.headers['content-type'] !== 'application/json') return send(res, 415, { __error: 'JSON only' });
      const { args = [] } = JSON.parse((await readBody(req, 1024 * 1024)).toString() || '{}');
      const out = await fn(...(Array.isArray(args) ? args : []));
      return send(res, 200, out ?? null);
    }
    return serveStatic(res, p);
  } catch (err) {
    log('request failed', p, err.message);
    return send(res, 500, { __error: err.message });
  }
});

async function main() {
  await fs.mkdir(DATA, { recursive: true });
  await loadSettings();
  await fs.mkdir(settings.savePath, { recursive: true });
  await loadOwner();
  await startEngine();
  await applyFtp();
  await key();
  await automation.start();
  if (VPN_ON) { await vpnTick().catch(() => {}); setInterval(() => vpnTick().catch(() => {}), 5000); }
  server.listen(PORT, HOST, () => log(`Material qBittorrent ${PKG.version} web UI on http://${lanAddress()}:${PORT}/ (bound ${HOST}), FTP ${ftp.running ? `ftp://${lanAddress()}:${settings.ftp.port}/` : owner ? 'off' : 'starts after the owner account is created'}`));
}
const shutdown = async () => { automation.stop(); await ftp.stop(); await engine?.stop().catch(() => {}); process.exit(0); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
main();
