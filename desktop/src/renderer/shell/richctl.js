// Rich controls for Settings: sliders paired with number entry, schedule time pickers and presets.
import { esc } from './dom.js';
import { sliderToKb, kbToSlider, describeKb, SLIDER_STEPS } from './scale.js';

// A speed limit: logarithmic slider (left end = unlimited) plus a number box. The number box keeps the id.
export function limitControl({ id, valueKb, label, max = 1_000_000, unlimitedText = 'Unlimited', minKb = 0 }) {
  const kb = valueKb > 0 ? valueKb : '';
  return `<div class="rc rc-limit" data-rc="limit" data-max="${max}"><input type="range" class="rc-slider" min="${minKb ? 1 : 0}" max="${SLIDER_STEPS}" step="1" value="${Math.max(minKb ? 1 : 0, kbToSlider(kb, max))}" aria-label="${esc(label)} slider" aria-valuetext="${esc(kb ? describeKb(kb) : unlimitedText)}">
    <input class="field rc-num" id="${id}" type="number" min="${minKb}" max="${max}" step="1" value="${kb}" placeholder="${esc(unlimitedText)}" aria-label="${esc(label)}"><span class="rc-unit">KB/s</span><output class="rc-read" for="${id}">${esc(kb ? describeKb(kb) : unlimitedText)}</output></div>`;
}
// A plain linear slider with number entry.
export function rangeControl({ id, value, min, max, step = 1, unit = '', label, emptyText = '', numMax = max }) {
  return `<div class="rc rc-range" data-rc="range"><input type="range" class="rc-slider" min="${min}" max="${max}" step="${step}" value="${Math.min(max, Math.max(min, +value || min))}" aria-label="${esc(label)} slider">
    <input class="field rc-num" id="${id}" type="number" min="${min}" max="${numMax}" step="any" value="${value ?? ''}" aria-label="${esc(label)}">${unit ? `<span class="rc-unit">${esc(unit)}</span>` : ''}${emptyText ? `<output class="rc-read" for="${id}">${esc(emptyText)}</output>` : ''}</div>`;
}
// Schedule: two native time pickers, preset buttons and a 24-hour band that shows the window.
export const TIME_PRESETS = [['Overnight', '00:00', '07:00'], ['Work hours', '09:00', '17:00'], ['Evening', '18:00', '23:00']];
export function timeWindow({ fromId, toId, from, to, label = 'Schedule' }) {
  return `<div class="rc rc-time" data-rc="time"><div class="rc-times"><label class="sr-only" for="${fromId}">${esc(label)} from</label><input class="field" id="${fromId}" type="time" step="900" value="${esc(from)}"><span aria-hidden="true">to</span><label class="sr-only" for="${toId}">${esc(label)} to</label><input class="field" id="${toId}" type="time" step="900" value="${esc(to)}"></div>
    <div class="rc-band" aria-hidden="true"><i></i></div><div class="chips rc-presets" role="group" aria-label="${esc(label)} presets">${TIME_PRESETS.map(([n, a, b]) => `<button type="button" class="chip" data-from="${a}" data-to="${b}">${n}</button>`).join('')}</div></div>`;
}
const mins = (t) => { const m = /^(\d\d):(\d\d)$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
// The band segments as [startPercent, widthPercent]; a window that wraps past midnight is two pieces.
export function bandSegments(from, to) {
  const a = mins(from); const b = mins(to);
  if (a == null || b == null || a === b) return [];
  const pa = (a / 1440) * 100; const pb = (b / 1440) * 100;
  return a < b ? [[pa, pb - pa]] : [[pa, 100 - pa], [0, pb]];
}

export function wireRich(root) {
  root.querySelectorAll('[data-rc="limit"]').forEach((box) => {
    if (box.dataset.wired) return; box.dataset.wired = '1';
    const s = box.querySelector('.rc-slider'); const n = box.querySelector('.rc-num'); const out = box.querySelector('.rc-read');
    const max = +box.dataset.max || 1_000_000;
    const show = () => { const kb = Number(n.value); const t = kb > 0 ? describeKb(kb) : 'Unlimited'; out.textContent = t; s.setAttribute('aria-valuetext', t); };
    s.addEventListener('input', () => { const kb = sliderToKb(s.value, max); n.value = kb > 0 ? kb : ''; show(); n.dispatchEvent(new Event('input', { bubbles: true })); });
    s.addEventListener('change', () => n.dispatchEvent(new Event('change', { bubbles: true })));
    n.addEventListener('input', () => { s.value = kbToSlider(n.value, max); show(); });
  });
  root.querySelectorAll('[data-rc="range"]').forEach((box) => {
    if (box.dataset.wired) return; box.dataset.wired = '1';
    const s = box.querySelector('.rc-slider'); const n = box.querySelector('.rc-num');
    s.addEventListener('input', () => { n.value = s.value; n.dispatchEvent(new Event('input', { bubbles: true })); });
    s.addEventListener('change', () => n.dispatchEvent(new Event('change', { bubbles: true })));
    n.addEventListener('input', () => { const v = parseFloat(n.value); if (Number.isFinite(v)) s.value = Math.min(+s.max, Math.max(+s.min, v)); });
  });
  root.querySelectorAll('[data-rc="time"]').forEach((box) => {
    if (box.dataset.wired) return; box.dataset.wired = '1';
    const [f, t] = box.querySelectorAll('input[type="time"]'); const band = box.querySelector('.rc-band');
    const paint = () => { band.innerHTML = bandSegments(f.value, t.value).map(([l, w]) => `<i style="left:${l}%;width:${w}%"></i>`).join(''); };
    f.addEventListener('input', paint); t.addEventListener('input', paint); paint();
    box.querySelector('.rc-presets').addEventListener('click', (e) => {
      const b = e.target.closest('[data-from]'); if (!b) return;
      f.value = b.dataset.from; t.value = b.dataset.to; paint();
      f.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });
}
