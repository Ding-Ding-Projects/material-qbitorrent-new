// A small anchored popover for explanations. Not a toast: it sits next to the control it explains,
// closes on Escape or an outside click, and puts focus back where it came from.
import { esc } from './dom.js';

let current = null;

export function closePopover({ restore = true } = {}) {
  if (!current) return;
  const { el, opener, off } = current;
  current = null;
  off();
  el.remove();
  opener?.setAttribute?.('aria-expanded', 'false');
  if (restore && opener && document.contains(opener)) opener.focus();
}
export const popoverOpen = () => !!current;

function place(el, anchor) {
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth; const h = el.offsetHeight;
  const room = innerHeight - r.bottom - 12;
  const above = room < h && r.top > room;
  let top = above ? r.top - h - 8 : r.bottom + 8;
  top = Math.max(8, Math.min(top, innerHeight - h - 8));
  let left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
  el.style.top = `${top}px`;
  el.style.left = `${left}px`;
  el.dataset.side = above ? 'above' : 'below';
}

// sections: [{ h, text }]; foot: optional provenance line.
export function openPopover(anchor, { title, sections = [], foot = '', generic = false, id = '' } = {}) {
  closePopover({ restore: false });
  const el = document.createElement('div');
  el.className = 'popover';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `About: ${title}`);
  el.tabIndex = -1;
  if (id) el.dataset.for = id;
  el.innerHTML = `<div class="pop-head"><b>${esc(title)}</b><button type="button" class="iconbtn pop-x" aria-label="Close explanation"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    ${generic ? '<p class="pop-note">This setting is not in the shared explanation table yet, so the text below is only what the page itself says.</p>' : ''}
    <dl class="pop-body">${sections.map((s) => `<dt>${esc(s.h)}</dt><dd>${esc(s.text)}</dd>`).join('')}</dl>
    ${foot ? `<p class="pop-foot">${esc(foot)}</p>` : ''}`;
  document.body.appendChild(el);
  place(el, anchor);
  anchor.setAttribute?.('aria-expanded', 'true');
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePopover(); }
    else if (e.key === 'Tab' && el.contains(document.activeElement)) { const x = el.querySelector('.pop-x'); if (document.activeElement === x) { e.preventDefault(); el.focus(); } else { e.preventDefault(); x.focus(); } }
  };
  const onDown = (e) => { if (!el.contains(e.target) && !anchor.contains?.(e.target)) closePopover({ restore: false }); };
  const onMove = () => place(el, anchor);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('mousedown', onDown, true);
  addEventListener('resize', onMove);
  document.addEventListener('scroll', onMove, true);
  el.querySelector('.pop-x').onclick = () => closePopover();
  current = { el, opener: anchor, off: () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onDown, true); removeEventListener('resize', onMove); document.removeEventListener('scroll', onMove, true); } };
  el.focus({ preventScroll: true });
  return el;
}

export function explanationSections(e) {
  return [
    { h: 'What it does', text: e.does },
    { h: 'Default', text: e.def },
    { h: 'When to change it', text: e.when },
    { h: 'Risk', text: e.risk },
  ];
}
