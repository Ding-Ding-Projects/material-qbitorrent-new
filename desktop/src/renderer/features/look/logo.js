// Pure helpers for the logo: size cap, square crop maths and the built-in logos.
export const MAX_LOGO_BYTES = 256 * 1024;
export const OUTPUT_SIZES = [128, 96, 64, 48];

const svgUrl = (inner, bg) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="${bg}"/>${inner}</svg>`)}`;
const stroke = 'fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
export const PRESET_LOGOS = [
  { id: 'arrow', label: 'Arrow', dataUrl: svgUrl(`<path ${stroke} d="M12 5v10m0 0-4-4m4 4 4-4M6 19h12"/>`, '#7C5CFF') },
  { id: 'wave', label: 'Wave', dataUrl: svgUrl(`<path ${stroke} d="M3 12c2-5 4-5 6 0s4 5 6 0 3-4 6-1"/>`, '#2FA6A0') },
  { id: 'bolt', label: 'Bolt', dataUrl: svgUrl(`<path fill="#1b1b1b" d="M13 3 5 13h6l-1 8 8-10h-6z"/>`, '#FFC83D') },
  { id: 'ring', label: 'Ring', dataUrl: svgUrl(`<circle cx="12" cy="12" r="5.5" ${stroke}/><circle cx="12" cy="12" r="1.5" fill="#fff"/>`, '#FF5470') },
  { id: 'peaks', label: 'Peaks', dataUrl: svgUrl(`<path ${stroke} d="m3 18 5-9 4 6 3-4 6 7z"/>`, '#2F7DD3') },
];

export function dataUrlBytes(url) {
  const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(String(url));
  if (!m) return -1;
  if (!m[1]) return decodeURIComponent(m[2]).length;
  const b = m[2]; const pad = b.endsWith('==') ? 2 : b.endsWith('=') ? 1 : 0;
  return Math.floor((b.length * 3) / 4) - pad;
}

// Only raster images and SVG as data URLs, within the cap.
export function validateLogoDataUrl(url) {
  if (typeof url !== 'string' || !/^data:image\/(?:png|jpeg|webp|gif|svg\+xml)[;,]/.test(url)) return { ok: false, error: 'The logo must be an image data URL.' };
  const n = dataUrlBytes(url);
  if (n < 0) return { ok: false, error: 'The logo data is malformed.' };
  if (n > MAX_LOGO_BYTES) return { ok: false, error: `The logo is ${Math.ceil(n / 1024)} KB; the limit is 256 KB.` };
  return { ok: true, bytes: n };
}

// Square crop rectangle in source pixels. zoom >= 1; panX/panY in [-1, 1] move the window.
export function cropRect(w, h, zoom = 1, panX = 0, panY = 0) {
  const side = Math.max(1, Math.min(w, h) / Math.max(1, zoom));
  const slackX = w - side; const slackY = h - side;
  const clamp = (v) => Math.min(1, Math.max(-1, v));
  return { sx: Math.round(slackX / 2 + (slackX / 2) * clamp(panX)), sy: Math.round(slackY / 2 + (slackY / 2) * clamp(panY)), size: Math.round(side) };
}
