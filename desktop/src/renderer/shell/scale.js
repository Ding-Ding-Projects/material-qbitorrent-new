// Slider scales: a speed limit slider is logarithmic with 0 meaning "unlimited".
export const SLIDER_STEPS = 100;
export const LIMIT_MAX_KB = 1_000_000;
// position 0 = unlimited, 1..100 = 1 KB/s .. LIMIT_MAX_KB (log scale)
export function sliderToKb(pos, max = LIMIT_MAX_KB) {
  const p = Math.max(0, Math.min(SLIDER_STEPS, Math.round(Number(pos) || 0)));
  if (p === 0) return 0;
  return Math.max(1, Math.round(Math.pow(max, (p - 1) / (SLIDER_STEPS - 1))));
}
export function kbToSlider(kb, max = LIMIT_MAX_KB) {
  const n = Number(kb);
  if (!(n > 0)) return 0;
  let best = 1; let bestDiff = Infinity;
  for (let p = 1; p <= SLIDER_STEPS; p++) { const d = Math.abs(sliderToKb(p, max) - n); if (d < bestDiff) { best = p; bestDiff = d; } }
  return best;
}
export function describeKb(kb) {
  const n = Number(kb);
  if (!(n > 0)) return 'Unlimited';
  return n >= 1024 ? `${(n / 1024).toFixed(n >= 10240 ? 0 : 1)} MB/s` : `${n} KB/s`;
}
