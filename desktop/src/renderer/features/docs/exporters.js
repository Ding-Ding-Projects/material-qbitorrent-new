// One exporter for any list of objects. Pure functions, no DOM.
// exportRows(rows, 'csv', opts) -> { text, mime, ext, encoding, lineEnding, notes, columns, rowCount }
// `notes` lists every way the chosen format changes the data, so it can be shown before the file is saved.

export const FORMATS = {
  json: { label: 'JSON', ext: 'json', mime: 'application/json', lossless: true },
  ndjson: { label: 'NDJSON (one JSON object per line)', ext: 'ndjson', mime: 'application/x-ndjson', lossless: true },
  csv: { label: 'CSV', ext: 'csv', mime: 'text/csv', lossless: false },
  tsv: { label: 'TSV', ext: 'tsv', mime: 'text/tab-separated-values', lossless: false },
  markdown: { label: 'Markdown table', ext: 'md', mime: 'text/markdown', lossless: false },
  html: { label: 'HTML table', ext: 'html', mime: 'text/html', lossless: false },
  text: { label: 'Plain text', ext: 'txt', mime: 'text/plain', lossless: false },
};

const isPlainObject = (v) => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
const isPrimitive = (v) => v == null || ['string', 'number', 'boolean', 'bigint'].includes(typeof v);

export function columnsOf(rows) {
  const cols = [];
  const seen = new Set();
  for (const r of rows) for (const k of Object.keys(isPlainObject(r) ? r : { value: r })) if (!seen.has(k)) { seen.add(k); cols.push(k); }
  return cols;
}

/** Turns one cell value into a string for table formats and records how it was changed. */
export function flattenCell(v, loss, col) {
  if (v == null) { if (v === null) loss.add(`Field "${col}": null is written as an empty cell, the same as a missing value.`); return ''; }
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (v instanceof Date) { loss.add(`Field "${col}": dates are written as ISO 8601 text.`); return Number.isNaN(+v) ? '' : v.toISOString(); }
  if (Array.isArray(v) && v.every(isPrimitive)) { loss.add(`Field "${col}": lists are joined with "; ", so a value that contains "; " cannot be told apart from two values.`); return v.map((x) => (x == null ? '' : String(x))).join('; '); }
  loss.add(`Field "${col}": nested objects or lists are flattened into one JSON text cell.`);
  return JSON.stringify(v);
}

const BOM = '\uFEFF';
const FORMULA = /^[=+@\t\r]|^-(?![0-9.]+$)/;

function delimited(rows, cols, delim, opts, loss) {
  const eol = '\r\n';
  const q = (s, col) => {
    let v = s;
    if (opts.guardFormulas !== false && typeof v === 'string' && FORMULA.test(v)) { v = `'${v}`; loss.add(`Field "${col}": text that starts with = + - @ gets a leading apostrophe so spreadsheets do not run it as a formula.`); }
    return new RegExp(`[${delim === '\t' ? '\\t' : delim}"\\r\\n]|^\\s|\\s$`).test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const lines = [cols.map((c) => q(c, c)).join(delim)];
  for (const r of rows) { const o = isPlainObject(r) ? r : { value: r }; lines.push(cols.map((c) => q(flattenCell(o[c], loss, c), c)).join(delim)); }
  return lines.join(eol) + eol;
}

const mdEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/[*_`[\]<>#]/g, (m) => `\\${m}`).replace(/\r?\n/g, '<br>');
export const htmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Exports rows. opts: { bom (csv/tsv, default false), guardFormulas (default true), title, schema, pretty (json, default true) }.
 */
export function exportRows(rowsIn, format, opts = {}) {
  const rows = Array.isArray(rowsIn) ? rowsIn : [];
  const fmt = FORMATS[format];
  if (!fmt) throw new Error(`Unknown export format: ${format}`);
  const cols = columnsOf(rows);
  const loss = new Set();
  let text; let eol = '\n';
  if (format === 'json') {
    const doc = opts.schema ? { schema: opts.schema, exportedAt: opts.exportedAt, rows } : rows;
    text = JSON.stringify(doc, (_, v) => (typeof v === 'bigint' ? v.toString() : v), opts.pretty === false ? 0 : 2) + '\n';
  } else if (format === 'ndjson') {
    text = rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
  } else if (format === 'csv' || format === 'tsv') {
    eol = '\r\n';
    text = delimited(rows, cols, format === 'csv' ? ',' : '\t', opts, loss);
    loss.add('Every value becomes text: the file does not say whether a cell was a number, a string or a true/false value.');
    if (format === 'tsv') loss.add('Tab characters inside a value are kept inside quotes, which some tools do not understand.');
  } else {
    const grid = rows.map((r) => { const o = isPlainObject(r) ? r : { value: r }; return cols.map((c) => flattenCell(o[c], loss, c)); });
    if (format === 'markdown') {
      if (grid.some((r) => r.some((c) => /\r?\n/.test(c)))) loss.add('Line breaks inside a value are written as <br>.');
      const head = `| ${cols.map(mdEsc).join(' | ')} |`;
      const sep = `| ${cols.map(() => '---').join(' | ')} |`;
      text = [opts.title ? `# ${mdEsc(opts.title)}\n` : '', cols.length ? head : '', cols.length ? sep : '', ...grid.map((r) => `| ${r.map(mdEsc).join(' | ')} |`)].filter((x, i) => x !== '' || i > 0).join('\n') + '\n';
      loss.add('Characters that Markdown treats as formatting are escaped with a backslash.');
    } else if (format === 'html') {
      const title = htmlEsc(opts.title || 'Export');
      text = `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body>\n<table>\n<thead><tr>${cols.map((c) => `<th scope="col">${htmlEsc(c)}</th>`).join('')}</tr></thead>\n<tbody>\n${grid.map((r) => `<tr>${r.map((c) => `<td>${htmlEsc(c)}</td>`).join('')}</tr>`).join('\n')}\n</tbody>\n</table>\n</body></html>\n`;
      loss.add('Every value becomes text.');
    } else {
      const widths = cols.map((c, i) => Math.min(60, Math.max(c.length, ...grid.map((r) => r[i].replace(/\s+/g, ' ').length))));
      const line = (cells) => cells.map((c, i) => { const v = c.replace(/\s+/g, ' '); return (v.length > widths[i] ? `${v.slice(0, widths[i] - 1)}…` : v).padEnd(widths[i]); }).join('  ').trimEnd();
      text = [line(cols), line(widths.map((w) => '-'.repeat(w))), ...grid.map(line)].join('\n') + '\n';
      loss.add('Columns are padded to fit, line breaks become spaces, and values longer than 60 characters are cut with an ellipsis.');
    }
  }
  const useBom = !!opts.bom && (format === 'csv' || format === 'tsv');
  if (useBom) text = BOM + text;
  return {
    text, format, mime: `${fmt.mime};charset=utf-8`, ext: fmt.ext, columns: cols, rowCount: rows.length,
    encoding: useBom ? 'UTF-8 with byte order mark' : 'UTF-8', lineEnding: eol === '\r\n' ? 'CRLF' : 'LF', schema: opts.schema || null,
    lossless: fmt.lossless && loss.size === 0, notes: [...loss],
  };
}

/** One paragraph for the dialog: what the file is and what it loses. */
export function describeExport(result) {
  const head = `${result.rowCount} row${result.rowCount === 1 ? '' : 's'}, ${result.columns.length} column${result.columns.length === 1 ? '' : 's'}. Encoding: ${result.encoding}. Line endings: ${result.lineEnding}.${result.schema ? ` Schema: ${result.schema}.` : ''}`;
  return result.notes.length ? `${head} What this format changes: ${result.notes.join(' ')}` : `${head} Nothing is lost in this format.`;
}

// ---------- reading CSV / TSV back (for round trips) ----------
export function parseDelimited(textIn, delim = ',') {
  const text = String(textIn).replace(/^\uFEFF/, '');
  const rows = []; let row = []; let cur = ''; let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += c;
    } else if (c === '"' && cur === '') inQ = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; rows.push(row); row = []; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  if (!rows.length) return [];
  const [head, ...rest] = rows;
  return rest.filter((r) => r.length > 1 || r[0] !== '').map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** Reads a file this exporter wrote (json, ndjson, csv or tsv) back into rows. */
export function importRows(text, format) {
  if (format === 'json') { const v = JSON.parse(text); return Array.isArray(v) ? v : Array.isArray(v?.rows) ? v.rows : [v]; }
  if (format === 'ndjson') return String(text).split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
  if (format === 'csv') return parseDelimited(text, ',');
  if (format === 'tsv') return parseDelimited(text, '\t');
  throw new Error(`Import is not available for ${format}. Use JSON, NDJSON, CSV or TSV.`);
}

/** Removes secrets from a settings object (any key that names a token, password, secret or key). */
export function stripSecrets(obj, removed = []) {
  const SECRET = /(token|password|passwd|secret|apikey|api_key|credential|private|enc$|hash|salt)/i;
  const walk = (v, path) => {
    if (Array.isArray(v)) return v.map((x, i) => walk(x, `${path}[${i}]`));
    if (!isPlainObject(v)) return v;
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (SECRET.test(k) && !/^has[A-Z]/.test(k)) { removed.push(path ? `${path}.${k}` : k); continue; }
      out[k] = walk(x, path ? `${path}.${k}` : k);
    }
    return out;
  };
  return walk(obj, '');
}

/** Line-by-line difference between two JSON values, as a flat list of {path, before, after, kind}. */
export function diffValues(before, after, path = '', out = []) {
  if (isPlainObject(before) && isPlainObject(after)) {
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const p = path ? `${path}.${k}` : k;
      if (!(k in after)) out.push({ path: p, before: before[k], kind: 'removed' });
      else if (!(k in before)) out.push({ path: p, after: after[k], kind: 'added' });
      else diffValues(before[k], after[k], p, out);
    }
  } else if (JSON.stringify(before) !== JSON.stringify(after)) out.push({ path, before, after, kind: before === undefined ? 'added' : after === undefined ? 'removed' : 'changed' });
  return out;
}

/** Compares rules by name. Returns { add, change, same } lists of incoming items; used for the import preview. */
export function planByName(current, incoming, key = 'name') {
  const byName = new Map((current || []).map((r) => [r[key], r]));
  const plan = { add: [], change: [], same: [] };
  for (const r of incoming || []) {
    const old = byName.get(r[key]);
    if (!old) plan.add.push(r);
    else if (JSON.stringify(sortKeys(old)) === JSON.stringify(sortKeys({ ...old, ...r }))) plan.same.push(r);
    else plan.change.push({ before: old, after: r });
  }
  return plan;
}
const sortKeys = (o) => (Array.isArray(o) ? o.map(sortKeys) : isPlainObject(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k])])) : o);

/** Turns a settings object into path/value rows, for formats that need a flat table. */
export function flattenObject(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj || {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (isPlainObject(v)) flattenObject(v, p, out); else out.push({ path: p, value: Array.isArray(v) ? JSON.stringify(v) : v });
  }
  return out;
}
