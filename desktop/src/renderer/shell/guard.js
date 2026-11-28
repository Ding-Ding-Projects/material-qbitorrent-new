// Live form validation: inline messages under each field and a primary button that is disabled
// with its reason stated, never silently.
import { CHECKS } from './validate.js';

const ensureMsg = (input) => {
  const host = input.closest('.ctl, .row2, label, .fld') || input.parentElement;
  const id = `${input.id || `f${Math.random().toString(36).slice(2, 7)}`}-msg`;
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('p');
    el.id = id; el.className = 'field-msg'; el.hidden = true;
    el.setAttribute('role', 'alert');
    (host?.closest('.setting') && host.closest('.ctl') ? host.closest('.ctl') : host).insertAdjacentElement('afterend', el);
  }
  const d = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
  if (!d.includes(id)) input.setAttribute('aria-describedby', [...d, id].join(' '));
  return el;
};

// fields: [{ el | sel, kind, opts, optional }]   buttons: elements to disable
export function guard({ root = document, fields, buttons = [], reasonLabel = 'Fix this first' }) {
  const items = fields.map((f) => ({ ...f, el: f.el || root.querySelector(f.sel) })).filter((f) => f.el);
  const why = document.createElement('span');
  why.className = 'why'; why.setAttribute('role', 'status');
  const btns = buttons.map((b) => (typeof b === 'string' ? root.querySelector(b) : b)).filter(Boolean);
  if (btns[0]) btns[0].insertAdjacentElement('afterend', why);
  const run = (item, show) => {
    const raw = item.el.type === 'checkbox' ? item.el.checked : item.el.value;
    const r = CHECKS[item.kind] ? CHECKS[item.kind](raw, { ...item.opts, required: item.opts?.required ?? !item.optional }) : { ok: true, message: '' };
    const msg = ensureMsg(item.el);
    const shown = show && !r.ok;
    item.el.setAttribute('aria-invalid', String(!r.ok));
    item.el.classList.toggle('invalid', shown);
    msg.hidden = !shown; msg.textContent = shown ? r.message : '';
    return r;
  };
  const update = (showAll = false) => {
    let first = '';
    for (const it of items) {
      const touched = it.touched || showAll;
      const r = run(it, touched);
      if (!r.ok && !first) first = r.message;
    }
    for (const b of btns) { b.disabled = !!first; b.title = first ? `${reasonLabel}: ${first}` : ''; if (first) b.setAttribute('aria-describedby', why.id ||= `why${Math.random().toString(36).slice(2, 7)}`); else b.removeAttribute('aria-describedby'); }
    why.textContent = first ? `${reasonLabel}: ${first}` : '';
    why.hidden = !first;
    return first;
  };
  for (const it of items) {
    const touch = () => { it.touched = true; update(); };
    it.el.addEventListener('input', touch);
    it.el.addEventListener('change', touch);
    it.el.addEventListener('blur', () => { it.touched = true; update(); });
  }
  update(false);
  return { update, problem: () => update(false), items };
}

// Validates a single field in place and reports whether the value may be saved (used for auto-saving fields).
export function checkField(input, kind, opts = {}) {
  const r = (CHECKS[kind] || (() => ({ ok: true, message: '' })))(input.value, opts);
  const msg = ensureMsg(input);
  input.setAttribute('aria-invalid', String(!r.ok));
  input.classList.toggle('invalid', !r.ok);
  msg.hidden = r.ok; msg.textContent = r.ok ? '' : r.message;
  return r;
}
