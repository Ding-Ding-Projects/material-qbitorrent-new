// server.properties parsing and serialising. Values stay raw (no escape processing) so a round trip is lossless.
export function parseProperties(text) {
  const values = {};
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const i = line.indexOf('=');
    if (i < 1) continue;
    values[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return values;
}

/** Writes values back. With a template, comments and key order are kept and unknown keys are appended. */
export function serializeProperties(values, template = '') {
  const left = { ...values };
  const out = [];
  for (const raw of String(template ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    const i = line.indexOf('=');
    if (!line || line.startsWith('#') || line.startsWith('!') || i < 1) { out.push(raw); continue; }
    const key = line.slice(0, i).trim();
    if (key in left) { out.push(`${key}=${left[key]}`); delete left[key]; }
    else out.push(raw);
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  for (const [k, v] of Object.entries(left)) out.push(`${k}=${v}`);
  return `${out.join('\n')}\n`;
}

const BOOL = (v) => (v === true || v === 'true' ? 'true' : 'false');
/** Checks and normalises the properties the editor exposes. Returns { values, errors }. */
export function sanitizeProperties(patch) {
  const values = {}; const errors = [];
  const num = (k, lo, hi) => { const n = Number(patch[k]); if (!Number.isInteger(n) || n < lo || n > hi) errors.push(`${k} must be a whole number from ${lo} to ${hi}.`); else values[k] = String(n); };
  const oneOf = (k, list) => { if (!list.includes(String(patch[k]))) errors.push(`${k} must be one of ${list.join(', ')}.`); else values[k] = String(patch[k]); };
  for (const k of Object.keys(patch)) {
    if (k === 'gamemode') oneOf(k, ['survival', 'creative', 'adventure', 'spectator']);
    else if (k === 'difficulty') oneOf(k, ['peaceful', 'easy', 'normal', 'hard']);
    else if (k === 'level-type') oneOf(k, ['minecraft:normal', 'minecraft:flat', 'minecraft:large_biomes', 'minecraft:amplified']);
    else if (k === 'max-players') num(k, 1, 1000);
    else if (k === 'server-port') num(k, 1024, 65535);
    else if (k === 'spawn-protection') num(k, 0, 64);
    else if (['pvp', 'generate-structures', 'online-mode', 'white-list', 'allow-flight'].includes(k)) values[k] = BOOL(patch[k]);
    else if (k === 'motd') values[k] = String(patch[k]).replace(/[\r\n]/g, ' ').slice(0, 120);
    else if (k === 'level-seed') values[k] = String(patch[k]).replace(/[\r\n]/g, '').slice(0, 64);
    else errors.push(`${k} is not an editable setting.`);
  }
  return { values, errors };
}
