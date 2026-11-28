// Fuzzy matching with highlighting for the command palette and menu filters.

const WORD_START = /[\s\-_/>:.()]/;

// Returns { score, indices } when every query character appears in order, else null.
export function fuzzyScore(query, text) {
  const q = String(query || '').toLowerCase().replace(/\s+/g, '');
  const t = String(text || '');
  if (!q) return { score: 0, indices: [] };
  const lower = t.toLowerCase();
  // A plain substring is the best case: score it above any scattered match.
  const at = lower.indexOf(q);
  if (at >= 0 && !/\s/.test(String(query).trim())) {
    const indices = Array.from({ length: q.length }, (_, i) => at + i);
    const boundary = at === 0 || WORD_START.test(t[at - 1]);
    return { score: 1000 + (at === 0 ? 200 : 0) + (boundary ? 100 : 0) - at - (t.length - q.length) * 0.5, indices };
  }
  const indices = [];
  let score = 0;
  let ti = 0;
  let prev = -2;
  for (const ch of q) {
    const found = lower.indexOf(ch, ti);
    if (found < 0) return null;
    indices.push(found);
    score += 10;
    if (found === prev + 1) score += 15;
    if (found === 0 || WORD_START.test(t[found - 1])) score += 12;
    score -= Math.min(6, found - ti);
    prev = found;
    ti = found + 1;
  }
  return { score: score - t.length * 0.2, indices };
}

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Wraps matched characters in <mark>, escaping everything else.
export function highlight(text, indices = []) {
  const t = String(text);
  if (!indices.length) return escHtml(t);
  const set = new Set(indices);
  let out = '';
  let open = false;
  for (let i = 0; i < t.length; i++) {
    const on = set.has(i);
    if (on && !open) { out += '<mark>'; open = true; }
    if (!on && open) { out += '</mark>'; open = false; }
    out += escHtml(t[i]);
  }
  return out + (open ? '</mark>' : '');
}

// "/pattern/flags" switches the palette to regular-expression mode. Returns null for plain queries.
export function parseRegexQuery(q) {
  const m = /^\/(.*?)(?:\/([a-z]*))?$/s.exec(String(q || ''));
  if (!m || !String(q).startsWith('/')) return null;
  const source = m[1];
  const flags = [...new Set(((m[2] || '') + 'i').split(''))].filter((f) => 'imsu'.includes(f)).join('');
  if (!source) return { empty: true, re: null, error: null };
  try { return { empty: false, re: new RegExp(source, flags), error: null }; } catch (e) { return { empty: false, re: null, error: e.message }; }
}

// items: [{ label, hay? }]. Returns [{ item, score, indices }] best first.
export function rank(items, query, { regex = null, limit = 200 } = {}) {
  const out = [];
  if (regex?.re) {
    for (const item of items) {
      const m = regex.re.exec(item.label) || regex.re.exec(item.hay || '');
      if (!m) continue;
      const inLabel = regex.re.exec(item.label);
      const idx = inLabel ? Array.from({ length: inLabel[0].length }, (_, i) => inLabel.index + i) : [];
      out.push({ item, score: 100 - (inLabel?.index ?? 50), indices: idx });
    }
  } else {
    for (const item of items) {
      const a = fuzzyScore(query, item.label);
      const b = item.hay ? fuzzyScore(query, item.hay) : null;
      if (!a && !b) continue;
      const score = Math.max(a ? a.score : -Infinity, b ? b.score * 0.6 : -Infinity) + (item.boost || 0);
      out.push({ item, score, indices: a ? a.indices : [] });
    }
  }
  if (query) out.sort((x, y) => y.score - x.score);
  return out.slice(0, limit);
}
