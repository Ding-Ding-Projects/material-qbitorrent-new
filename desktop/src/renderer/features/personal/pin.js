// School mode PIN helpers. The PIN is only ever stored as a salted SHA-256 hash.
export const isValidPin = (pin) => typeof pin === 'string' && /^\d{4}$/.test(pin);

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  return toHex(await globalThis.crypto.subtle.digest('SHA-256', data));
}

export function makeSalt() {
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  return toHex(b);
}

export async function hashPin(pin, salt = '') {
  if (!isValidPin(pin)) throw new Error('The PIN must be exactly 4 digits.');
  return sha256Hex(`${salt}:${pin}`);
}

export async function verifyPin(pin, salt, hash) {
  if (!isValidPin(pin) || !hash) return false;
  return (await hashPin(pin, salt)) === hash;
}
