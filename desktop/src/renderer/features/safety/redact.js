// Removes secret-looking settings keys (at any depth) before settings are shown, stored or exported.
export const SECRET_KEY = /pass|token|secret|enc/i;

export function stripSecrets(value) {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (!SECRET_KEY.test(k)) out[k] = stripSecrets(v);
    return out;
  }
  return value;
}
