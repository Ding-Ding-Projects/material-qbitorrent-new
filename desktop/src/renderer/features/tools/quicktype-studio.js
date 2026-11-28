import { toTypeScript, toJsonSchema, toPython, jsonError } from './typegen.js';
import { copyText, TEXTAREA_STYLE } from './ui.js';

const SAMPLE = '{\n  "id": 1,\n  "name": "Example",\n  "tags": ["a", "b"],\n  "items": [{ "sku": "x1", "qty": 2 }, { "sku": "x2", "note": null }]\n}';

export default {
  id: 'quicktype-studio',
  title: 'JSON types',
  icon: 'M8 4C5 4 6 9 4 12c2 3 1 8 4 8M16 4c3 0 2 5 4 8-2 3-1 8-4 8',
  category: 'tools',
  description: 'Paste JSON and get TypeScript interfaces, a JSON Schema or Python dataclasses.',
  commands(ctx) { return [[ctx.t('Open JSON types'), '', () => ctx.switchView('tools')]]; },
  async render(host, ctx) {
    const { esc, t } = ctx;
    const st = { lang: ctx.store.get('lang', 'ts') };
    host.innerHTML = `<div class="card">
      <h2>${esc(t('JSON types'))}</h2><p>${esc(t('Types are inferred locally. Arrays of objects are merged and missing fields become optional.'))}</p>
      <div class="grid2">
        <div><label for="qt-in" style="font-weight:600">JSON</label><textarea id="qt-in" spellcheck="false" class="mono" style="${TEXTAREA_STYLE};min-height:280px"></textarea>
          <div class="row2" style="margin-top:8px"><button class="btn" id="qt-pretty">${esc(t('Pretty'))}</button><button class="btn" id="qt-min">${esc(t('Minify'))}</button><button class="btn ghost" id="qt-sample">${esc(t('Sample'))}</button></div>
          <p class="err-msg" id="qt-err" role="alert" hidden></p><div class="help" id="qt-ok" style="color:var(--muted);font-size:13px" aria-live="polite"></div></div>
        <div><div class="row2" style="margin-top:0"><div class="seg" role="group" aria-label="${esc(t('Output language'))}"><button data-l="ts">TypeScript</button><button data-l="schema">JSON Schema</button><button data-l="py">Python</button></div>
          <label>${esc(t('Root name'))} <input class="field" id="qt-root" value="Root" style="min-width:120px;width:120px" /></label></div>
          <label for="qt-out" style="font-weight:600;display:block;margin-top:10px">${esc(t('Output'))}</label><textarea id="qt-out" readonly spellcheck="false" class="mono" style="${TEXTAREA_STYLE};min-height:280px"></textarea>
          <div class="row2" style="margin-top:8px"><button class="btn primary" id="qt-copy">${esc(t('Copy output'))}</button></div></div>
      </div></div>`;
    const $ = (s) => host.querySelector(s);
    const inp = $('#qt-in'), out = $('#qt-out'), err = $('#qt-err');
    inp.value = ctx.store.get('json', SAMPLE);

    function run() {
      ctx.store.set('json', inp.value.length < 200000 ? inp.value : '');
      host.querySelectorAll('[data-l]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.l === st.lang)));
      const e = jsonError(inp.value);
      if (e) { err.textContent = `Line ${e.line}, column ${e.column}: ${e.message}`; err.hidden = false; $('#qt-ok').textContent = ''; out.value = ''; return; }
      err.hidden = true;
      $('#qt-ok').textContent = t('Valid JSON');
      const v = JSON.parse(inp.value);
      const root = $('#qt-root').value.trim() || 'Root';
      out.value = st.lang === 'ts' ? toTypeScript(v, root) : st.lang === 'schema' ? toJsonSchema(v, root) : toPython(v, root);
    }
    inp.addEventListener('input', run);
    $('#qt-root').addEventListener('input', run);
    host.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { st.lang = b.dataset.l; ctx.store.set('lang', st.lang); run(); }));
    $('#qt-pretty').onclick = () => { if (jsonError(inp.value)) return ctx.notify('error', 'Invalid JSON', 'Fix the error first.'); inp.value = JSON.stringify(JSON.parse(inp.value), null, 2); run(); };
    $('#qt-min').onclick = () => { if (jsonError(inp.value)) return ctx.notify('error', 'Invalid JSON', 'Fix the error first.'); inp.value = JSON.stringify(JSON.parse(inp.value)); run(); };
    $('#qt-sample').onclick = () => { inp.value = SAMPLE; run(); };
    $('#qt-copy').onclick = () => (out.value ? copyText(out.value, ctx, 'Output') : ctx.notify('info', 'Nothing to copy', 'Add valid JSON first.'));
    run();
  },
};
