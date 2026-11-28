// Panel sizes and docking: pure clamping plus load/save of the persisted layout.
export const LAYOUT_KEY = 'mqb.panels';
export const LIMITS = {
  details: { w: [300, 760], h: [160, 560] },
  drawer: { w: [320, 720] },
};
export const DEFAULT_LAYOUT = { details: { dock: 'right', w: 380, h: 280 }, drawer: { w: 400 } };

const num = (v, fallback) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : fallback);
// Keeps a size inside its limits and never more than `share` of the viewport.
export function clampSize(value, [min, max], viewport = Infinity, share = 0.7, fallback = min) {
  const v = num(value, fallback);
  const cap = Math.max(min, Math.min(max, Math.floor(viewport * share)));
  return Math.round(Math.max(min, Math.min(cap, v)));
}
export function normalizeLayout(raw, viewport = { w: Infinity, h: Infinity }) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = r.details || {}; const w = r.drawer || {};
  return {
    details: {
      dock: d.dock === 'bottom' ? 'bottom' : 'right',
      w: clampSize(d.w, LIMITS.details.w, viewport.w, 0.6, DEFAULT_LAYOUT.details.w),
      h: clampSize(d.h, LIMITS.details.h, viewport.h, 0.6, DEFAULT_LAYOUT.details.h),
    },
    drawer: { w: clampSize(w.w, LIMITS.drawer.w, viewport.w, 0.9, DEFAULT_LAYOUT.drawer.w) },
  };
}
export function loadLayout(storage, viewport) {
  let raw = null;
  try { raw = JSON.parse(storage?.getItem(LAYOUT_KEY) || 'null'); } catch { raw = null; }
  return normalizeLayout(raw, viewport);
}
export function saveLayout(storage, layout) { try { storage?.setItem(LAYOUT_KEY, JSON.stringify(layout)); return true; } catch { return false; } }
export const resetLayout = (storage) => { try { storage?.removeItem(LAYOUT_KEY); } catch { /* storage off */ } return normalizeLayout(null); };

// Keyboard: Arrow keys grow or shrink in `step` pixels (Shift = 4x), Home/End jump to the limits.
// `grow` is the direction that enlarges the panel for this separator (left for a right dock, up for a bottom dock).
export function keySize(current, key, [min, max], { shift = false, step = 16, growKey, shrinkKey } = {}) {
  const s = shift ? step * 4 : step;
  if (key === growKey) return Math.min(max, current + s);
  if (key === shrinkKey) return Math.max(min, current - s);
  if (key === 'Home') return min;
  if (key === 'End') return max;
  return current;
}
// Size from a pointer position while dragging a separator.
export function dragSize(start, delta, sign, limits, viewport, share) { return clampSize(start + sign * delta, limits, viewport, share); }
