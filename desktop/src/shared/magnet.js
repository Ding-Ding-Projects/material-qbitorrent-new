// Magnet URI parsing shared by the main process and the window.
// Supports BEP 9 (v1 btih, hex or base32), BEP 52 (v2 btmh), dn, xl,
// tr, ws, as, xs, so and x.pe parameters.

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32ToHex(input) {
  const clean = String(input).toUpperCase().replace(/=+$/, '');
  let bits = '';
  for (const ch of clean) {
    const v = BASE32.indexOf(ch);
    if (v < 0) throw new Error(`Invalid base32 character "${ch}"`);
    bits += v.toString(2).padStart(5, '0');
  }
  let hex = '';
  for (let i = 0; i + 4 <= bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

/**
 * Parse a magnet link. Never throws: returns { ok:false, error } on bad input
 * so the window can show a precise message.
 */
export function parseMagnet(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return { ok: false, error: 'Paste a magnet link to begin.' };
  if (!/^magnet:\?/i.test(text)) {
    if (/^[a-f0-9]{40}$/i.test(text)) return parseMagnet(`magnet:?xt=urn:btih:${text}`);
    return { ok: false, error: 'A magnet link starts with "magnet:?".' };
  }

  const query = text.slice(text.indexOf('?') + 1);
  const params = [];
  for (const part of query.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const key = (eq < 0 ? part : part.slice(0, eq)).toLowerCase();
    const value = eq < 0 ? '' : safeDecode(part.slice(eq + 1));
    params.push([key.replace(/\.\d+$/, ''), value]);
  }

  const result = {
    ok: true,
    uri: text,
    infoHash: null,
    infoHashV2: null,
    name: null,
    length: null,
    trackers: [],
    webSeeds: [],
    peers: [],
    selectOnly: null,
  };

  for (const [key, value] of params) {
    if (key === 'xt') {
      const btih = /^urn:btih:(.+)$/i.exec(value);
      const btmh = /^urn:btmh:(1220[a-f0-9]{64})$/i.exec(value);
      if (btih) {
        const h = btih[1];
        if (/^[a-f0-9]{40}$/i.test(h)) result.infoHash = h.toLowerCase();
        else if (/^[a-z2-7]{32}$/i.test(h)) result.infoHash = base32ToHex(h);
        else return { ok: false, error: 'The info hash must be 40 hex or 32 base32 characters.' };
      } else if (btmh) {
        result.infoHashV2 = btmh[1].slice(4).toLowerCase();
      }
    } else if (key === 'dn') result.name = value;
    else if (key === 'xl') result.length = Number.isFinite(+value) ? +value : null;
    else if (key === 'tr' && value) result.trackers.push(value);
    else if ((key === 'ws' || key === 'as') && value) result.webSeeds.push(value);
    else if (key === 'x.pe' && value) result.peers.push(value);
    else if (key === 'so' && value) result.selectOnly = value;
  }

  if (!result.infoHash && !result.infoHashV2) {
    return { ok: false, error: 'This magnet link has no BitTorrent info hash (xt=urn:btih:...).' };
  }
  result.trackers = [...new Set(result.trackers)];
  result.webSeeds = [...new Set(result.webSeeds)];
  return result;
}

/** Find a magnet link inside command-line arguments or a URL list. */
export function findMagnetArg(argv = []) {
  return argv.find((a) => typeof a === 'string' && /^magnet:\?/i.test(a)) ?? null;
}

export function findTorrentFileArg(argv = []) {
  return argv.find((a) => typeof a === 'string' && /\.torrent$/i.test(a)) ?? null;
}
