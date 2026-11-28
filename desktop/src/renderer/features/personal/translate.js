// Pure translation helpers: lookup with fallback, plus the three language modes.
import { YUE } from './dictionary.js';

export const MODES = ['en', 'yue', 'both'];
const LOWER = new Map(Object.entries(YUE).map(([k, v]) => [k.toLowerCase(), v]));

// Patterns for strings that carry a number or a name; the dynamic part is kept as it is.
const PATTERNS = [
  [/^DHT (\d+) nodes?$/, (n) => `DHT ${n} 個節點`],
  [/^(\d+) torrents? paused\.?$/, (n) => `${n} 個種子暫停咗`],
  [/^(\d+) torrents? resumed\.?$/, (n) => `${n} 個種子繼續咗`],
];

export function normaliseMode(mode) { return MODES.includes(mode) ? mode : 'en'; }

// Returns the Cantonese text for an English string, or null when there is none.
export function lookupYue(text, extra = null) {
  if (typeof text !== 'string') return null;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  const [, pre, core, post] = m;
  if (!core) return null;
  const find = (s) => (extra?.get(s) ?? YUE[s] ?? extra?.get(s.toLowerCase()) ?? LOWER.get(s.toLowerCase()) ?? null);
  let hit = find(core);
  if (hit == null) {
    const tail = /[.:…!?]+$/.exec(core);
    if (tail) { const base = find(core.slice(0, -tail[0].length)); if (base != null) hit = base + tail[0]; }
  }
  if (hit == null) for (const [re, fn] of PATTERNS) { const p = re.exec(core); if (p) { hit = fn(...p.slice(1)); break; } }
  return hit == null ? null : pre + hit + post;
}

// translate(text, mode, { extra, block }): English unchanged when the dictionary has no entry.
// Bilingual puts the Cantonese after the English: on a new line for block text, after a dot for inline text.
export function translate(text, mode = 'en', opts = {}) {
  mode = normaliseMode(mode);
  if (mode === 'en') return text;
  const y = lookupYue(text, opts.extra);
  if (y == null) return text;
  if (mode === 'yue') return y;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  const yc = /^(\s*)([\s\S]*?)(\s*)$/.exec(y)[2];
  return `${m[1]}${m[2]}${opts.block ? '\n' : ' · '}${yc}${m[3]}`;
}

export function dictionarySize() { return Object.keys(YUE).length; }
