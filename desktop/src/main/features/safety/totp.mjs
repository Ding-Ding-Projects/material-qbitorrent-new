// RFC 4648 base32, RFC 4226 HOTP and RFC 6238 TOTP, plus otpauth:// URI parsing and building.
import { createHmac, randomBytes } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const HASHES = { SHA1: 'sha1', SHA256: 'sha256', SHA512: 'sha512' };

export function base32Encode(buf) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  const clean = String(text).toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
  if (!clean) throw new Error('The secret is empty.');
  let bits = 0; let value = 0; const out = [];
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error('The secret must use the letters A-Z and digits 2-7.');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export function hotp(secret, counter, { digits = 6, algorithm = 'SHA1' } = {}) {
  const hash = HASHES[String(algorithm).toUpperCase()];
  if (!hash) throw new Error('Unsupported algorithm.');
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac(hash, secret).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export function totp(secret, timeSeconds = Date.now() / 1000, { digits = 6, period = 30, algorithm = 'SHA1' } = {}) {
  return hotp(secret, Math.floor(timeSeconds / period), { digits, algorithm });
}

// Accepts the code for the current step and `window` steps either side.
export function verifyTotp(secret, code, timeSeconds = Date.now() / 1000, opts = {}, window = 1) {
  const want = String(code).replace(/\s/g, '');
  if (!/^\d{6,8}$/.test(want)) return false;
  const period = opts.period || 30;
  for (let d = -window; d <= window; d++) {
    if (totp(secret, timeSeconds + d * period, opts) === want) return true;
  }
  return false;
}

export function generateSecret(bytes = 20) { return base32Encode(randomBytes(bytes)); }

export function normalizeAccount(a) {
  const secret = base32Encode(base32Decode(a.secret));
  const digits = Number(a.digits || 6);
  const period = Number(a.period || 30);
  const algorithm = String(a.algorithm || 'SHA1').toUpperCase();
  if (!(digits >= 6 && digits <= 8)) throw new Error('Digits must be 6 to 8.');
  if (!(period >= 5 && period <= 300)) throw new Error('Period must be 5 to 300 seconds.');
  if (!HASHES[algorithm]) throw new Error('Algorithm must be SHA1, SHA256 or SHA512.');
  return { issuer: String(a.issuer || '').slice(0, 80), label: String(a.label || '').slice(0, 120) || 'Account', secret, digits, period, algorithm };
}

export function parseOtpauth(uri) {
  let u;
  try { u = new URL(String(uri).trim()); } catch { throw new Error('That is not an otpauth:// link.'); }
  if (u.protocol !== 'otpauth:' || u.hostname !== 'totp') throw new Error('Only otpauth://totp/ links are supported.');
  const path = decodeURIComponent(u.pathname.replace(/^\//, ''));
  const idx = path.indexOf(':');
  const pathIssuer = idx >= 0 ? path.slice(0, idx).trim() : '';
  const label = (idx >= 0 ? path.slice(idx + 1) : path).trim();
  const p = u.searchParams;
  if (!p.get('secret')) throw new Error('The link has no secret.');
  return normalizeAccount({ issuer: p.get('issuer') || pathIssuer, label, secret: p.get('secret'), digits: p.get('digits') || 6, period: p.get('period') || 30, algorithm: p.get('algorithm') || 'SHA1' });
}

export function buildOtpauth({ issuer, label, secret, digits = 6, period = 30, algorithm = 'SHA1' }) {
  const name = issuer ? `${encodeURIComponent(issuer)}:${encodeURIComponent(label)}` : encodeURIComponent(label);
  const q = new URLSearchParams({ secret, ...(issuer ? { issuer } : {}), algorithm, digits: String(digits), period: String(period) });
  return `otpauth://totp/${name}?${q.toString()}`;
}
