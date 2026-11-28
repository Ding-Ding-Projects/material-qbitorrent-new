// Accessibility menu (title bar and palette): text size up to 200%, high contrast, larger targets, motion.
import { esc } from './dom.js';

export const TEXT_MIN = 85;
export const TEXT_MAX = 200;
export const TEXT_STEPS = [85, 100, 115, 130, 150, 175, 200];
export const clampText = (v) => Math.max(TEXT_MIN, Math.min(TEXT_MAX, Math.round(+v || 100)));
// Cycles to the next preset above the current size, wrapping back to the smallest.
export function nextTextSize(cur) {
  const c = clampText(cur);
  return TEXT_STEPS.find((s) => s > c) ?? TEXT_STEPS[0];
}

// ctx: { $, get(): appearance, set(patch): Promise, preview(patch) }
export function createA11yMenu({ $, get, set, preview }) {
  let opener = null;
  const el = () => document.getElementById('a11y-panel');
  const isOpen = () => !!el();
  function close({ restore = true } = {}) {
    el()?.remove();
    $('#btn-a11y')?.setAttribute('aria-expanded', 'false');
    if (restore && opener && document.contains(opener)) opener.focus();
    opener = null;
  }
  function draw() {
    const a = get();
    const p = el();
    const size = clampText(a.textSize ?? 100);
    p.innerHTML = `<h2>Accessibility</h2>
      <div class="a11y-row"><label for="a11y-size">Text size <b id="a11y-size-v">${size}%</b></label><input type="range" id="a11y-size" min="${TEXT_MIN}" max="${TEXT_MAX}" step="5" value="${size}" aria-valuetext="${size} percent"></div>
      <div class="a11y-row inline"><span id="a11y-hc-l">High contrast</span><button class="switch" role="switch" id="a11y-hc" aria-labelledby="a11y-hc-l" aria-checked="${!!a.highContrast}"></button></div>
      <div class="a11y-row inline"><span id="a11y-lt-l">Larger touch targets</span><button class="switch" role="switch" id="a11y-lt" aria-labelledby="a11y-lt-l" aria-checked="${!!a.largeTargets}"></button></div>
      <div class="a11y-row"><span id="a11y-m-l">Motion</span><div class="seg" role="group" aria-labelledby="a11y-m-l">${['system', 'on', 'off'].map((v) => `<button type="button" data-motion="${v}" aria-pressed="${(a.motion || 'system') === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div>
      <div class="a11y-foot"><button class="btn" id="a11y-reset">Reset accessibility</button><button class="btn ghost" id="a11y-close">Close</button></div>`;
    const range = p.querySelector('#a11y-size');
    range.oninput = () => { p.querySelector('#a11y-size-v').textContent = `${range.value}%`; preview({ textSize: +range.value }); };
    range.onchange = () => set({ textSize: +range.value }).then(draw);
    p.querySelector('#a11y-hc').onclick = () => set({ highContrast: !get().highContrast }).then(() => { draw(); p.querySelector('#a11y-hc').focus(); });
    p.querySelector('#a11y-lt').onclick = () => set({ largeTargets: !get().largeTargets }).then(() => { draw(); p.querySelector('#a11y-lt').focus(); });
    p.querySelectorAll('[data-motion]').forEach((b) => { b.onclick = () => set({ motion: b.dataset.motion }).then(() => { draw(); p.querySelector(`[data-motion="${b.dataset.motion}"]`).focus(); }); });
    p.querySelector('#a11y-reset').onclick = () => set({ textSize: 100, highContrast: false, largeTargets: false, motion: 'system' }).then(() => { draw(); p.querySelector('#a11y-reset').focus(); });
    p.querySelector('#a11y-close').onclick = () => close();
  }
  function open() {
    if (isOpen()) return close();
    opener = document.activeElement;
    const p = document.createElement('div');
    p.id = 'a11y-panel';
    p.className = 'a11y-panel';
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', 'Accessibility');
    document.body.appendChild(p);
    $('#btn-a11y')?.setAttribute('aria-expanded', 'true');
    draw();
    p.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
    p.querySelector('input, button')?.focus();
  }
  document.addEventListener('mousedown', (e) => { if (isOpen() && !e.target.closest('#a11y-panel, #btn-a11y')) close({ restore: false }); });
  return { open, close, isOpen };
}
export { esc };
