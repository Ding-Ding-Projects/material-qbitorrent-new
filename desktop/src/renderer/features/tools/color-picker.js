import * as C from './color-core.js';
import { copyText } from './ui.js';

export default {
  id: 'color-picker',
  title: 'Colour picker',
  icon: 'M12 3a9 9 0 100 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 003-3c0-6-4-11-8-11zM7.5 11h.01M10 7.5h.01M14 7.5h.01',
  category: 'tools',
  description: 'Pick colours, convert HEX, RGB, HSL and OKLCH, and check WCAG contrast.',
  commands(ctx) {
    return [
      [ctx.t('Open colour picker'), '', () => ctx.switchView('tools')],
    ];
  },
  async render(host, ctx) {
    const { esc, t } = ctx;
    const start = C.parseHex(ctx.store.get('current', '#e8590c')) || { r: 232, g: 89, b: 12 };
    const st = { hsv: C.rgbToHsv(start), other: C.parseHex(ctx.store.get('other', '#ffffff')) };
    const rgbNow = () => C.hsvToRgb(st.hsv);
    host.innerHTML = `<div class="card">
      <h2>${esc(t('Colour picker'))}</h2><p>${esc(t('Edit any field and the others follow.'))}</p>
      <div class="grid2">
        <div>
          <div id="cp-sv" role="slider" tabindex="0" aria-label="${esc(t('Saturation and brightness'))}" aria-valuetext="" style="position:relative;height:200px;border-radius:var(--r-s);cursor:crosshair;touch-action:none;outline-offset:3px">
            <div style="position:absolute;inset:0;border-radius:inherit;background:linear-gradient(to right,#fff,rgba(255,255,255,0))"></div>
            <div style="position:absolute;inset:0;border-radius:inherit;background:linear-gradient(to top,#000,rgba(0,0,0,0))"></div>
            <div id="cp-dot" style="position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 1px #0008;pointer-events:none"></div></div>
          <label for="cp-hue" style="font-weight:600;display:block;margin-top:12px">${esc(t('Hue'))}</label>
          <input type="range" id="cp-hue" min="0" max="360" step="1" style="width:100%;accent-color:var(--accent)" />
          <div id="cp-swatch" style="height:56px;border-radius:var(--r-s);margin-top:12px;border:1px solid var(--outline)"></div>
        </div>
        <div>
          ${['hex:HEX', 'rgb:RGB', 'hsl:HSL', 'oklch:OKLCH'].map((s) => { const [k, l] = s.split(':'); return `<div class="setting"><label for="cp-${k}">${l}</label><div class="ctl"><input class="field mono" id="cp-${k}" spellcheck="false" style="min-width:200px" /><button class="btn" data-copy="${k}" aria-label="${esc(t('Copy'))} ${l}">${esc(t('Copy'))}</button></div></div>`; }).join('')}
          <p class="err-msg" id="cp-err" role="alert" hidden></p>
          <div class="row2"><button class="btn primary" id="cp-accent">${esc(t('Use as app accent'))}</button><button class="btn" id="cp-save">${esc(t('Save swatch'))}</button></div>
        </div>
      </div>
      <h2 style="margin-top:24px">${esc(t('Contrast checker'))}</h2>
      <div class="row2" style="margin-top:8px"><label>${esc(t('Second colour'))} <input class="field mono" id="cp-other" style="min-width:120px;width:120px" aria-label="${esc(t('Second colour HEX'))}" /></label>
        <input type="color" id="cp-other-pick" aria-label="${esc(t('Pick second colour'))}" /><button class="btn" id="cp-flip">${esc(t('Swap colours'))}</button></div>
      <div id="cp-sample" style="margin-top:12px;padding:16px;border-radius:var(--r-s);border:1px solid var(--outline)"><b style="font-size:20px">${esc(t('Sample text'))}</b> <span>${esc(t('The quick brown fox jumps over the lazy dog.'))}</span></div>
      <div class="chips" id="cp-wcag" style="margin-top:10px" aria-live="polite"></div>
      <h2 style="margin-top:24px">${esc(t('Saved swatches'))}</h2>
      <div class="chips" id="cp-swatches"></div>
    </div>`;
    const $ = (s) => host.querySelector(s);
    const err = $('#cp-err');

    function setFrom(rgb, keepHue = false) {
      const hsv = C.rgbToHsv(rgb);
      if (keepHue && (hsv.s === 0 || hsv.v === 0)) hsv.h = st.hsv.h;
      st.hsv = hsv; paint();
    }
    function paint(skip) {
      const rgb = rgbNow(), hex = C.rgbToHex(rgb);
      $('#cp-sv').style.background = `hsl(${st.hsv.h}, 100%, 50%)`;
      $('#cp-dot').style.left = `${st.hsv.s * 100}%`; $('#cp-dot').style.top = `${(1 - st.hsv.v) * 100}%`;
      $('#cp-sv').setAttribute('aria-valuetext', `${t('saturation')} ${Math.round(st.hsv.s * 100)}%, ${t('brightness')} ${Math.round(st.hsv.v * 100)}%`);
      $('#cp-hue').value = Math.round(st.hsv.h);
      $('#cp-swatch').style.background = hex;
      const vals = { hex, rgb: C.fmtRgb(rgb), hsl: C.fmtHsl(rgb), oklch: C.fmtOklch(rgb) };
      for (const k of Object.keys(vals)) if (k !== skip) $(`#cp-${k}`).value = vals[k];
      err.hidden = true;
      ctx.store.set('current', hex);
      contrast();
    }
    function contrast(keepOtherText = false) {
      const a = rgbNow(), b = st.other, ratio = C.contrastRatio(a, b), lv = C.wcagLevels(ratio);
      if (!keepOtherText) $('#cp-other').value = C.rgbToHex(b);
      $('#cp-other-pick').value = C.rgbToHex(b);
      $('#cp-sample').style.background = C.rgbToHex(b); $('#cp-sample').style.color = C.rgbToHex(a);
      const chip = (label, ok) => `<span class="chip" aria-pressed="${ok}" role="status">${esc(label)}: ${ok ? esc(t('Pass')) : esc(t('Fail'))}</span>`;
      $('#cp-wcag').innerHTML = `<span class="chip" aria-pressed="false"><b>${ratio.toFixed(2)}:1</b></span>${chip('AA text', lv.aaNormal)}${chip('AA large', lv.aaLarge)}${chip('AAA text', lv.aaaNormal)}${chip('AAA large', lv.aaaLarge)}${chip('UI 3:1', lv.ui)}`;
    }
    function fromText(key, parse) {
      $(`#cp-${key}`).addEventListener('input', (e) => {
        const rgb = parse(e.target.value);
        if (!rgb) { err.textContent = `${key.toUpperCase()}: ${t('not a valid colour')}`; err.hidden = false; return; }
        const hsv = C.rgbToHsv(rgb);
        if (hsv.s === 0 || hsv.v === 0) hsv.h = st.hsv.h;
        st.hsv = hsv; paint(key);
      });
    }
    fromText('hex', C.parseHex); fromText('rgb', C.parseRgbText); fromText('hsl', C.parseHslText); fromText('oklch', C.parseOklchText);

    const sv = $('#cp-sv');
    const drag = (e) => {
      const r = sv.getBoundingClientRect();
      st.hsv.s = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      st.hsv.v = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      paint();
    };
    sv.addEventListener('pointerdown', (e) => { sv.setPointerCapture(e.pointerId); drag(e); sv.onpointermove = drag; });
    sv.addEventListener('pointerup', () => { sv.onpointermove = null; });
    sv.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 0.1 : 0.02;
      const d = { ArrowLeft: ['s', -step], ArrowRight: ['s', step], ArrowUp: ['v', step], ArrowDown: ['v', -step] }[e.key];
      if (!d) return;
      e.preventDefault(); st.hsv[d[0]] = Math.min(1, Math.max(0, st.hsv[d[0]] + d[1])); paint();
    });
    $('#cp-hue').addEventListener('input', (e) => { st.hsv.h = +e.target.value; paint(); });
    $('#cp-other').addEventListener('input', (e) => { const c = C.parseHex(e.target.value); if (c) { st.other = c; ctx.store.set('other', C.rgbToHex(c)); contrast(true); } });
    $('#cp-other-pick').addEventListener('input', (e) => { st.other = C.parseHex(e.target.value); ctx.store.set('other', e.target.value); contrast(); });
    $('#cp-flip').onclick = () => { const a = rgbNow(); setFrom(st.other, true); st.other = a; ctx.store.set('other', C.rgbToHex(a)); contrast(); };
    host.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copyText($(`#cp-${b.dataset.copy}`).value, ctx, b.dataset.copy.toUpperCase())));

    function swatches() {
      const list = ctx.store.get('swatches', []);
      $('#cp-swatches').innerHTML = list.length ? list.map((h) => `<span style="display:inline-flex;gap:2px"><button class="chip" data-sw="${esc(h)}" aria-label="${esc(t('Use colour'))} ${esc(h)}" style="background:${esc(h)};color:${C.relativeLuminance(C.parseHex(h)) > 0.4 ? '#000' : '#fff'};border-color:var(--outline)">${esc(h)}</button><button class="chip" data-rm="${esc(h)}" aria-label="${esc(t('Remove swatch'))} ${esc(h)}">×</button></span>`).join('') : `<span class="help" style="color:var(--muted)">${esc(t('No saved swatches yet.'))}</span>`;
      host.querySelectorAll('[data-sw]').forEach((b) => (b.onclick = () => setFrom(C.parseHex(b.dataset.sw), true)));
      host.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { ctx.store.set('swatches', ctx.store.get('swatches', []).filter((x) => x !== b.dataset.rm)); swatches(); }));
    }
    $('#cp-save').onclick = () => {
      const hex = C.rgbToHex(rgbNow()), list = ctx.store.get('swatches', []);
      if (list.includes(hex)) return ctx.notify('info', 'Already saved', hex);
      ctx.store.set('swatches', [hex, ...list].slice(0, 24)); swatches(); ctx.notify('success', 'Swatch saved', hex);
    };
    $('#cp-accent').onclick = async () => {
      const hex = C.rgbToHex(rgbNow());
      try { await ctx.api.settings.set({ appearance: { accent: hex } }); ctx.rerenderSettings?.(); ctx.notify('success', 'Accent updated', `The app accent is now ${hex}.`); }
      catch (e) { ctx.notify('error', 'Could not set the accent', e.message); }
    };
    swatches(); paint();
  },
};
