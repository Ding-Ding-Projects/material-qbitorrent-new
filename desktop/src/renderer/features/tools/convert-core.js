// Pure data converters: a tiny YAML subset (maps, lists, scalars), CSV/TSV, JSON, UTF-16LE.

// ---------- YAML emitter ----------
function yamlScalar(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const s = String(v);
  const needsQuote = s === '' || /^\s|\s$/.test(s) || /^[-?:,[\]{}#&*!|>'"%@`]/.test(s) || /: |:$| #|[\n\r\t]/.test(s)
    || /^(null|true|false|yes|no|on|off|~)$/i.test(s) || /^[-+]?(\d[\d_]*\.?\d*([eE][-+]?\d+)?|\.\d+|0x[0-9a-f]+)$/i.test(s);
  return needsQuote ? JSON.stringify(s) : s;
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isEmpty = (v) => (Array.isArray(v) ? v.length === 0 : isObj(v) && Object.keys(v).length === 0);
const yamlKey = (k) => (/^[A-Za-z_][\w.-]*$/.test(k) ? k : JSON.stringify(k));

function emit(v, indent) {
  const pad = ' '.repeat(indent);
  const lines = [];
  if (Array.isArray(v)) {
    for (const item of v) {
      if ((Array.isArray(item) || isObj(item)) && !isEmpty(item)) {
        const sub = emit(item, indent + 2);
        lines.push(`${pad}- ${sub[0].slice(indent + 2)}`, ...sub.slice(1));
      } else lines.push(`${pad}- ${inlineValue(item)}`);
    }
  } else {
    for (const [k, val] of Object.entries(v)) {
      if ((Array.isArray(val) || isObj(val)) && !isEmpty(val)) { lines.push(`${pad}${yamlKey(k)}:`, ...emit(val, indent + 2)); }
      else lines.push(`${pad}${yamlKey(k)}: ${inlineValue(val)}`);
    }
  }
  return lines;
}
function inlineValue(v) {
  if (Array.isArray(v)) return '[]';
  if (isObj(v)) return '{}';
  return yamlScalar(v);
}
export function toYaml(value) {
  if (!Array.isArray(value) && !isObj(value)) return `${yamlScalar(value)}\n`;
  if (isEmpty(value)) return `${inlineValue(value)}\n`;
  return `${emit(value, 0).join('\n')}\n`;
}

// ---------- YAML parser ----------
function parseScalar(raw, lineNo) {
  const s = raw.trim();
  if (s === '' || s === '~' || /^null$/i.test(s)) return null;
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  if (s === '[]') return [];
  if (s === '{}') return {};
  if (s[0] === '"') { try { return JSON.parse(s); } catch { throw new Error(`Line ${lineNo}: bad double-quoted string.`); } }
  if (s[0] === "'") { if (s.length < 2 || s.at(-1) !== "'") throw new Error(`Line ${lineNo}: unterminated quote.`); return s.slice(1, -1).replace(/''/g, "'"); }
  if (s[0] === '[' || s[0] === '{') { try { return JSON.parse(s); } catch { throw new Error(`Line ${lineNo}: only JSON-style inline [] and {} are supported.`); } }
  return s;
}
function stripComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '\\' && q === '"') i++; else if (c === q) q = null; }
    else if (c === '"' || c === "'") { if (i === 0 || /[\s:[,{-]/.test(line[i - 1])) q = c; }
    else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}
function splitKey(text, lineNo) {
  let m = /^("(?:[^"\\]|\\.)*")\s*:(?:\s+(.*))?$/.exec(text);
  if (m) return [JSON.parse(m[1]), m[2] ?? ''];
  m = /^([^\s:][^:]*?|[^\s:])\s*:(?:\s+(.*))?$/.exec(text);
  if (m) return [m[1], m[2] ?? ''];
  throw new Error(`Line ${lineNo}: expected "key: value".`);
}
const looksLikeKey = (t) => /^("(?:[^"\\]|\\.)*"|[^\s"'[{:-][^:]*?|-[^\s:][^:]*?)\s*:(\s|$)/.test(t) && !t.startsWith('- ');

export function parseYaml(text) {
  if (/^[ ]*\t/m.test(String(text))) throw new Error('Tabs are not allowed for indentation.');
  const lines = [];
  String(text).replace(/\r\n?/g, '\n').split('\n').forEach((raw, i) => {
    if (/^---\s*$/.test(raw) || /^\.\.\.\s*$/.test(raw)) return;
    const body = stripComment(raw).replace(/\s+$/, '');
    if (!body.trim()) return;
    lines.push({ indent: body.length - body.trimStart().length, text: body.trim(), no: i + 1 });
  });
  if (!lines.length) return null;
  let pos = 0;

  function block(indent) {
    const first = lines[pos];
    if (first.text === '-' || first.text.startsWith('- ')) return seq(first.indent);
    if (looksLikeKey(first.text)) return map(first.indent);
    pos++;
    return parseScalar(first.text, first.no);
  }
  function valueAfter(rest, parentIndent, no) {
    if (rest !== '') return parseScalar(rest, no);
    const nxt = lines[pos];
    if (nxt && nxt.indent > parentIndent) return block(nxt.indent);
    return null;
  }
  function map(indent) {
    const out = {};
    while (pos < lines.length && lines[pos].indent === indent && !lines[pos].text.startsWith('- ')) {
      const { text, no } = lines[pos++];
      const [k, rest] = splitKey(text, no);
      if (Object.prototype.hasOwnProperty.call(out, k)) throw new Error(`Line ${no}: duplicate key "${k}".`);
      let val;
      const nxt = lines[pos];
      if (rest === '' && nxt && nxt.indent === indent && (nxt.text === '-' || nxt.text.startsWith('- '))) val = seq(indent);
      else val = valueAfter(rest, indent, no);
      out[k] = val;
    }
    if (pos < lines.length && lines[pos].indent > indent) throw new Error(`Line ${lines[pos].no}: unexpected indentation.`);
    return out;
  }
  function seq(indent) {
    const out = [];
    while (pos < lines.length && lines[pos].indent === indent && (lines[pos].text === '-' || lines[pos].text.startsWith('- '))) {
      const ln = lines[pos];
      const rest = ln.text === '-' ? '' : ln.text.slice(2).trim();
      if (rest === '') { pos++; const nxt = lines[pos]; out.push(nxt && nxt.indent > indent ? block(nxt.indent) : null); continue; }
      if (rest.startsWith('- ') || looksLikeKey(rest)) {
        // Re-seat this line as a nested block at the content column.
        const col = indent + (ln.text.length - ln.text.slice(2).trimStart().length);
        lines[pos] = { indent: col, text: rest, no: ln.no };
        out.push(block(col));
      } else { pos++; out.push(parseScalar(rest, ln.no)); }
    }
    if (pos < lines.length && lines[pos].indent > indent) throw new Error(`Line ${lines[pos].no}: unexpected indentation.`);
    return out;
  }
  const result = block(lines[0].indent);
  if (pos < lines.length) throw new Error(`Line ${lines[pos].no}: unexpected content.`);
  return result;
}

// ---------- CSV / TSV ----------
export function parseDelimited(text, delim = ',') {
  const rows = [];
  let row = [], field = '', q = false, i = 0;
  const s = String(text).replace(/^﻿/, '');
  while (i < s.length) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
    } else if (c === '"' && field === '') q = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
    i++;
  }
  if (q) throw new Error('Unterminated quoted field.');
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}
function autoType(v) {
  if (v === '') return '';
  if (/^(true|false)$/.test(v)) return v === 'true';
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(v) && Number.isFinite(Number(v))) return Number(v);
  return v;
}
export function csvToRecords(text, delim = ',') {
  const rows = parseDelimited(text, delim);
  if (!rows.length) return [];
  const head = rows[0];
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, autoType(r[i] ?? '')])));
}
function cell(v, delim) {
  let s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (s.includes(delim) || /["\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}
export function recordsToCsv(data, delim = ',') {
  let arr = Array.isArray(data) ? data : [data];
  if (arr.some((r) => r === null || typeof r !== 'object' || Array.isArray(r))) {
    if (arr.every(Array.isArray)) return `${arr.map((r) => r.map((c) => cell(c, delim)).join(delim)).join('\n')}\n`;
    throw new Error('CSV needs a list of objects (or a list of lists).');
  }
  const cols = [];
  for (const r of arr) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
  const lines = [cols.map((c) => cell(c, delim)).join(delim), ...arr.map((r) => cols.map((c) => cell(r[c], delim)).join(delim))];
  return `${lines.join('\n')}\n`;
}

// ---------- Format dispatch ----------
export const FORMATS = ['json', 'yaml', 'csv', 'tsv'];
export function parseAs(fmt, text) {
  if (fmt === 'json') { try { return JSON.parse(text); } catch (e) { throw new Error(`Invalid JSON: ${e.message}`); } }
  if (fmt === 'yaml') return parseYaml(text);
  if (fmt === 'csv') return csvToRecords(text, ',');
  if (fmt === 'tsv') return csvToRecords(text, '\t');
  throw new Error('Unknown format.');
}
export function stringifyAs(fmt, value) {
  if (fmt === 'json') return `${JSON.stringify(value, null, 2)}\n`;
  if (fmt === 'yaml') return toYaml(value);
  if (fmt === 'csv') return recordsToCsv(value, ',');
  if (fmt === 'tsv') return recordsToCsv(value, '\t');
  throw new Error('Unknown format.');
}
export function convertText(from, to, text) { return stringifyAs(to, parseAs(from, text)); }

// ---------- UTF-8 <-> UTF-16LE ----------
export function utf8ToUtf16le(bytes, bom = true) {
  const text = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
  const out = new Uint8Array((text.length + (bom ? 1 : 0)) * 2);
  const dv = new DataView(out.buffer);
  let o = 0;
  if (bom) { dv.setUint16(0, 0xFEFF, true); o = 2; }
  for (let i = 0; i < text.length; i++) dv.setUint16(o + i * 2, text.charCodeAt(i), true);
  return out;
}
export function utf16leToUtf8(bytes) {
  let b = bytes;
  if (b[0] === 0xFF && b[1] === 0xFE) b = b.subarray(2);
  if (b.length % 2) throw new Error('UTF-16LE data must have an even number of bytes.');
  return new TextEncoder().encode(new TextDecoder('utf-16le', { fatal: true }).decode(b));
}
