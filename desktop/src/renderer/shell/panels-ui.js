// Resizable, dockable panels: the details panel (right or bottom) and the notification centre.
// Drag a separator or use the arrow keys (Shift = bigger steps, Home/End = limits). Sizes persist.
import { LIMITS, loadLayout, saveLayout, resetLayout, keySize, dragSize, clampSize } from './panels.js';

export function createPanels({ $, storage = globalThis.localStorage, announce = () => {} }) {
  const vp = () => ({ w: innerWidth, h: innerHeight });
  let layout = loadLayout(storage, vp());
  const root = document.documentElement;
  const view = () => $('#view-transfers');

  function apply() {
    root.style.setProperty('--details-w', `${layout.details.w}px`);
    root.style.setProperty('--details-h', `${layout.details.h}px`);
    root.style.setProperty('--drawer-w', `${layout.drawer.w}px`);
    view()?.classList.toggle('dock-bottom', layout.details.dock === 'bottom');
    const b = $('#btn-dock');
    if (b) { b.setAttribute('aria-pressed', layout.details.dock === 'bottom'); b.title = layout.details.dock === 'bottom' ? 'Details panel is at the bottom. Click to dock it on the right.' : 'Details panel is on the right. Click to dock it at the bottom.'; b.setAttribute('aria-label', 'Dock the details panel at the bottom'); }
    place();
  }
  const save = () => saveLayout(storage, layout);

  function mkGrip(id, label) {
    const g = document.createElement('div');
    g.className = 'grip'; g.id = id; g.tabIndex = 0; g.setAttribute('role', 'separator'); g.setAttribute('aria-label', label); g.hidden = true;
    document.body.appendChild(g);
    return g;
  }
  const dGrip = mkGrip('details-grip', 'Resize the details panel');
  const nGrip = mkGrip('drawer-grip', 'Resize the notification centre');

  function visible(el) { if (!el || el.hidden || el.closest('[hidden]')) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getBoundingClientRect().width > 0; }
  function place() {
    const d = $('#details'); const n = $('#drawer');
    const bottom = layout.details.dock === 'bottom';
    const show = visible(d) && $('#view-transfers')?.classList.contains('active') && !document.querySelector('.view.active:not(#view-transfers)');
    dGrip.hidden = !show;
    if (show) {
      const r = d.getBoundingClientRect();
      dGrip.dataset.o = bottom ? 'h' : 'v';
      dGrip.setAttribute('aria-orientation', bottom ? 'horizontal' : 'vertical');
      const lim = bottom ? LIMITS.details.h : LIMITS.details.w; const now = bottom ? layout.details.h : layout.details.w;
      dGrip.setAttribute('aria-valuemin', lim[0]); dGrip.setAttribute('aria-valuemax', lim[1]); dGrip.setAttribute('aria-valuenow', now);
      dGrip.setAttribute('aria-valuetext', `${now} pixels ${bottom ? 'tall' : 'wide'}, docked ${bottom ? 'at the bottom' : 'on the right'}`);
      Object.assign(dGrip.style, bottom ? { left: `${r.left}px`, top: `${r.top - 9}px`, width: `${r.width}px`, height: '12px' } : { left: `${r.left - 9}px`, top: `${r.top}px`, width: '12px', height: `${r.height}px` });
    }
    nGrip.hidden = !visible(n);
    if (!nGrip.hidden) {
      const r = n.getBoundingClientRect();
      nGrip.dataset.o = 'v'; nGrip.setAttribute('aria-orientation', 'vertical');
      nGrip.setAttribute('aria-valuemin', LIMITS.drawer.w[0]); nGrip.setAttribute('aria-valuemax', LIMITS.drawer.w[1]); nGrip.setAttribute('aria-valuenow', layout.drawer.w);
      nGrip.setAttribute('aria-valuetext', `${layout.drawer.w} pixels wide`);
      Object.assign(nGrip.style, { left: `${r.left - 6}px`, top: `${r.top}px`, width: '12px', height: `${r.height}px` });
    }
  }

  // Which axis and limits does this grip control?
  const spec = (g) => {
    if (g === nGrip) return { key: 'drawer', axis: 'w', limits: LIMITS.drawer.w, sign: -1, share: 0.9, grow: 'ArrowLeft', shrink: 'ArrowRight' };
    return layout.details.dock === 'bottom'
      ? { key: 'details', axis: 'h', limits: LIMITS.details.h, sign: -1, share: 0.6, grow: 'ArrowUp', shrink: 'ArrowDown', vertical: true }
      : { key: 'details', axis: 'w', limits: LIMITS.details.w, sign: -1, share: 0.6, grow: 'ArrowLeft', shrink: 'ArrowRight' };
  };
  const set = (s, v) => { layout[s.key][s.axis] = clampSize(v, s.limits, s.vertical ? innerHeight : innerWidth, s.share); apply(); };
  const unit = (s) => (s.axis === 'h' ? 'tall' : 'wide');

  for (const g of [dGrip, nGrip]) {
    g.addEventListener('keydown', (e) => {
      const s = spec(g);
      const cur = layout[s.key][s.axis];
      if (e.key === 'Enter' && g === dGrip) { e.preventDefault(); setDock(layout.details.dock === 'bottom' ? 'right' : 'bottom'); return; }
      const next = keySize(cur, e.key, s.limits, { shift: e.shiftKey, growKey: s.grow, shrinkKey: s.shrink });
      if (next === cur && !['Home', 'End'].includes(e.key)) return;
      e.preventDefault(); set(s, next); save(); announce(`${layout[s.key][s.axis]} pixels ${unit(s)}`);
    });
    g.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const s = spec(g); const start = layout[s.key][s.axis]; const from = s.vertical ? e.clientY : e.clientX;
      g.setPointerCapture(e.pointerId); g.classList.add('drag');
      const move = (ev) => { const d = (s.vertical ? ev.clientY : ev.clientX) - from; set(s, dragSize(start, d, s.sign, s.limits, s.vertical ? innerHeight : innerWidth, s.share)); };
      const up = () => { g.classList.remove('drag'); g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); save(); };
      g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    });
    g.addEventListener('dblclick', () => { const s = spec(g); set(s, resetLayout({ removeItem() {} })[s.key][s.axis]); save(); });
  }

  function setDock(dock) { layout.details.dock = dock === 'bottom' ? 'bottom' : 'right'; apply(); save(); announce(`Details panel docked ${layout.details.dock === 'bottom' ? 'at the bottom' : 'on the right'}`); }
  function reset() { layout = resetLayout(storage); apply(); announce('Panel sizes and position reset'); }

  const ro = new ResizeObserver(() => place());
  for (const sel of ['#details', '#drawer', '#view-transfers']) { const el = $(sel); if (el) ro.observe(el); }
  new MutationObserver((muts) => { if (muts.every((m) => m.target === dGrip || m.target === nGrip)) return; place(); }).observe(document.body, { attributes: true, attributeFilter: ['hidden', 'class'], subtree: true, childList: false });
  addEventListener('resize', () => { layout = { ...layout, details: { ...layout.details, w: clampSize(layout.details.w, LIMITS.details.w, innerWidth, 0.6), h: clampSize(layout.details.h, LIMITS.details.h, innerHeight, 0.6) }, drawer: { w: clampSize(layout.drawer.w, LIMITS.drawer.w, innerWidth, 0.9) } }; apply(); });
  apply();
  return { setDock, reset, apply, place, get layout() { return layout; }, grips: { details: dGrip, drawer: nGrip } };
}
