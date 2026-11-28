// Pure Base64 helpers (no DOM). Work on Uint8Array so text and files share one path.
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

export function bytesToBase64(bytes, urlSafe = false, pad = true) {
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  let out = btoa(bin);
  if (urlSafe) out = out.replace(/\+/g, '-').replace(/\//g, '_');
  if (!pad) out = out.replace(/=+$/, '');
  return out;
}

// Accepts standard or URL-safe input, optional data URL prefix, whitespace and missing padding.
export function parseBase64(input) {
  let s = String(input ?? '').trim();
  let mime = '';
  const m = /^data:([^;,]*)((?:;[^;,]*)*),/i.exec(s);
  if (m) { mime = m[1] || ''; s = s.slice(m[0].length); }
  s = s.replace(/\s+/g, '');
  const bad = /[^A-Za-z0-9+/_\-=]/.exec(s);
  if (bad) throw new Error(`Invalid character "${bad[0]}" at position ${bad.index + 1}.`);
  if (/[+/]/.test(s) && /[-_]/.test(s)) throw new Error('Mixes standard (+ /) and URL-safe (- _) characters.');
  const eq = s.indexOf('=');
  if (eq !== -1 && !/^=*$/.test(s.slice(eq))) throw new Error('Padding "=" may only appear at the end.');
  const body = s.replace(/=+$/, '');
  if (body.length % 4 === 1) throw new Error('Invalid length: a Base64 string cannot have this many characters.');
  const std = body.replace(/-/g, '+').replace(/_/g, '/');
  const padded = std + '='.repeat((4 - (std.length % 4)) % 4);
  let bin;
  try { bin = atob(padded); } catch { throw new Error('Not valid Base64.'); }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime };
}

export function encodeText(text, { urlSafe = false, pad = true } = {}) {
  const bytes = enc.encode(text);
  return { output: bytesToBase64(bytes, urlSafe, pad), inBytes: bytes.length, outBytes: bytesToBase64(bytes, urlSafe, pad).length };
}

export function decodeText(input) {
  const { bytes, mime } = parseBase64(input);
  let text;
  try { text = dec.decode(bytes); } catch { throw new Error('Decoded bytes are not valid UTF-8 text. Use "Download decoded file" instead.'); }
  return { output: text, inBytes: String(input).length, outBytes: bytes.length, mime };
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}
