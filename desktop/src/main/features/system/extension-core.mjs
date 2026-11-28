// Pure rules for extensions: manifest validation, permissions, and the newline-delimited JSON framing.
export const PERMISSIONS = {
  'torrents:read': 'See which torrents start and finish (names and sizes only).',
  notify: 'Show notifications in the app.',
};
export const MAX_MESSAGE_BYTES = 64 * 1024;
export const RESPONSE_TIMEOUT_MS = 5000;

const ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const VER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** Returns { ok, errors, manifest } where manifest holds only the known, bounded fields. */
export function validateManifest(raw, folderName) {
  const errors = [];
  const m = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  if (!m) return { ok: false, errors: ['manifest.json must be a JSON object.'], manifest: null };
  if (typeof m.id !== 'string' || !ID_RE.test(m.id)) errors.push('id must be lowercase letters, digits, dot, dash or underscore (1 to 64 characters).');
  else if (folderName !== undefined && m.id !== folderName) errors.push('id must match the folder name.');
  if (typeof m.name !== 'string' || !m.name.trim() || m.name.length > 80) errors.push('name is required (up to 80 characters).');
  if (typeof m.version !== 'string' || !VER_RE.test(m.version)) errors.push('version must look like 1.2.3.');
  if (m.description !== undefined && (typeof m.description !== 'string' || m.description.length > 300)) errors.push('description must be text up to 300 characters.');
  if (typeof m.main !== 'string' || !m.main || m.main.length > 120 || /^([a-zA-Z]:|[\\/])/.test(m.main) || m.main.split(/[\\/]/).includes('..') || !/\.(c|m)?js$/.test(m.main)) errors.push('main must be a relative .js, .mjs or .cjs path inside the extension folder.');
  const perms = m.permissions === undefined ? [] : m.permissions;
  if (!Array.isArray(perms) || perms.some((p) => typeof p !== 'string')) errors.push('permissions must be a list of text values.');
  else {
    const unknown = perms.filter((p) => !(p in PERMISSIONS));
    if (unknown.length) errors.push(`Unknown permission: ${unknown.join(', ')}.`);
  }
  if (errors.length) return { ok: false, errors, manifest: null };
  return { ok: true, errors, manifest: { id: m.id, name: m.name.trim(), version: m.version, description: m.description || '', main: m.main, permissions: [...new Set(perms)].sort() } };
}

/** Compares what the user allowed with what the manifest now asks for. */
export function permissionDiff(granted, declared) {
  const g = new Set(granted || []); const d = new Set(declared || []);
  const added = [...d].filter((p) => !g.has(p)).sort();
  const removed = [...g].filter((p) => !d.has(p)).sort();
  return { added, removed, needsConsent: added.length > 0 };
}

const EVENT_TYPES = new Set(['added', 'metadata', 'started', 'finished']);
/** Builds the message an extension may see, or null when its permissions do not allow it. Only safe fields pass. */
export function filterEvent(event, permissions) {
  if (!event || typeof event !== 'object' || !(permissions || []).includes('torrents:read')) return null;
  if (!EVENT_TYPES.has(event.type)) return null;
  const out = { type: event.type, id: String(event.id ?? '').slice(0, 80), name: String(event.name ?? '').slice(0, 300) };
  if (Number.isFinite(event.size) && event.size >= 0) out.size = event.size;
  return out;
}

/** Checks a message from an extension against its permissions. Returns a clean message or null. */
export function filterOutgoing(msg, permissions) {
  if (!msg || typeof msg !== 'object') return null;
  if (msg.type === 'log') return { type: 'log', message: String(msg.message ?? '').slice(0, 500) };
  if (msg.type === 'ack') return { type: 'ack', id: msg.id };
  if (msg.type === 'notify' && (permissions || []).includes('notify')) return { type: 'notify', title: String(msg.title ?? '').slice(0, 120), body: String(msg.body ?? '').slice(0, 500) };
  return null;
}

export function encodeMessage(obj, limit = MAX_MESSAGE_BYTES) {
  const line = JSON.stringify(obj);
  if (Buffer.byteLength(line) + 1 > limit) throw new Error('Message is larger than the size limit.');
  return `${line}\n`;
}

/** Splits a byte stream into JSON messages. Oversized or invalid lines come back as errors, never as messages. */
export class LineDecoder {
  constructor(limit = MAX_MESSAGE_BYTES) { this.limit = limit; this.buf = ''; this.skipping = false; }
  push(chunk) {
    const messages = []; const errors = [];
    this.buf += chunk;
    let i;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1);
      if (this.skipping) { this.skipping = false; continue; }
      if (!line.trim()) continue;
      if (Buffer.byteLength(line) + 1 > this.limit) { errors.push('too-large'); continue; }
      try { const v = JSON.parse(line); if (v && typeof v === 'object' && !Array.isArray(v)) messages.push(v); else errors.push('not-object'); } catch { errors.push('bad-json'); }
    }
    if (Buffer.byteLength(this.buf) + 1 > this.limit) { errors.push('too-large'); this.buf = ''; this.skipping = true; }
    return { messages, errors };
  }
}
