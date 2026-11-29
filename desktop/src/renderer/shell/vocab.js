// Bounds checker for the personal wording file. Pure: no DOM, no storage.
export const VOCAB_LIMITS = Object.freeze({ maxBytes: 256 * 1024, maxDepth: 8, maxKey: 160, maxValue: 1000 });

const cp = (s) => [...s].length;
const utf8Bytes = (s) => new TextEncoder().encode(s).length;

class JsonError extends Error {}
const KEYS = Symbol('keys');

// A small JSON reader that keeps every key it sees (JSON.parse silently keeps only the last of a
// repeated key) and refuses to nest deeper than the limit, without recursing past it.
export function readJson(text, maxDepth = VOCAB_LIMITS.maxDepth) {
  let i = 0;
  const ws = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i++; };
  const fail = (m) => { throw new JsonError(m); };
  function str() {
    if (text[i] !== '"') fail('Expected a quoted text');
    const start = i++;
    while (i < text.length && text[i] !== '"') { if (text[i] === '\\') i++; i++; }
    if (i >= text.length) fail('A quoted text is not closed');
    i++;
    try { return JSON.parse(text.slice(start, i)); } catch { return fail('A quoted text is malformed'); }
  }
  function value(depth) {
    ws();
    const c = text[i];
    if (c === '{' || c === '[') {
      if (depth > maxDepth) fail(`Nesting is deeper than ${maxDepth} levels`);
      i++;
      if (c === '[') {
        const arr = [];
        ws();
        if (text[i] === ']') { i++; return arr; }
        for (;;) { arr.push(value(depth + 1)); ws(); if (text[i] === ',') { i++; continue; } if (text[i] === ']') { i++; return arr; } fail('Expected , or ]'); }
      }
      const obj = Object.create(null);
      const keys = [];
      ws();
      if (text[i] === '}') { i++; obj[KEYS] = keys; return obj; }
      for (;;) {
        ws();
        const k = str();
        ws();
        if (text[i] !== ':') fail('Expected :');
        i++;
        keys.push(k);
        obj[k] = value(depth + 1);
        ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === '}') { i++; obj[KEYS] = keys; return obj; }
        fail('Expected , or }');
      }
    }
    if (c === '"') return str();
    const m = /^(-?\d+(\.\d+)?([eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 40));
    if (!m) fail('Unexpected character');
    i += m[0].length;
    return JSON.parse(m[0]);
  }
  const v = value(1);
  ws();
  if (i < text.length) fail('Unexpected text after the end');
  return v;
}

// Returns { ok:true, entries, count } or { ok:false, reason, duplicates? }.
export function checkVocabulary(text, byteLength) {
  const L = VOCAB_LIMITS;
  const size = byteLength ?? utf8Bytes(String(text));
  if (size > L.maxBytes) return { ok: false, reason: `The file is ${Math.ceil(size / 1024)} KiB; the limit is ${L.maxBytes / 1024} KiB.` };
  let doc;
  try { doc = readJson(String(text)); } catch (e) { return { ok: false, reason: e instanceof JsonError ? `Not valid JSON: ${e.message}.` : 'Not valid JSON.' }; }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc) || doc.schemaVersion !== 1) return { ok: false, reason: 'It must be an object with "schemaVersion": 1.' };
  const entries = doc.entries;
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return { ok: false, reason: 'It must have an "entries" object of phrase pairs.' };
  const keys = entries[KEYS] || Object.keys(entries);
  if (!keys.length) return { ok: false, reason: 'The "entries" object is empty.' };
  const seen = new Map();
  const duplicates = [];
  for (const k of keys) {
    if (!k.trim()) return { ok: false, reason: 'A phrase on the left is empty.' };
    if (cp(k) > L.maxKey) return { ok: false, reason: `The phrase "${k.slice(0, 24)}..." is longer than ${L.maxKey} characters.` };
    const v = entries[k];
    if (typeof v !== 'string') return { ok: false, reason: `The replacement for "${k.slice(0, 40)}" must be text.` };
    if (cp(v) > L.maxValue) return { ok: false, reason: `The replacement for "${k.slice(0, 40)}" is longer than ${L.maxValue} characters.` };
    // "Problem" and "problem" are two phrases, each with its own replacement.
    if (seen.has(k)) duplicates.push([k, k]); else seen.set(k, k);
  }
  if (duplicates.length) {
    const shown = duplicates.slice(0, 3).map(([a]) => `"${a}" appears twice`).join('; ');
    return { ok: false, reason: `Duplicate phrases: ${shown}${duplicates.length > 3 ? ` and ${duplicates.length - 3} more` : ''}.`, duplicates };
  }
  const clean = Object.create(null);
  for (const k of keys) clean[k] = entries[k];
  return { ok: true, entries: clean, count: keys.length };
}

// Turns the entries into a text rewriter. A phrase listed with the same capitals as the text
// wins; otherwise capitals are ignored. Each phrase also matches its plural (an ordinary final
// "s"). All phrases are replaced in one pass, so a replacement is never rewritten again.
export function makeReplacer(entries) {
  const spaced = (s) => s.replace(/\s+/g, ' ');
  const list = Object.entries(entries || {}).filter(([k, v]) => k.trim() && typeof v === 'string' && !/\s{2,}/.test(k)).map(([k, v]) => [spaced(k), v]);
  const exact = new Map();
  const loose = new Map();
  const add = (k, v) => {
    if (exact.has(k)) return;
    exact.set(k, v);
    const low = k.toLowerCase();
    if (!loose.has(low) || k === low) loose.set(low, v);
  };
  for (const [k, v] of list) add(k, v);
  const listed = new Set(loose.keys());
  // A plural written in the file always wins over a derived one.
  for (const [k, v] of list) if (!/s$/i.test(k) && !listed.has(`${k.toLowerCase()}s`)) add(`${k}s`, `${v}s`);
  if (!exact.size) return { size: 0, text: (t) => t };
  const escaped = [...exact.keys()].sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'));
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  return { size: exact.size, text: (t) => t.replace(re, (m) => exact.get(spaced(m)) ?? loose.get(spaced(m).toLowerCase()) ?? m) };
}
