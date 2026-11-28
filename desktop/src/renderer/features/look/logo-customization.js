// Logo customization: pick an image, crop it to a square, and use it as the title-bar logo.
import { PRESET_LOGOS, OUTPUT_SIZES, MAX_LOGO_BYTES, validateLogoDataUrl, cropRect, dataUrlBytes } from './logo.js';

let original = null; // the shipped logo markup, kept so Reset can restore it

function logoEl() { return document.querySelector('.brand .logo'); }

export function applyLogo(dataUrl) {
  const el = logoEl();
  if (!el) return false;
  if (original === null) original = { html: el.innerHTML, bg: el.style.background, shadow: el.style.boxShadow };
  const v = validateLogoDataUrl(dataUrl);
  if (!v.ok) return false;
  el.textContent = '';
  const img = document.createElement('img');
  img.src = dataUrl; img.alt = ''; img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block';
  el.appendChild(img);
  el.style.background = 'none'; el.style.boxShadow = 'none';
  return true;
}
export function resetLogo() {
  const el = logoEl();
  if (!el || original === null) return;
  el.innerHTML = original.html; el.style.background = original.bg; el.style.boxShadow = original.shadow;
}

const readFile = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
const loadImage = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That file is not an image the app can read.')); i.src = url; });

// Renders the crop to a PNG, trying smaller sizes until it fits the cap.
export function exportCrop(img, crop) {
  for (const size of OUTPUT_SIZES) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').drawImage(img, crop.sx, crop.sy, crop.size, crop.size, 0, 0, size, size);
    const url = c.toDataURL('image/png');
    if (dataUrlBytes(url) <= MAX_LOGO_BYTES) return url;
  }
  return null;
}

export default {
  id: 'logo-customization',
  title: 'Logo',
  icon: 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5',
  category: 'personal',
  description: 'Use your own square image or a built-in logo in the title bar.',

  async init(ctx) { const url = ctx.store.get('logo', null); if (url) applyLogo(url); },
  commands(ctx) { return [[ctx.t('Reset logo'), '', () => { ctx.store.set('logo', null); resetLogo(); }]]; },

  async settings(host, ctx) {
    const esc = ctx.esc;
    host.innerHTML = `<div class="row2"><input type="file" id="logo-file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="${esc(ctx.t('Choose an image'))}"><button class="btn ghost" id="logo-reset" type="button">${esc(ctx.t('Reset'))}</button></div>
      <div id="logo-crop" hidden style="margin-top:10px"><canvas id="logo-cv" width="160" height="160" style="width:160px;height:160px;border-radius:12px;border:1px solid var(--outline);display:block" role="img" aria-label="${esc(ctx.t('Crop preview'))}"></canvas>
        <label class="row2">${esc(ctx.t('Zoom'))} <input type="range" id="logo-zoom" min="1" max="4" step="0.05" value="1"></label>
        <label class="row2">${esc(ctx.t('Left / right'))} <input type="range" id="logo-px" min="-1" max="1" step="0.05" value="0"></label>
        <label class="row2">${esc(ctx.t('Up / down'))} <input type="range" id="logo-py" min="-1" max="1" step="0.05" value="0"></label>
        <button class="btn primary" id="logo-use" type="button">${esc(ctx.t('Use as logo'))}</button></div>
      <div style="margin-top:10px" role="group" aria-label="${esc(ctx.t('Built-in logos'))}">${PRESET_LOGOS.map((p) => `<button class="btn ghost" data-preset="${p.id}" type="button" aria-label="${esc(p.label)}"><img src="${p.dataUrl}" alt="" width="28" height="28"> ${esc(p.label)}</button>`).join('')}</div>
      <div id="logo-msg" role="status" style="margin-top:6px;font-size:13px"></div>`;
    const $ = (s) => host.querySelector(s);
    const msg = (m, bad) => { $('#logo-msg').textContent = m; $('#logo-msg').style.color = bad ? 'var(--err)' : 'var(--muted)'; };
    const set = (url) => {
      const v = validateLogoDataUrl(url);
      if (!v.ok) return msg(v.error, true);
      if (!applyLogo(url)) return msg(ctx.t('The title-bar logo was not found.'), true);
      ctx.store.set('logo', url); msg(ctx.t('Logo updated.'));
    };
    let img = null;
    const redraw = () => {
      if (!img) return;
      const c = $('#logo-cv'); const g = c.getContext('2d');
      const r = cropRect(img.naturalWidth, img.naturalHeight, +$('#logo-zoom').value, +$('#logo-px').value, +$('#logo-py').value);
      g.clearRect(0, 0, c.width, c.height); g.drawImage(img, r.sx, r.sy, r.size, r.size, 0, 0, c.width, c.height);
    };
    $('#logo-file').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) return msg(ctx.t('Choose a PNG, JPEG, WebP or GIF image.'), true);
      if (f.size > 8 * 1024 * 1024) return msg(ctx.t('That image is larger than 8 MB.'), true);
      try { img = await loadImage(await readFile(f)); } catch (err) { return msg(err.message, true); }
      $('#logo-crop').hidden = false; $('#logo-zoom').value = 1; $('#logo-px').value = 0; $('#logo-py').value = 0; redraw(); msg('');
    };
    ['#logo-zoom', '#logo-px', '#logo-py'].forEach((s) => $(s).addEventListener('input', redraw));
    $('#logo-use').onclick = () => {
      if (!img) return;
      const url = exportCrop(img, cropRect(img.naturalWidth, img.naturalHeight, +$('#logo-zoom').value, +$('#logo-px').value, +$('#logo-py').value));
      if (!url) return msg(ctx.t('Even at the smallest size the image is over 256 KB.'), true);
      set(url);
    };
    host.querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => set(PRESET_LOGOS.find((p) => p.id === b.dataset.preset).dataUrl)));
    $('#logo-reset').onclick = () => { ctx.store.set('logo', null); resetLogo(); msg(ctx.t('Logo reset.')); };
  },
};
