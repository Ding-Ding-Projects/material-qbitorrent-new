// Minecraft Java servers: create from Mojang's official manifest, edit settings, run with Java.
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { parseProperties, serializeProperties, sanitizeProperties } from './properties.mjs';

export const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
export const EULA_URL = 'https://aka.ms/MinecraftEULA';
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,39}$/;
const defaultAllow = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)(mojang\.com|minecraft\.net)$/.test(x.hostname); } catch { return false; } };

export const validServerName = (n) => typeof n === 'string' && NAME_RE.test(n) && !/\.$/.test(n);

/** Reads the Java major version out of `java -version` output. */
export function parseJavaMajor(text) {
  const m = /version "(\d+)(?:\.(\d+))?/.exec(String(text));
  if (!m) return null;
  return m[1] === '1' ? Number(m[2]) : Number(m[1]);
}

export function createMinecraftHost({ dataDir, send = () => {}, fetchImpl = fetch, manifestUrl = MANIFEST_URL, allow = defaultAllow, javaCmd = 'java', spawnImpl = spawn } = {}) {
  const root = path.join(dataDir, 'minecraft');
  const procs = new Map(); // name -> { child, lines }
  const dir = (name) => path.join(root, name);
  const getJson = async (url) => {
    if (!allow(url)) throw new Error('Refusing to download from an address that is not an official Mojang host.');
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`Mojang answered ${res.status}`);
    return res.json();
  };
  let manifestCache = null;
  const manifest = async () => { if (manifestCache && Date.now() - manifestCache.at < 600000) return manifestCache.data; const data = await getJson(manifestUrl); manifestCache = { at: Date.now(), data }; return data; };
  const readMeta = async (name) => { try { return JSON.parse(await fs.readFile(path.join(dir(name), 'meta.json'), 'utf8')); } catch { return null; } };
  const eulaAccepted = async (name) => { try { return /^eula=true$/m.test(await fs.readFile(path.join(dir(name), 'eula.txt'), 'utf8')); } catch { return false; } };
  const emit = (name, extra) => send('engine:event', { type: 'minecraft-state', name, ...extra });

  async function java() {
    return new Promise((resolve) => {
      execFile(javaCmd, ['-version'], { timeout: 8000, windowsHide: true }, (err, stdout, stderr) => {
        const text = `${stderr}${stdout}`; const major = parseJavaMajor(text);
        resolve(err && major == null ? { ok: true, found: false } : { ok: true, found: true, major, text: text.split('\n')[0].trim() });
      });
    });
  }

  async function versions({ snapshots = false } = {}) {
    const m = await manifest();
    return { ok: true, latest: m.latest, versions: m.versions.filter((v) => snapshots || v.type === 'release').slice(0, 400).map((v) => ({ id: v.id, type: v.type, releaseTime: v.releaseTime })) };
  }

  async function download(url, file, expectSha1, expectSize, name) {
    if (!allow(url)) throw new Error('Refusing to download from an address that is not an official Mojang host.');
    const res = await fetchImpl(url);
    if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
    const total = Number(res.headers.get('content-length')) || expectSize || 0;
    const hash = crypto.createHash('sha1'); let got = 0; let last = 0;
    const out = createWriteStream(file);
    try {
      for await (const chunk of res.body) {
        hash.update(chunk); got += chunk.length;
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        if (Date.now() - last > 250) { last = Date.now(); send('engine:event', { type: 'minecraft-download', name, got, total }); }
      }
    } finally { await new Promise((r) => out.end(r)); }
    send('engine:event', { type: 'minecraft-download', name, got, total, done: true });
    if (expectSize && got !== expectSize) throw new Error('The downloaded file has the wrong size.');
    if (hash.digest('hex') !== String(expectSha1).toLowerCase()) throw new Error('The downloaded file failed its SHA-1 check, so it was not kept.');
  }

  async function create({ name, version, eula = false, properties = {} }) {
    if (!validServerName(name)) return { ok: false, error: 'Use a name of up to 40 letters, digits, spaces, dot, dash or underscore.' };
    const target = dir(name);
    if (await fs.stat(target).then(() => true, () => false)) return { ok: false, error: 'A server with that name already exists.' };
    const m = await manifest();
    const entry = m.versions.find((v) => v.id === version);
    if (!entry) return { ok: false, error: 'That version is not in the official list.' };
    const vj = await getJson(entry.url);
    const dl = vj.downloads?.server;
    if (!dl?.url) return { ok: false, error: 'This version has no server download.' };
    const { values, errors } = sanitizeProperties(properties);
    if (errors.length) return { ok: false, error: errors.join(' ') };
    await fs.mkdir(target, { recursive: true });
    try {
      await download(dl.url, path.join(target, 'server.jar'), dl.sha1, dl.size, name);
      await fs.writeFile(path.join(target, 'meta.json'), JSON.stringify({ name, version, javaMajor: vj.javaVersion?.majorVersion ?? null, created: new Date().toISOString() }, null, 2));
      await fs.writeFile(path.join(target, 'server.properties'), serializeProperties({ 'server-port': '25565', ...values }, '# Minecraft server properties\n'));
      if (eula === true) await fs.writeFile(path.join(target, 'eula.txt'), `# Accepted in the app (${EULA_URL})\neula=true\n`);
    } catch (e) { await fs.rm(target, { recursive: true, force: true }); return { ok: false, error: e.message }; }
    return { ok: true, name };
  }

  async function list() {
    let names = [];
    try { names = await fs.readdir(root, { withFileTypes: true }); } catch { return { ok: true, servers: [] }; }
    const servers = [];
    for (const d of names) {
      if (!d.isDirectory()) continue;
      const meta = await readMeta(d.name); if (!meta) continue;
      let props = {}; try { props = parseProperties(await fs.readFile(path.join(dir(d.name), 'server.properties'), 'utf8')); } catch { /* not generated yet */ }
      servers.push({ name: d.name, version: meta.version, javaMajor: meta.javaMajor, eula: await eulaAccepted(d.name), running: procs.has(d.name), properties: props, folder: dir(d.name), log: (procs.get(d.name)?.lines || []).slice(-200) });
    }
    return { ok: true, servers };
  }

  async function setProperties(name, patch) {
    if (!validServerName(name) || !(await readMeta(name))) return { ok: false, error: 'Unknown server.' };
    const { values, errors } = sanitizeProperties(patch || {});
    if (errors.length) return { ok: false, error: errors.join(' ') };
    const file = path.join(dir(name), 'server.properties');
    let text = ''; try { text = await fs.readFile(file, 'utf8'); } catch { /* new file */ }
    await fs.writeFile(file, serializeProperties({ ...parseProperties(text), ...values }, text));
    return { ok: true, restartNeeded: procs.has(name) };
  }

  async function setEula(name, accepted) {
    if (!validServerName(name) || !(await readMeta(name))) return { ok: false, error: 'Unknown server.' };
    if (accepted !== true) { await fs.rm(path.join(dir(name), 'eula.txt'), { force: true }); return { ok: true }; }
    await fs.writeFile(path.join(dir(name), 'eula.txt'), `# Accepted in the app (${EULA_URL})\neula=true\n`);
    return { ok: true };
  }

  async function start(name, { memoryMB = 2048 } = {}) {
    const meta = validServerName(name) ? await readMeta(name) : null;
    if (!meta) return { ok: false, error: 'Unknown server.' };
    if (procs.has(name)) return { ok: true };
    if (!(await eulaAccepted(name))) return { ok: false, error: 'Accept the Minecraft EULA first.' };
    const j = await java();
    if (!j.found) return { ok: false, error: `Java was not found.${meta.javaMajor ? ` This version needs Java ${meta.javaMajor} or newer.` : ''}` };
    if (meta.javaMajor && j.major && j.major < meta.javaMajor) return { ok: false, error: `This version needs Java ${meta.javaMajor}, but Java ${j.major} was found.` };
    const mem = Math.max(512, Math.min(65536, Number(memoryMB) || 2048));
    const child = spawnImpl(javaCmd, [`-Xmx${mem}M`, '-jar', 'server.jar', 'nogui'], { cwd: dir(name), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const rec = { child, lines: [] }; procs.set(name, rec);
    const feed = (c) => { for (const line of String(c).split(/\r?\n/)) { if (!line) continue; rec.lines.push(line); if (rec.lines.length > 500) rec.lines.shift(); send('engine:event', { type: 'minecraft-log', name, line }); } };
    child.stdout.on('data', feed); child.stderr.on('data', feed);
    child.stdin.on('error', () => {});
    child.on('error', (e) => { procs.delete(name); emit(name, { running: false, error: e.message }); });
    child.on('exit', (code) => { procs.delete(name); emit(name, { running: false, code }); });
    emit(name, { running: true });
    return { ok: true };
  }

  async function stop(name) {
    const rec = procs.get(name); if (!rec) return { ok: true };
    try { rec.child.stdin.write('stop\n'); } catch { /* closed */ }
    setTimeout(() => { if (procs.get(name) === rec) rec.child.kill(); }, 30000).unref?.();
    return { ok: true };
  }

  function command(name, text) {
    const rec = procs.get(name);
    if (!rec) return { ok: false, error: 'The server is not running.' };
    const line = String(text ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 1000);
    if (!line) return { ok: false, error: 'Type a command first.' };
    rec.child.stdin.write(`${line}\n`);
    return { ok: true };
  }

  function lan(port = 25565) {
    const out = [];
    for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(`${a.address}:${port}`);
    return { ok: true, addresses: out };
  }

  return { java, versions, create, list, setProperties, setEula, start, stop, command, lan, root, shutdown: () => { for (const r of procs.values()) { try { r.child.kill(); } catch { /* gone */ } } } };
}

let host;
const h = (ctx) => (host ||= createMinecraftHost({ dataDir: ctx.dataDir, send: ctx.send }));
const guard = (fn) => async (a, ctx) => { try { return await fn(h(ctx), a || {}, ctx); } catch (e) { return { ok: false, error: e.message }; } };
export function minecraftHandlers() {
  return {
    java: guard((m) => m.java()),
    versions: guard((m, a) => m.versions(a)),
    create: guard((m, a) => m.create(a)),
    list: guard((m) => m.list()),
    setProperties: guard((m, a) => m.setProperties(a.name, a.patch)),
    setEula: guard((m, a) => m.setEula(a.name, a.accepted)),
    start: guard((m, a) => m.start(a.name, a)),
    stop: guard((m, a) => m.stop(a.name)),
    command: guard((m, a) => m.command(a.name, a.text)),
    lan: guard((m, a) => m.lan(Number(a.port) || 25565)),
    openFolder: guard(async (m, a, ctx) => { await ctx.shell.openPath(path.join(m.root, String(a.name))); return { ok: true }; }),
    openEula: guard(async (_m, _a, ctx) => { await ctx.shell.openExternal(EULA_URL); return { ok: true }; }),
  };
}
