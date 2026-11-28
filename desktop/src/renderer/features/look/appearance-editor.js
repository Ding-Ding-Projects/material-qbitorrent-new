// Appearance editor: colour tokens, corner radius scale, font and density with a live preview,
// named themes, JSON import and export, and a click-to-edit mode for single elements.
import { COLOR_TOKENS, FONTS, DENSITIES, RADIUS_BASE, emptyTheme, validateTheme, exportTheme, themeVars, elementCss, buildSelector, isHex } from './theme.js';

const root = () => document.documentElement;
let applied = [];
let elStyle = null;
let ctxRef = null;

function applyTheme(theme) {
  clearTheme();
  for (const [k, v] of Object.entries(themeVars(theme))) { root().style.setProperty(k, v); applied.push(k); }
  if (!elStyle) { elStyle = document.createElement('style'); elStyle.id = 'mqb-look-elements'; document.head.appendChild(elStyle); }
  elStyle.textContent = elementCss(theme.elements);
}
function clearTheme() { for (const k of applied) root().style.removeProperty(k); applied = []; if (elStyle) elStyle.textContent = ''; }

const hex6 = (v) => { const s = String(v).trim(); if (/^#[0-9a-f]{6}$/i.test(s)) return s; const m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s); return m ? `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}` : null; };
const computed = (k) => hex6(getComputedStyle(root()).getPropertyValue(k)) || '#000000';

function current(ctx) { return validateTheme(ctx.store.get('active', null) || emptyTheme('Working copy')).theme || emptyTheme('Working copy'); }

// ---- per-element mode -------------------------------------------------------------------
let picking = null;
function stopPicking() { if (!picking) return; picking.stop(); picking = null; }

function startPicking(ctx, onSaved) {
  stopPicking();
  const ring = document.createElement('div');
  ring.style.cssText = 'position:fixed;z-index:200;pointer-events:none;border:2px solid var(--accent);border-radius:6px;box-shadow:0 0 0 9999px rgba(0,0,0,.25);transition:all .08s';
  const bar = document.createElement('div');
  bar.setAttribute('role', 'status');
  bar.style.cssText = 'position:fixed;z-index:201;left:50%;top:12px;transform:translateX(-50%);padding:8px 14px;border-radius:999px;background:var(--surface-top);color:var(--text);border:1px solid var(--outline)';
  bar.textContent = ctx.t('Click an element to edit its appearance. Press Escape to cancel.');
  document.body.append(ring, bar);
  let target = null;
  const skip = (el) => !el || el === document.documentElement || el === document.body || ring.contains(el) || bar.contains(el) || el.closest('.look-pop');
  const over = (e) => { const el = e.target; if (skip(el)) return; target = el; const r = el.getBoundingClientRect(); Object.assign(ring.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); };
  const click = (e) => { if (skip(e.target)) return; e.preventDefault(); e.stopPropagation(); const el = target || e.target; stopPicking(); openElementEditor(ctx, el, onSaved); };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); stopPicking(); } };
  document.addEventListener('mouseover', over, true);
  document.addEventListener('click', click, true);
  document.addEventListener('keydown', key, true);
  picking = { stop() { document.removeEventListener('mouseover', over, true); document.removeEventListener('click', click, true); document.removeEventListener('keydown', key, true); ring.remove(); bar.remove(); } };
}

function openElementEditor(ctx, el, onSaved) {
  document.querySelector('.look-pop')?.remove();
  const sel = buildSelector(el);
  const theme = current(ctx);
  const cur = theme.elements[sel] || {};
  const cs = getComputedStyle(el);
  const pop = document.createElement('div');
  pop.className = 'look-pop menu';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', ctx.t('Edit appearance of this element'));
  const r = el.getBoundingClientRect();
  pop.style.cssText = `position:fixed;z-index:210;width:300px;padding:12px;display:flex;flex-direction:column;gap:8px;left:${Math.max(8, Math.min(r.left, innerWidth - 320))}px;top:${Math.max(8, Math.min(r.bottom + 8, innerHeight - 330))}px`;
  const rad = parseInt(cur.radius || cs.borderTopLeftRadius, 10) || 0;
  pop.innerHTML = `<b>${ctx.esc(ctx.t('Edit appearance of this element'))}</b><code style="word-break:break-all;font-size:12px;color:var(--muted)">${ctx.esc(sel)}</code>
    <label class="row2">${ctx.esc(ctx.t('Text colour'))} <input type="color" data-k="color" value="${cur.color || hex6(cs.color) || '#000000'}"></label>
    <label class="row2">${ctx.esc(ctx.t('Background'))} <input type="color" data-k="background" value="${cur.background || hex6(cs.backgroundColor) || '#000000'}"></label>
    <label class="row2">${ctx.esc(ctx.t('Corner radius'))} <input type="range" min="0" max="60" value="${rad}" data-k="radius"> <output>${rad}px</output></label>
    <div class="row2" style="justify-content:flex-end"><button class="btn ghost" data-a="remove" type="button">${ctx.esc(ctx.t('Remove edits'))}</button><button class="btn ghost" data-a="cancel" type="button">${ctx.esc(ctx.t('Cancel'))}</button><button class="btn primary" data-a="save" type="button">${ctx.esc(ctx.t('Save'))}</button></div>`;
  document.body.appendChild(pop);
  const touched = {};
  pop.addEventListener('input', (e) => { const k = e.target.dataset.k; if (!k) return; touched[k] = k === 'radius' ? `${e.target.value}px` : e.target.value; if (k === 'radius') pop.querySelector('output').textContent = touched[k]; });
  const close = () => { pop.remove(); el.focus?.(); };
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  pop.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'save' || a === 'remove') {
      const t = current(ctx);
      if (a === 'remove') delete t.elements[sel]; else t.elements[sel] = { ...cur, ...touched };
      ctx.store.set('active', t); applyTheme(t); onSaved?.();
    }
    close();
  });
  pop.querySelector('input').focus();
}

// ---- settings section -------------------------------------------------------------------
function download(name, text) {
  const a = document.createElement('a');
  a.href = `data:application/json;charset=utf-8,${encodeURIComponent(text)}`; a.download = name; a.click();
}

export default {
  id: 'appearance-editor',
  title: 'Appearance editor',
  icon: 'M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.3A3.7 3.7 0 0 0 21 8.7C21 5.4 17 3 12 3Z',
  category: 'personal',
  description: 'Change colours, corner radius, font and density, save named themes, and edit single elements.',

  async init(ctx) {
    ctxRef = ctx;
    // Hook for the shell's "Edit appearance of this element" menu item.
    window.__mqbAppearancePick = (el) => { if (el && el.nodeType === 1) openElementEditor(ctx, el, () => {}); };
    const t = validateTheme(ctx.store.get('active', null) || emptyTheme()).theme;
    if (t && (Object.keys(t.colors).length || t.font || t.density || t.radiusScale !== 1 || Object.keys(t.elements).length)) applyTheme(t);
  },

  commands(ctx) {
    return [
      [ctx.t('Edit appearance of this element'), '', () => startPicking(ctx)],
      [ctx.t('Reset appearance to default'), '', () => { ctx.store.set('active', emptyTheme('Working copy')); clearTheme(); ctx.notify('info', ctx.t('Appearance reset'), ''); }],
    ];
  },

  async settings(host, ctx) {
    ctxRef = ctx;
    const esc = ctx.esc;
    const draw = () => {
      const t = current(ctx);
      const saved = ctx.store.get('themes', []);
      host.innerHTML = `
        <div class="look-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px">${COLOR_TOKENS.map(([k, label]) => `<label class="row2" style="justify-content:space-between">${esc(ctx.t(label))} <input type="color" data-color="${k}" value="${t.colors[k] || computed(k)}" aria-label="${esc(label)}"></label>`).join('')}</div>
        <div class="row2" style="margin-top:10px"><label for="look-rad">${esc(ctx.t('Corner radius scale'))}</label><input id="look-rad" type="range" min="0" max="3" step="0.1" value="${t.radiusScale}"><output id="look-rad-o">${t.radiusScale}x</output></div>
        <div class="row2" style="margin-top:6px"><label for="look-font">${esc(ctx.t('Font'))}</label><select class="field" id="look-font"><option value="">${esc(ctx.t('Default'))}</option>${FONTS.map((f) => `<option${t.font === f ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select>
          <label for="look-dens">${esc(ctx.t('Density'))}</label><select class="field" id="look-dens"><option value="">${esc(ctx.t('Default'))}</option>${Object.keys(DENSITIES).map((d) => `<option value="${d}"${t.density === d ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select></div>
        <div id="look-prev" aria-label="${esc(ctx.t('Live preview'))}" style="margin:12px 0;padding:14px;background:var(--surface-high);border:1px solid var(--outline);border-radius:var(--r-l);display:flex;gap:12px;align-items:center;flex-wrap:wrap">
          <span style="font:700 16px var(--display,inherit)">${esc(ctx.t('Preview'))}</span><span style="color:var(--muted)">${esc(ctx.t('Muted text'))}</span>
          <span style="color:var(--ok)">&#9660; 4.2 MB/s</span><span style="color:var(--up)">&#9650; 800 KB/s</span><span style="color:var(--err)">${esc(ctx.t('Error'))}</span>
          <button class="btn primary" type="button">${esc(ctx.t('Button'))}</button></div>
        <div class="row2"><input class="field" id="look-name" aria-label="${esc(ctx.t('Theme name'))}" placeholder="${esc(ctx.t('Theme name'))}" value="${esc(t.name === 'Working copy' ? '' : t.name)}"><button class="btn" id="look-save" type="button">${esc(ctx.t('Save theme'))}</button>
          <button class="btn" id="look-pick" type="button">${esc(ctx.t('Edit appearance of this element'))}</button><button class="btn ghost" id="look-reset" type="button">${esc(ctx.t('Reset to default'))}</button></div>
        <div id="look-saved" style="margin-top:8px">${saved.length ? saved.map((s, i) => `<div class="row2" style="justify-content:space-between"><span>${esc(s.name)}</span><span><button class="btn ghost" data-use="${i}" type="button">${esc(ctx.t('Apply'))}</button><button class="btn ghost" data-exp="${i}" type="button">${esc(ctx.t('Export'))}</button><button class="btn ghost" data-del="${i}" type="button">${esc(ctx.t('Delete'))}</button></span></div>`).join('') : `<span style="color:var(--muted)">${esc(ctx.t('No saved themes yet.'))}</span>`}</div>
        <details style="margin-top:10px"><summary>${esc(ctx.t('Import a theme'))}</summary><textarea class="field" id="look-json" rows="5" style="width:100%;box-sizing:border-box;height:auto" aria-label="${esc(ctx.t('Theme JSON'))}"></textarea>
          <div class="row2"><input type="file" id="look-file" accept="application/json,.json" aria-label="${esc(ctx.t('Theme file'))}"><button class="btn" id="look-import" type="button">${esc(ctx.t('Import'))}</button></div></details>
        <div id="look-msg" role="status" style="margin-top:6px;font-size:13px"></div>`;
      wire();
    };
    const msg = (m, bad) => { const el = host.querySelector('#look-msg'); if (el) { el.textContent = m; el.style.color = bad ? 'var(--err)' : 'var(--muted)'; } };
    const commit = (t) => { ctx.store.set('active', t); applyTheme(t); };
    function wire() {
      host.querySelectorAll('[data-color]').forEach((i) => i.addEventListener('input', () => { const t = current(ctx); t.colors[i.dataset.color] = i.value; commit(t); }));
      host.querySelector('#look-rad').addEventListener('input', (e) => { const t = current(ctx); t.radiusScale = +e.target.value; host.querySelector('#look-rad-o').textContent = `${t.radiusScale}x`; commit(t); });
      host.querySelector('#look-font').addEventListener('change', (e) => { const t = current(ctx); t.font = e.target.value || null; commit(t); });
      host.querySelector('#look-dens').addEventListener('change', (e) => { const t = current(ctx); t.density = e.target.value || null; commit(t); });
      host.querySelector('#look-save').onclick = () => {
        const name = host.querySelector('#look-name').value.trim().slice(0, 60);
        if (!name) return msg(ctx.t('Give the theme a name first.'), true);
        const t = { ...current(ctx), name }; const list = ctx.store.get('themes', []).filter((s) => s.name !== name); list.push(t);
        ctx.store.set('themes', list); commit(t); draw(); msg(ctx.t('Theme saved.'));
      };
      host.querySelector('#look-pick').onclick = () => startPicking(ctx, draw);
      host.querySelector('#look-reset').onclick = () => { ctx.store.set('active', emptyTheme('Working copy')); clearTheme(); draw(); msg(ctx.t('Appearance reset to default.')); };
      host.querySelectorAll('[data-use]').forEach((b) => (b.onclick = () => { const s = validateTheme(ctx.store.get('themes', [])[+b.dataset.use]); if (s.theme) { commit(s.theme); draw(); } }));
      host.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { const l = ctx.store.get('themes', []); l.splice(+b.dataset.del, 1); ctx.store.set('themes', l); draw(); }));
      host.querySelectorAll('[data-exp]').forEach((b) => (b.onclick = () => { const s = ctx.store.get('themes', [])[+b.dataset.exp]; download(`${String(s.name).replace(/[^\w-]+/g, '_')}.theme.json`, exportTheme(s)); }));
      const doImport = (text) => {
        const r = validateTheme(text);
        if (!r.ok) return msg(`${ctx.t('Import failed')}: ${r.errors.slice(0, 3).join(' ')}`, true);
        const list = ctx.store.get('themes', []).filter((s) => s.name !== r.theme.name); list.push(r.theme);
        ctx.store.set('themes', list); commit(r.theme); draw(); msg(ctx.t('Theme imported and applied.'));
      };
      host.querySelector('#look-import').onclick = () => doImport(host.querySelector('#look-json').value);
      host.querySelector('#look-file').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 200 * 1024) return msg(ctx.t('That file is too large for a theme.'), true); doImport(await f.text()); };
    }
    draw();
  },
};
export { isHex, RADIUS_BASE };
