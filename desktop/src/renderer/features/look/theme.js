// Pure helpers for the appearance editor: tokens, theme validation, selectors and generated CSS.
export const COLOR_TOKENS = [
  ['--accent', 'Accent'], ['--accent-on', 'Text on accent'], ['--up', 'Upload colour'], ['--ok', 'Good / download'], ['--err', 'Error / down'],
  ['--bg', 'Background'], ['--surface', 'Surface'], ['--surface-high', 'Surface (raised)'], ['--surface-top', 'Surface (top)'],
  ['--outline', 'Outline'], ['--text', 'Text'], ['--muted', 'Muted text'],
];
export const RADIUS_BASE = { '--r-xl': 28, '--r-l': 20, '--r-m': 16, '--r-s': 12 };
export const FONTS = ['Inter', 'system-ui', 'Segoe UI', 'Arial', 'Helvetica', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Courier New', 'Consolas', 'Cascadia Code'];
export const DENSITIES = { compact: 60, comfortable: 76, spacious: 92 };
export const FORMAT = 'mqb-theme';
export const VERSION = 1;

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const SAFE_SELECTOR = /^[A-Za-z0-9_\-#.:>\s()+~*\\]+$/;
export const isHex = (v) => typeof v === 'string' && HEX.test(v);
const isRadius = (v) => typeof v === 'string' && /^\d{1,3}(?:px|%)$/.test(v) && parseInt(v, 10) <= 999;
export const isSafeSelector = (s) => typeof s === 'string' && s.length > 0 && s.length <= 240 && SAFE_SELECTOR.test(s);

export function emptyTheme(name = 'My theme') { return { name, colors: {}, radiusScale: 1, font: null, density: null, elements: {} }; }

// Returns { ok, theme, errors }. Unknown keys are dropped; invalid values are reported, never applied.
export function validateTheme(input) {
  const errors = [];
  let o = input;
  if (typeof input === 'string') { try { o = JSON.parse(input); } catch { return { ok: false, theme: null, errors: ['The file is not valid JSON.'] }; } }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, theme: null, errors: ['A theme must be a JSON object.'] };
  if (o.format !== undefined && o.format !== FORMAT) errors.push(`Unexpected format "${String(o.format).slice(0, 40)}".`);
  if (typeof o.version === 'number' && o.version > VERSION) errors.push('This theme was made by a newer version.');
  const t = emptyTheme();
  if (typeof o.name !== 'string' || !o.name.trim()) errors.push('The theme needs a name.');
  else t.name = o.name.trim().slice(0, 60);
  const known = new Set(COLOR_TOKENS.map(([k]) => k));
  for (const [k, v] of Object.entries(o.colors || {})) {
    if (!known.has(k)) { errors.push(`Unknown colour token ${String(k).slice(0, 30)}.`); continue; }
    if (!isHex(v)) { errors.push(`${k} must be a hex colour such as #7C5CFF.`); continue; }
    t.colors[k] = v;
  }
  if (o.radiusScale !== undefined) {
    if (typeof o.radiusScale !== 'number' || !(o.radiusScale >= 0 && o.radiusScale <= 3)) errors.push('radiusScale must be a number from 0 to 3.');
    else t.radiusScale = o.radiusScale;
  }
  if (o.font !== undefined && o.font !== null) {
    if (typeof o.font !== 'string' || !FONTS.includes(o.font)) errors.push('The font is not in the system font list.');
    else t.font = o.font;
  }
  if (o.density !== undefined && o.density !== null) {
    if (!(o.density in DENSITIES)) errors.push('density must be compact, comfortable or spacious.');
    else t.density = o.density;
  }
  for (const [sel, e] of Object.entries(o.elements || {})) {
    if (!isSafeSelector(sel)) { errors.push(`Unsafe selector ${JSON.stringify(String(sel).slice(0, 40))}.`); continue; }
    const clean = {};
    if (e && e.color != null) { if (isHex(e.color)) clean.color = e.color; else errors.push(`${sel}: colour must be hex.`); }
    if (e && e.background != null) { if (isHex(e.background)) clean.background = e.background; else errors.push(`${sel}: background must be hex.`); }
    if (e && e.radius != null) { if (isRadius(e.radius)) clean.radius = e.radius; else errors.push(`${sel}: radius must look like 12px.`); }
    if (Object.keys(clean).length) t.elements[sel] = clean;
  }
  return { ok: errors.length === 0, theme: t, errors };
}

export function exportTheme(theme) { return JSON.stringify({ format: FORMAT, version: VERSION, ...theme }, null, 2); }

// CSS custom properties a theme sets on :root.
export function themeVars(theme) {
  const v = { ...theme.colors };
  const s = theme.radiusScale ?? 1;
  if (s !== 1) for (const [k, px] of Object.entries(RADIUS_BASE)) v[k] = `${Math.round(px * s)}px`;
  if (theme.font) v['--font'] = `'${theme.font}', system-ui, sans-serif`;
  if (theme.density) v['--row-h'] = `${DENSITIES[theme.density]}px`;
  return v;
}

// Stylesheet for per-element edits. Values are validated first, so nothing can break out of a rule.
export function elementCss(elements) {
  return Object.entries(elements || {}).filter(([s]) => isSafeSelector(s)).map(([sel, e]) => {
    const d = [];
    if (isHex(e.color)) d.push(`color:${e.color}!important`);
    if (isHex(e.background)) d.push(`background:${e.background}!important`);
    if (isRadius(e.radius)) d.push(`border-radius:${e.radius}!important`);
    return d.length ? `${sel}{${d.join(';')}}` : '';
  }).filter(Boolean).join('\n');
}

const cssEscape = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, (c) => `\\${c}`);
const VOLATILE = /^(?:active|open|on|off|selected|hover|focus|focused|hidden|show|shown|is-.*|has-.*|motion|dragging|loading)$/;

// Builds a stable selector for an element: an id if there is one, otherwise a short path of
// tag.class:nth-of-type steps up to the nearest ancestor with an id (or four levels).
// Works on anything shaped like a DOM element (tagName, id, classList, parentElement, children).
export function buildSelector(el, { maxDepth = 4 } = {}) {
  const parts = [];
  let cur = el;
  for (let depth = 0; cur && cur.tagName && depth < maxDepth; depth++) {
    const tag = cur.tagName.toLowerCase();
    if (tag === 'html' || tag === 'body') break;
    if (cur.id && /^[A-Za-z][\w-]*$/.test(cur.id)) { parts.unshift(`#${cssEscape(cur.id)}`); break; }
    let step = tag;
    const cls = [...(cur.classList || [])].filter((c) => !VOLATILE.test(c) && /^[A-Za-z_][\w-]*$/.test(c)).slice(0, 2);
    if (cls.length) step += cls.map((c) => `.${cssEscape(c)}`).join('');
    const parent = cur.parentElement;
    if (parent && parent.children) {
      const sibs = [...parent.children].filter((s) => s.tagName === cur.tagName);
      if (sibs.length > 1) step += `:nth-of-type(${sibs.indexOf(cur) + 1})`;
    }
    parts.unshift(step);
    cur = cur.parentElement;
  }
  return parts.join(' > ');
}
