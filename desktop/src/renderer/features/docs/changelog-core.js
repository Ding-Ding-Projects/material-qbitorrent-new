// Pure helpers for the changelog viewer: type inference, filtering, grouping, export.
import { exportRows } from './exporters.js';

export const REPO_URL = 'https://github.com/Ding-Ding-Projects/material-qbitorrent-new';
export const TYPES = ['feature', 'fix', 'design', 'release'];
export const commitUrl = (sha) => `${REPO_URL}/commit/${encodeURIComponent(sha)}`;

/** Guesses feature, fix, design or release from the subject line. Anything else counts as a feature. */
export function inferType(subject) {
  const s = String(subject || '').trim();
  if (/^(release|publish|version|bump|tag)\b|^v?\d+\.\d+\.\d+\b|\breleases?:/i.test(s)) return 'release';
  if (/^(fix|bug|hotfix|repair|correct|patch)\b|\b(fix(es|ed)?|repairs?|crash|regression)\b/i.test(s)) return 'fix';
  if (/^(design|style|ui|ux|theme|layout|polish)\b|\b(design|canvas|boards?|colou?rs?|typography|animation|icons?|layout|spacing)\b/i.test(s)) return 'design';
  return 'feature';
}

/** Typed dates: 2026-11-28, 2026/11/28, 28 Nov 2026, Nov 28, 2026. Returns { ok, value: 'YYYY-MM-DD' } or { ok:false, error }. */
export function parseTypedDate(input) {
  const s = String(input ?? '').trim();
  if (!s) return { ok: true, value: '' };
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  let y; let mo; let d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else {
    const t = Date.parse(`${s} 12:00 UTC`);
    if (!/[A-Za-z]{3}/.test(s) || Number.isNaN(t)) return { ok: false, error: `"${s}" is not a date. Use YYYY-MM-DD, for example 2026-11-28.` };
    const dt = new Date(t); y = dt.getUTCFullYear(); mo = dt.getUTCMonth() + 1; d = dt.getUTCDate();
  }
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (mo < 1 || mo > 12 || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return { ok: false, error: `${s} is not a real calendar day.` };
  return { ok: true, value: `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
}

/** The calendar day the commit was written on, in the writer's own time zone (the first 10 characters of the ISO date). */
export const dayOf = (e) => String(e.date || '').slice(0, 10);

/** Compiles the search text. Plain text is the default; regex is an explicit opt-in. */
export function makeMatcher(query, { regex = false, caseSensitive = false } = {}) {
  const q = String(query || '');
  if (!q) return { ok: true, test: () => true };
  if (regex) {
    try { const re = new RegExp(q, caseSensitive ? '' : 'i'); return { ok: true, test: (s) => re.test(s) }; } catch (e) { return { ok: false, error: `Not a valid pattern: ${e.message}`, test: () => false }; }
  }
  const needle = caseSensitive ? q : q.toLowerCase();
  return { ok: true, test: (s) => (caseSensitive ? s : s.toLowerCase()).includes(needle) };
}

/** filters: { query, regex, types: string[] (empty = all), from, to } (dates as YYYY-MM-DD, inclusive). Search and dates compose. */
export function filterEntries(entries, filters = {}) {
  const matcher = makeMatcher(filters.query, { regex: !!filters.regex });
  if (!matcher.ok) return { ok: false, error: matcher.error, entries: [] };
  const types = new Set(filters.types || []);
  const out = (entries || []).filter((e) => {
    if (types.size && !types.has(e.type || inferType(e.subject))) return false;
    const d = dayOf(e);
    if (filters.from && d < filters.from) return false;
    if (filters.to && d > filters.to) return false;
    return matcher.test([e.subject, e.body, e.sha, e.fullSha, e.codeName, e.version].filter(Boolean).join('\n'));
  });
  return { ok: true, entries: out };
}

export function groupByDay(entries) {
  const groups = [];
  for (const e of entries) {
    const d = dayOf(e);
    const g = groups[groups.length - 1];
    if (g && g.day === d) g.entries.push(e); else groups.push({ day: d, entries: [e] });
  }
  return groups;
}

export const withTypes = (entries) => entries.map((e) => ({ ...e, type: e.type || inferType(e.subject) }));

const rangeText = (f = {}) => (f.from || f.to ? `${f.from || 'the start'} to ${f.to || 'today'}` : 'all dates');

/** Export of exactly the visible entries, stating the range, search and types. */
export function exportChangelog(entries, format, filters = {}) {
  const list = withTypes(entries).map((e) => ({ date: e.date, sha: e.sha, fullSha: e.fullSha || '', type: e.type, codeName: e.codeName || '', subject: e.subject, body: e.body || '', url: commitUrl(e.fullSha || e.sha) }));
  if (format === 'md') {
    const lines = [`# Changelog`, '', `Range: ${rangeText(filters)}. Search: ${filters.query ? `${filters.regex ? 'regex ' : ''}"${filters.query}"` : 'none'}. Types: ${(filters.types || []).length ? filters.types.join(', ') : 'all'}. ${list.length} entr${list.length === 1 ? 'y' : 'ies'}.`, ''];
    for (const g of groupByDay(list)) {
      lines.push(`## ${g.day}`, '');
      for (const e of g.entries) {
        lines.push(`- **${e.subject}** (${e.type}${e.codeName ? `, ${e.codeName}` : ''}) [\`${e.sha}\`](${e.url}) ${e.date.slice(10)}`.replace(/\s+$/, ''));
        if (e.body) lines.push(...e.body.split('\n').map((l) => `  ${l}`.replace(/\s+$/, '')));
      }
      lines.push('');
    }
    if (!list.length) lines.push('No entries match.', '');
    return { text: lines.join('\n'), ext: 'md', mime: 'text/markdown;charset=utf-8', encoding: 'UTF-8', lineEnding: 'LF', notes: ['Commit bodies are indented under their entry; the time zone is the one the commit was written in.'], rowCount: list.length, columns: ['date', 'sha', 'subject', 'body'], lossless: false };
  }
  const r = exportRows(list, format === 'csv' ? 'csv' : 'json', { schema: 'mqb-changelog-export/1', exportedAt: undefined, bom: format === 'csv' });
  if (format === 'json') {
    const doc = { schema: 'mqb-changelog-export/1', range: { from: filters.from || null, to: filters.to || null }, search: filters.query ? { text: filters.query, regex: !!filters.regex } : null, types: filters.types || [], entries: list };
    return { ...r, text: JSON.stringify(doc, null, 2) + '\n', notes: [], lossless: true };
  }
  return { ...r, text: `# range: ${rangeText(filters)}\r\n` + r.text.replace(/^\uFEFF/, '') };
}
