// A small guided form dialog used by quick add and the rule editors.
// Every field validates live; the primary button is disabled and the reason is written next to it.
import { esc, trapFocus } from './dom.js';
import { CHECKS } from './validate.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
let open = null;

export const formOpen = () => !!open;
export function closeForm({ restore = true } = {}) {
  if (!open) return;
  const { scrim, returnTo } = open;
  open = null;
  scrim.remove();
  if (restore && returnTo && document.contains(returnTo)) returnTo.focus();
}

function fieldHtml(f, v) {
  const id = `qa-${f.id}`;
  const lab = `<label for="${id}">${esc(f.label)}${f.optional ? ' <span class="opt">(optional)</span>' : ''}</label>`;
  const hint = f.hint ? `<p class="help" id="${id}-hint">${esc(f.hint)}</p>` : '';
  const msg = `<p class="field-msg" id="${id}-msg" role="alert" hidden></p>`;
  const desc = `aria-describedby="${f.hint ? `${id}-hint ` : ''}${id}-msg"`;
  let ctl = '';
  switch (f.type) {
    case 'select': ctl = `<select class="field" id="${id}" ${desc}>${f.options.map(([val, l]) => `<option value="${esc(val)}" ${val === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`; break;
    case 'switch': return `<div class="qa-field" data-f="${f.id}"><div class="qa-sw"><span id="${id}-l">${esc(f.label)}</span><button type="button" class="switch" role="switch" id="${id}" aria-checked="${!!v}" aria-labelledby="${id}-l"></button></div>${hint}</div>`;
    case 'textarea': ctl = `<textarea class="field" id="${id}" rows="3" spellcheck="false" placeholder="${esc(f.placeholder || '')}" ${desc}>${esc(v ?? '')}</textarea>`; break;
    case 'days': return `<div class="qa-field" data-f="${f.id}"><span class="lbl" id="${id}-l">${esc(f.label)}</span><div class="chips" id="${id}" role="group" aria-labelledby="${id}-l">${DAYS.map((d, i) => `<button type="button" class="chip" data-d="${i}" aria-pressed="${(v || []).includes(i)}">${d}</button>`).join('')}</div>${hint}${msg}</div>`;
    case 'torrents': return `<div class="qa-field" data-f="${f.id}"><span class="lbl" id="${id}-l">${esc(f.label)}</span><div class="qa-list" id="${id}" role="group" aria-labelledby="${id}-l">${f.options.length ? f.options.map(([val, l]) => `<label class="check"><input type="checkbox" value="${esc(val)}" ${(v || []).includes(val) ? 'checked' : ''}>${esc(l)}</label>`).join('') : '<p class="help">No torrents yet. Add one first, then come back.</p>'}</div>${hint}${msg}</div>`;
    case 'time': ctl = `<input class="field" id="${id}" type="time" step="900" value="${esc(v ?? '')}" ${desc}>`; break;
    default: ctl = `<input class="field" id="${id}" type="text" ${f.type === 'number' ? 'inputmode="decimal"' : ''} spellcheck="false" placeholder="${esc(f.placeholder || '')}" value="${esc(v ?? '')}" ${desc}>`;
  }
  const browse = f.browse ? `<button type="button" class="btn" data-browse="${f.id}">Browse</button>` : '';
  return `<div class="qa-field" data-f="${f.id}">${lab}<div class="ctl">${ctl}${browse}</div>${hint}${msg}</div>`;
}

// spec: { title, lead, fields, submit, onSubmit(values) -> {ok, error}, returnTo, example }
export function openForm(spec) {
  closeForm({ restore: false });
  const scrim = document.createElement('div');
  scrim.className = 'scrim'; scrim.id = 'qa-scrim';
  const vals = {};
  for (const f of spec.fields) vals[f.id] = f.value;
  scrim.innerHTML = `<form class="dialog qa-dialog" role="dialog" aria-modal="true" aria-labelledby="qa-title" novalidate>
    <h2 id="qa-title">${esc(spec.title)}</h2>${spec.lead ? `<p class="lead">${esc(spec.lead)}</p>` : ''}
    <div class="qa-fields">${spec.fields.map((f) => fieldHtml(f, vals[f.id])).join('')}</div>
    <p class="err-msg" id="qa-error" role="alert" hidden></p>
    <footer><span class="why" id="qa-why" role="status"></span><button type="button" class="btn ghost" id="qa-cancel">Cancel</button><button type="submit" class="btn primary" id="qa-submit" disabled>${esc(spec.submit || 'Save')}</button></footer></form>`;
  document.body.appendChild(scrim);
  const form = scrim.querySelector('form');
  trapFocus(form);
  const q = (id) => form.querySelector(`#qa-${id}`);
  const read = () => {
    const out = {};
    for (const f of spec.fields) {
      const el = q(f.id);
      if (!el) continue;
      if (f.type === 'switch') out[f.id] = el.getAttribute('aria-checked') === 'true';
      else if (f.type === 'days') out[f.id] = [...el.querySelectorAll('[aria-pressed="true"]')].map((b) => +b.dataset.d);
      else if (f.type === 'torrents') out[f.id] = [...el.querySelectorAll('input:checked')].map((i) => i.value);
      else out[f.id] = el.value;
    }
    return out;
  };
  const touched = new Set();
  const update = () => {
    const values = read();
    let first = '';
    for (const f of spec.fields) {
      const wrap = form.querySelector(`[data-f="${f.id}"]`);
      const on = !f.when || f.when(values);
      wrap.hidden = !on;
      if (!on) continue;
      let r = { ok: true, message: '' };
      if (f.check && CHECKS[f.check]) r = CHECKS[f.check](values[f.id], { ...(f.opts || {}), required: !f.optional && (f.opts?.required ?? true), label: f.label });
      else if (f.type === 'days') r = values[f.id].length ? r : { ok: false, message: `${f.label}: pick at least one day.` };
      else if (f.type === 'torrents') r = values[f.id].length ? r : { ok: false, message: 'Pick at least one torrent.' };
      else if (f.type === 'select' || f.type === 'switch') r = { ok: true, message: '' };
      else if (!f.optional && !String(values[f.id] ?? '').trim()) r = { ok: false, message: `${f.label} is required.` };
      if (r.ok && f.also) { const extra = f.also(values); if (extra) r = { ok: false, message: extra }; }
      const el = q(f.id); const msg = form.querySelector(`#qa-${f.id}-msg`);
      const show = touched.has(f.id) && !r.ok;
      if (el && el.setAttribute) { el.setAttribute('aria-invalid', String(!r.ok)); el.classList?.toggle('invalid', show); }
      if (msg) { msg.hidden = !show; msg.textContent = show ? r.message : ''; }
      if (!r.ok && !first) first = r.message;
    }
    const btn = q('submit') || form.querySelector('#qa-submit');
    btn.disabled = !!first;
    btn.title = first ? `Fix this first: ${first}` : '';
    form.querySelector('#qa-why').textContent = first ? `Save is off. ${first}` : '';
    return { first, values };
  };
  form.addEventListener('input', (e) => { const w = e.target.closest('[data-f]'); if (w) touched.add(w.dataset.f); update(); });
  form.addEventListener('change', (e) => { const w = e.target.closest('[data-f]'); if (w) touched.add(w.dataset.f); update(); });
  form.addEventListener('focusout', (e) => { const w = e.target.closest?.('[data-f]'); if (w) { touched.add(w.dataset.f); update(); } });
  form.addEventListener('click', async (e) => {
    const sw = e.target.closest('.switch'); if (sw) { sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') !== 'true'); touched.add(sw.closest('[data-f]').dataset.f); update(); return; }
    const chip = e.target.closest('[data-d]'); if (chip) { chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') !== 'true'); touched.add('days'); update(); return; }
    const br = e.target.closest('[data-browse]');
    if (br) { const f = spec.fields.find((x) => x.id === br.dataset.browse); const p = await f.browse?.(); if (p) { q(f.id).value = p; touched.add(f.id); update(); } }
  });
  const close = () => closeForm();
  form.querySelector('#qa-cancel').onclick = close;
  scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close(); });
  const onEsc = (e) => { if (e.key === 'Escape' && document.getElementById('qa-scrim') === scrim) { e.preventDefault(); e.stopPropagation(); document.removeEventListener('keydown', onEsc, true); close(); } };
  document.addEventListener('keydown', onEsc, true);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    spec.fields.forEach((f) => touched.add(f.id));
    const { first, values } = update();
    if (first) return;
    const btn = form.querySelector('#qa-submit'); btn.disabled = true;
    const err = form.querySelector('#qa-error'); err.hidden = true;
    let r;
    try { r = await spec.onSubmit(values); } catch (x) { r = { ok: false, error: x.message }; }
    if (r?.ok === false) { err.textContent = r.error || 'That did not work.'; err.hidden = false; btn.disabled = false; return; }
    closeForm();
    spec.onDone?.(r);
  });
  open = { scrim, returnTo: spec.returnTo || document.activeElement };
  update();
  (form.querySelector('.qa-field:not([hidden]) input:not([type=checkbox]), .qa-field:not([hidden]) select, .qa-field:not([hidden]) textarea') || form.querySelector('#qa-cancel')).focus();
  return { update, read, close };
}
