// Runs extensions as child Node processes and talks newline-delimited JSON over stdio.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateManifest, permissionDiff, filterEvent, filterOutgoing, encodeMessage, LineDecoder, RESPONSE_TIMEOUT_MS, MAX_MESSAGE_BYTES, PERMISSIONS } from './extension-core.mjs';

const SAMPLES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sample-extensions');

export function createExtensionHost({ dataDir, send = () => {}, execPath = process.execPath, timeoutMs = RESPONSE_TIMEOUT_MS, maxBytes = MAX_MESSAGE_BYTES, samplesDir = SAMPLES } = {}) {
  const root = path.join(dataDir, 'extensions');
  const stateFile = path.join(root, 'state.json');
  const running = new Map(); // id -> { child, pending: Map, seq, logs, error }
  const logs = new Map();

  const readState = async () => { try { return JSON.parse(await fs.readFile(stateFile, 'utf8')); } catch { return {}; } };
  const writeState = async (s) => { await fs.mkdir(root, { recursive: true }); await fs.writeFile(stateFile, JSON.stringify(s, null, 2)); };
  const addLog = (id, line) => { const a = logs.get(id) || []; a.push(`${new Date().toISOString()} ${line}`); if (a.length > 100) a.shift(); logs.set(id, a); };

  async function scan() {
    const out = [];
    let names = [];
    try { names = await fs.readdir(root, { withFileTypes: true }); } catch { return out; }
    for (const d of names) {
      if (!d.isDirectory()) continue;
      try {
        const raw = JSON.parse(await fs.readFile(path.join(root, d.name, 'manifest.json'), 'utf8'));
        const v = validateManifest(raw, d.name);
        out.push(v.ok ? { folder: d.name, ...v.manifest } : { folder: d.name, id: d.name, name: d.name, invalid: true, errors: v.errors, permissions: [] });
      } catch (e) { out.push({ folder: d.name, id: d.name, name: d.name, invalid: true, errors: [`manifest.json could not be read: ${e.message}`], permissions: [] }); }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  function stop(id, reason) {
    const r = running.get(id);
    if (!r) return;
    running.delete(id);
    for (const p of r.pending.values()) clearTimeout(p);
    try { r.child.kill(); } catch { /* already gone */ }
    if (reason) { addLog(id, `Stopped: ${reason}`); send('engine:event', { type: 'extension-state', id, running: false, reason }); }
  }

  async function start(id) {
    if (running.has(id)) return { ok: true };
    const ext = (await scan()).find((e) => e.id === id);
    if (!ext || ext.invalid) return { ok: false, error: 'Extension is missing or its manifest is invalid.' };
    const st = (await readState())[id];
    const diff = permissionDiff(st?.granted, ext.permissions);
    if (!st?.enabled || diff.needsConsent) return { ok: false, error: 'Needs your permission first.' };
    const dir = path.join(root, ext.folder);
    const main = path.resolve(dir, ext.main);
    if (!main.startsWith(dir + path.sep)) return { ok: false, error: 'main points outside the extension folder.' };
    const dataFolder = path.join(dir, 'data');
    await fs.mkdir(dataFolder, { recursive: true });
    // Minimal environment: nothing from the app's own environment (tokens, proxy values) is passed on.
    const child = spawn(execPath, [main], { cwd: dir, env: { ELECTRON_RUN_AS_NODE: '1', EXTENSION_ID: id, EXTENSION_DATA_DIR: dataFolder }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const r = { child, pending: new Map(), seq: 0, permissions: ext.permissions };
    running.set(id, r);
    const dec = new LineDecoder(maxBytes);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      const { messages, errors } = dec.push(chunk);
      if (errors.length) { addLog(id, `Dropped ${errors.length} unusable message(s): ${errors.join(', ')}`); }
      for (const raw of messages) {
        const m = filterOutgoing(raw, r.permissions);
        if (!m) { addLog(id, `Ignored a "${raw.type}" message (not allowed).`); continue; }
        if (m.type === 'ack') { const t = r.pending.get(m.id); if (t) { clearTimeout(t); r.pending.delete(m.id); } }
        else if (m.type === 'log') addLog(id, m.message);
        else if (m.type === 'notify') send('engine:event', { type: 'extension-notify', id, name: ext.name, title: m.title, body: m.body });
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (c) => addLog(id, `stderr: ${String(c).slice(0, 300)}`));
    child.stdin.on('error', () => {});
    child.on('exit', (code) => { if (running.get(id) === r) { running.delete(id); addLog(id, `Exited with code ${code}`); send('engine:event', { type: 'extension-state', id, running: false, reason: `exited (${code})` }); } });
    child.on('error', (e) => stop(id, e.message));
    send('engine:event', { type: 'extension-state', id, running: true });
    return { ok: true };
  }

  /** Sends an app event to every running extension that may see it. */
  function dispatch(event) {
    let sent = 0;
    for (const [id, r] of running) {
      const ev = filterEvent(event, r.permissions);
      if (!ev) continue;
      const seq = ++r.seq;
      let line;
      try { line = encodeMessage({ type: 'event', id: seq, event: ev }, maxBytes); } catch { continue; }
      r.pending.set(seq, setTimeout(() => stop(id, `no answer within ${Math.round(timeoutMs / 1000)} seconds`), timeoutMs));
      try { r.child.stdin.write(line); sent++; } catch { stop(id, 'could not write to the extension'); }
    }
    return sent;
  }

  async function list() {
    const state = await readState();
    return (await scan()).map((e) => {
      const st = state[e.id] || {};
      const diff = permissionDiff(st.granted, e.permissions);
      return { ...e, enabled: !!st.enabled, granted: st.granted || [], running: running.has(e.id), needsConsent: !!st.enabled && diff.needsConsent, newPermissions: diff.added, logs: (logs.get(e.id) || []).slice(-20) };
    });
  }

  async function setEnabled(id, enabled, allow) {
    const ext = (await scan()).find((e) => e.id === id);
    if (!ext || ext.invalid) return { ok: false, error: 'Extension is missing or invalid.' };
    const state = await readState();
    const st = state[id] || { enabled: false, granted: [] };
    if (enabled) {
      const next = Array.isArray(allow) ? allow.filter((p) => ext.permissions.includes(p)) : st.granted;
      if (permissionDiff(next, ext.permissions).needsConsent) return { ok: false, needsConsent: true, error: 'Allow the requested permissions first.' };
      state[id] = { enabled: true, granted: next };
      await writeState(state);
      return start(id);
    }
    state[id] = { ...st, enabled: false };
    await writeState(state);
    stop(id);
    return { ok: true };
  }

  async function installSamples() {
    await fs.mkdir(root, { recursive: true });
    const installed = [];
    for (const d of await fs.readdir(samplesDir, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const v = validateManifest(JSON.parse(await fs.readFile(path.join(samplesDir, d.name, 'manifest.json'), 'utf8')));
      if (!v.ok) continue;
      const target = path.join(root, v.manifest.id);
      await fs.mkdir(target, { recursive: true });
      for (const f of await fs.readdir(path.join(samplesDir, d.name))) await fs.copyFile(path.join(samplesDir, d.name, f), path.join(target, f));
      installed.push(v.manifest.id);
    }
    return { ok: true, installed };
  }

  async function startEnabled() {
    const state = await readState();
    for (const id of Object.keys(state)) if (state[id].enabled) await start(id).catch(() => {});
    return { ok: true, running: [...running.keys()] };
  }

  return { scan, list, start, stop, setEnabled, dispatch, installSamples, startEnabled, root, isRunning: (id) => running.has(id), logsFor: (id) => logs.get(id) || [], describe: PERMISSIONS, shutdown: () => { for (const id of [...running.keys()]) stop(id); } };
}
