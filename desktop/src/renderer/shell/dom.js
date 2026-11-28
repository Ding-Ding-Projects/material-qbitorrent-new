// Small DOM helpers shared by the shell modules.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const svg = (d, extra = '') => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true" ${extra}><path d="${d}"/></svg>`;
const FOCUSABLE = 'button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), select, textarea, [tabindex]:not([tabindex="-1"])';

// Keeps Tab inside a dialog.
export function trapFocus(root) {
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const list = [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (!list.length) return;
    const first = list[0]; const last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}
export const motionOn = () => document.documentElement.classList.contains('motion');
export const anyModalOpen = () => !![...document.querySelectorAll('.scrim')].find((s) => !s.hidden);
