// Minimal bencode plus helpers that add an HTTP web seed (BEP 19) to a
// .torrent buffer or a magnet link without touching the info dictionary, so
// the infohash never changes.
import crypto from 'node:crypto';

/** Decode one bencoded value at `pos`. Byte strings come back as Buffers. */
function parse(buf, pos) {
  const c = buf[pos];
  if (c === 0x69) { // i<digits>e
    const end = buf.indexOf(0x65, pos);
    if (end < 0) throw new Error('Bad bencode: unterminated integer');
    const text = buf.toString('latin1', pos + 1, end);
    if (!/^-?\d+$/.test(text)) throw new Error('Bad bencode: invalid integer');
    const n = Number(text);
    return { value: Number.isSafeInteger(n) ? n : BigInt(text), end: end + 1 };
  }
  if (c === 0x6c) { // l...e
    const list = [];
    let p = pos + 1;
    while (buf[p] !== 0x65) {
      if (p >= buf.length) throw new Error('Bad bencode: unterminated list');
      const r = parse(buf, p);
      list.push(r.value);
      p = r.end;
    }
    return { value: list, end: p + 1 };
  }
  if (c === 0x64) { // d...e
    const dict = Object.create(null);
    let p = pos + 1;
    while (buf[p] !== 0x65) {
      if (p >= buf.length) throw new Error('Bad bencode: unterminated dictionary');
      const k = parse(buf, p);
      if (!Buffer.isBuffer(k.value)) throw new Error('Bad bencode: dictionary key is not a string');
      const v = parse(buf, k.end);
      dict[k.value.toString('utf8')] = v.value;
      p = v.end;
    }
    return { value: dict, end: p + 1 };
  }
  if (c >= 0x30 && c <= 0x39) { // <len>:<bytes>
    const colon = buf.indexOf(0x3a, pos);
    if (colon < 0) throw new Error('Bad bencode: missing colon');
    const len = Number(buf.toString('latin1', pos, colon));
    if (!Number.isInteger(len) || len < 0 || colon + 1 + len > buf.length) throw new Error('Bad bencode: string length out of range');
    return { value: Buffer.from(buf.subarray(colon + 1, colon + 1 + len)), end: colon + 1 + len };
  }
  throw new Error(`Bad bencode: unexpected byte at ${pos}`);
}

export function decode(input) {
  const buf = Buffer.from(input);
  const { value, end } = parse(buf, 0);
  if (end !== buf.length) throw new Error('Bad bencode: trailing data');
  return value;
}

export function encode(value) {
  const parts = [];
  const walk = (v) => {
    if (typeof v === 'number' || typeof v === 'bigint') parts.push(Buffer.from(`i${v}e`));
    else if (typeof v === 'string') { const b = Buffer.from(v, 'utf8'); parts.push(Buffer.from(`${b.length}:`), b); }
    else if (v instanceof Uint8Array) { const b = Buffer.from(v); parts.push(Buffer.from(`${b.length}:`), b); }
    else if (Array.isArray(v)) { parts.push(Buffer.from('l')); v.forEach(walk); parts.push(Buffer.from('e')); }
    else if (v && typeof v === 'object') {
      parts.push(Buffer.from('d'));
      const keys = Object.keys(v).map((k) => Buffer.from(k, 'utf8')).sort(Buffer.compare);
      for (const k of keys) { walk(k); walk(v[k.toString('utf8')]); }
      parts.push(Buffer.from('e'));
    } else throw new Error('Cannot bencode this value');
  };
  walk(value);
  return Buffer.concat(parts);
}

/** Split the top-level dictionary into key -> raw value bytes. */
function splitTop(buf) {
  if (buf[0] !== 0x64) throw new Error('Not a .torrent file (expected a dictionary).');
  const entries = [];
  let p = 1;
  while (buf[p] !== 0x65) {
    if (p >= buf.length) throw new Error('Bad .torrent: unterminated dictionary');
    const k = parse(buf, p);
    const v = parse(buf, k.end);
    entries.push({ key: k.value, raw: buf.subarray(k.end, v.end), value: v.value });
    p = v.end;
  }
  return entries;
}

/** SHA-1 of the exact info-dictionary bytes as stored in the file. */
export function infoHashOf(torrentBuf) {
  const info = splitTop(Buffer.from(torrentBuf)).find((e) => e.key.toString() === 'info');
  if (!info) throw new Error('Bad .torrent: no info dictionary');
  return crypto.createHash('sha1').update(info.raw).digest('hex');
}

/**
 * Return a copy of the torrent with `url` in `url-list`. Every other entry,
 * including the info dictionary, is copied byte for byte.
 */
export function addWebSeed(torrentBuf, url) {
  const entries = splitTop(Buffer.from(torrentBuf));
  const existing = entries.find((e) => e.key.toString() === 'url-list');
  const urls = [];
  if (existing) {
    const v = existing.value;
    for (const u of Array.isArray(v) ? v : [v]) if (Buffer.isBuffer(u)) urls.push(u.toString('utf8'));
  }
  if (!urls.includes(url)) urls.push(url);
  const rest = entries.filter((e) => e.key.toString() !== 'url-list');
  rest.push({ key: Buffer.from('url-list'), raw: encode(urls) });
  rest.sort((a, b) => Buffer.compare(a.key, b.key));
  const out = [Buffer.from('d')];
  for (const e of rest) out.push(encode(e.key), e.raw);
  out.push(Buffer.from('e'));
  return Buffer.concat(out);
}

/** Append `ws=<url>` to a magnet link unless it is already there. */
export function magnetWithWebSeed(magnet, url) {
  const m = String(magnet);
  const param = `ws=${encodeURIComponent(url)}`;
  if (m.split('&').includes(param)) return m;
  return `${m}${m.includes('?') ? '&' : '?'}${param}`;
}

const encodePath = (p) => String(p).split('/').map(encodeURIComponent).join('/');

/**
 * BEP 19 layout. One file: the URL of that file. Several files: a base URL
 * ending in "/" under which each file sits at <name>/<path>. File paths here
 * are WebTorrent-style (they already start with the torrent name).
 */
export function webSeedUrl(origin, files) {
  const base = String(origin).replace(/\/+$/, '');
  if (files.length === 1) return `${base}/f/${encodePath(files[0].path)}`;
  return `${base}/f/`;
}
