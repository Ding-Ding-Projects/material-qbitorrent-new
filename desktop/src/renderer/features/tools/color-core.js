// Pure colour maths: HEX, RGB, HSL, HSV, OKLCH and WCAG contrast.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const round = (x, d = 0) => { const p = 10 ** d; return Math.round(x * p) / p; };

export function parseHex(s) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s).trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
export function rgbToHex({ r, g, b }) {
  return `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
}
export function rgbToHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h: round(h, 1), s: round(s * 100, 1), l: round(l * 100, 1) };
}
export function hslToRgb({ h, s, l }) {
  s /= 100; l /= 100; h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
}
export function rgbToHsv({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; }
  return { h, s: mx ? d / mx : 0, v: mx };
}
export function hsvToRgb({ h, s, v }) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const hh = ((h % 360) + 360) % 360;
  const [r, g, b] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
}

const toLin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const fromLin = (c) => { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; return v * 255; };

export function rgbToOklch({ r, g, b }) {
  const lr = toLin(r), lg = toLin(g), lb = toLin(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { l: round(L, 4), c: round(C, 4), h: C < 1e-4 ? 0 : round(H, 2) };
}
export function oklchToRgb({ l, c, h }) {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lr = 4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_;
  const lg = -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_;
  const lb = -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_;
  return { r: clamp(Math.round(fromLin(clamp(lr, 0, 1))), 0, 255), g: clamp(Math.round(fromLin(clamp(lg, 0, 1))), 0, 255), b: clamp(Math.round(fromLin(clamp(lb, 0, 1))), 0, 255) };
}

export function relativeLuminance({ r, g, b }) { return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b); }
export function contrastRatio(a, b) {
  const x = relativeLuminance(a), y = relativeLuminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function wcagLevels(ratio) {
  return { aaNormal: ratio >= 4.5, aaLarge: ratio >= 3, aaaNormal: ratio >= 7, aaaLarge: ratio >= 4.5, ui: ratio >= 3 };
}

// Parsers for text fields. Return {r,g,b} or null.
const nums = (s) => (String(s).match(/-?\d*\.?\d+(?:e[-+]?\d+)?%?/gi) || []);
const num = (t) => parseFloat(t);
export function parseRgbText(s) {
  const n = nums(s); if (n.length < 3) return null;
  const v = n.slice(0, 3).map((t) => (t.endsWith('%') ? (num(t) / 100) * 255 : num(t)));
  return v.every((x) => Number.isFinite(x) && x >= 0 && x <= 255) ? { r: Math.round(v[0]), g: Math.round(v[1]), b: Math.round(v[2]) } : null;
}
export function parseHslText(s) {
  const n = nums(s); if (n.length < 3) return null;
  const [h, sa, l] = n.slice(0, 3).map(num);
  return [h, sa, l].every(Number.isFinite) && sa >= 0 && sa <= 100 && l >= 0 && l <= 100 ? hslToRgb({ h, s: sa, l }) : null;
}
export function parseOklchText(s) {
  const n = nums(s); if (n.length < 3) return null;
  let [l, c, h] = n.slice(0, 3).map(num);
  if (n[0].endsWith('%')) l /= 100;
  return [l, c, h].every(Number.isFinite) && l >= 0 && l <= 1 && c >= 0 ? oklchToRgb({ l, c, h }) : null;
}
export const fmtRgb = ({ r, g, b }) => `rgb(${r}, ${g}, ${b})`;
export const fmtHsl = (rgb) => { const { h, s, l } = rgbToHsl(rgb); return `hsl(${h}, ${s}%, ${l}%)`; };
export const fmtOklch = (rgb) => { const { l, c, h } = rgbToOklch(rgb); return `oklch(${round(l * 100, 2)}% ${c} ${h})`; };
