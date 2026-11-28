import { FORMATS, convertText, utf8ToUtf16le, utf16leToUtf8 } from './convert-core.js';
import { download, readFileBytes, wireDrop, DROP_STYLE, TEXTAREA_STYLE } from './ui.js';

const IMG = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
const extOf = (n) => (/\.([^.]+)$/.exec(n)?.[1] || '').toLowerCase();
const baseOf = (n) => n.replace(/\.[^.]+$/, '') || 'converted';

async function imageToBlob(file, type, quality) {
  const bmp = await createImageBitmap(file);
  const cv = document.createElement('canvas');
  cv.width = bmp.width; cv.height = bmp.height;
  const g = cv.getContext('2d');
  if (type === 'image/jpeg') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height); } // JPEG has no transparency
  g.drawImage(bmp, 0, 0);
  const blob = await new Promise((res) => cv.toBlob(res, type, quality));
  if (!blob || blob.type !== type) throw new Error(`This build cannot write ${type.split('/')[1].toUpperCase()} images.`);
  return blob;
}

export default {
  id: 'file-converter',
  title: 'File converter',
  icon: 'M7 7h10l-3-3M17 17H7l3 3M4 12h16',
  category: 'tools',
  description: 'Convert JSON, YAML, CSV and TSV, UTF-8 and UTF-16LE text, and PNG, JPEG and WebP images locally.',
  commands(ctx) { return [[ctx.t('Open file converter'), '', () => ctx.switchView('tools')]]; },
  async render(host, ctx) {
    const { esc, t } = ctx;
    const st = { kind: ctx.store.get('kind', 'data'), from: 'json', to: 'yaml', enc: 'to16', img: 'webp', quality: 0.85, file: null, result: null };
    const opts = (list, sel) => list.map((o) => `<option value="${o}"${o === sel ? ' selected' : ''}>${o.toUpperCase()}</option>`).join('');
    host.innerHTML = `<div class="card">
      <h2>${esc(t('File converter'))}</h2><p>${esc(t('Everything is converted on this computer. Nothing is uploaded.'))}</p>
      <div class="seg" role="group" aria-label="${esc(t('Conversion type'))}">
        <button data-kind="data">${esc(t('Data'))}</button><button data-kind="text">${esc(t('Text encoding'))}</button><button data-kind="image">${esc(t('Image'))}</button></div>
      <div class="row2" id="fc-opts"></div>
      <div id="fc-drop" style="${DROP_STYLE};margin-top:14px">${esc(t('Drop a file here, or choose one below'))}</div>
      <div class="row2"><input type="file" id="fc-file" aria-label="${esc(t('Choose a file to convert'))}" /><button class="btn primary" id="fc-go">${esc(t('Convert'))}</button><button class="btn" id="fc-dl" disabled>${esc(t('Download result'))}</button></div>
      <div id="fc-text-wrap" style="margin-top:14px"><label for="fc-in" style="font-weight:600">${esc(t('Input text (or load a file)'))}</label><textarea id="fc-in" spellcheck="false" style="${TEXTAREA_STYLE}"></textarea>
        <label for="fc-out" style="font-weight:600;display:block;margin-top:10px">${esc(t('Result'))}</label><textarea id="fc-out" readonly spellcheck="false" style="${TEXTAREA_STYLE}"></textarea></div>
      <img id="fc-prev" alt="${esc(t('Converted image preview'))}" hidden style="max-width:100%;max-height:260px;margin-top:14px;border-radius:var(--r-s)" />
      <p class="err-msg" id="fc-err" role="alert" hidden></p>
      <div class="help" id="fc-info" style="color:var(--muted);font-size:13px;margin-top:8px" aria-live="polite"></div>
    </div>`;
    const $ = (s) => host.querySelector(s);
    const err = $('#fc-err');
    const fail = (m) => { err.textContent = m; err.hidden = false; };

    function paintOpts() {
      host.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === st.kind)));
      const o = $('#fc-opts');
      if (st.kind === 'data') o.innerHTML = `<label>${esc(t('From'))} <select class="field" id="fc-from" style="min-width:110px">${opts(FORMATS, st.from)}</select></label><label>${esc(t('To'))} <select class="field" id="fc-to" style="min-width:110px">${opts(FORMATS, st.to)}</select></label>`;
      else if (st.kind === 'text') o.innerHTML = `<label>${esc(t('Direction'))} <select class="field" id="fc-enc" style="min-width:220px"><option value="to16"${st.enc === 'to16' ? ' selected' : ''}>UTF-8 → UTF-16LE</option><option value="to8"${st.enc === 'to8' ? ' selected' : ''}>UTF-16LE → UTF-8</option></select></label>`;
      else o.innerHTML = `<label>${esc(t('Convert to'))} <select class="field" id="fc-img" style="min-width:110px">${opts(Object.keys(IMG), st.img)}</select></label><label>${esc(t('Quality'))} <input type="range" id="fc-q" min="0.1" max="1" step="0.05" value="${st.quality}" aria-label="${esc(t('Quality'))}" /> <output id="fc-qv">${Math.round(st.quality * 100)}%</output></label>`;
      $('#fc-text-wrap').hidden = st.kind === 'image';
      $('#fc-prev').hidden = true;
      const bind = (id, fn) => { const e = $(id); if (e) e.onchange = e.oninput = fn; };
      bind('#fc-from', (e) => { st.from = e.target.value; }); bind('#fc-to', (e) => { st.to = e.target.value; });
      bind('#fc-enc', (e) => { st.enc = e.target.value; }); bind('#fc-img', (e) => { st.img = e.target.value; });
      bind('#fc-q', (e) => { st.quality = +e.target.value; $('#fc-qv').textContent = `${Math.round(st.quality * 100)}%`; });
    }
    async function loadFile(file) {
      st.file = file; err.hidden = true;
      $('#fc-info').textContent = `${file.name} (${file.size} ${t('bytes')})`;
      const ext = extOf(file.name);
      if (st.kind === 'data' && FORMATS.includes(ext === 'yml' ? 'yaml' : ext)) { st.from = ext === 'yml' ? 'yaml' : ext; paintOpts(); }
      if (st.kind === 'image' && !file.type.startsWith('image/')) return fail('That is not an image file.');
      if (st.kind === 'data') $('#fc-in').value = await file.text();
    }
    async function go() {
      err.hidden = true; st.result = null; $('#fc-dl').disabled = true;
      try {
        if (st.kind === 'data') {
          const text = $('#fc-in').value;
          if (!text.trim()) return fail('Add some text or choose a file first.');
          const out = convertText(st.from, st.to, text);
          $('#fc-out').value = out;
          st.result = { name: `${baseOf(st.file?.name || 'converted')}.${st.to === 'yaml' ? 'yaml' : st.to}`, blob: new Blob([out], { type: 'text/plain;charset=utf-8' }) };
        } else if (st.kind === 'text') {
          if (!st.file && !$('#fc-in').value) return fail('Add some text or choose a file first.');
          const bytes = st.file ? await readFileBytes(st.file) : new TextEncoder().encode($('#fc-in').value);
          const outBytes = st.enc === 'to16' ? utf8ToUtf16le(bytes) : utf16leToUtf8(bytes);
          $('#fc-out').value = new TextDecoder(st.enc === 'to16' ? 'utf-16le' : 'utf-8').decode(outBytes).replace(/^﻿/, '');
          st.result = { name: `${baseOf(st.file?.name || 'converted')}-${st.enc === 'to16' ? 'utf16le' : 'utf8'}.txt`, blob: new Blob([outBytes], { type: 'text/plain' }) };
        } else {
          if (!st.file) return fail('Choose an image first.');
          const blob = await imageToBlob(st.file, IMG[st.img], st.quality);
          st.result = { name: `${baseOf(st.file.name)}.${st.img === 'jpeg' ? 'jpg' : st.img}`, blob };
          const prev = $('#fc-prev'); if (prev.src) URL.revokeObjectURL(prev.src);
          prev.src = URL.createObjectURL(blob); prev.hidden = false;
          $('#fc-info').textContent = `${st.file.size} → ${blob.size} ${t('bytes')}`;
        }
        $('#fc-dl').disabled = false;
        ctx.notify('success', 'Converted', st.result.name);
      } catch (e) { fail(e.message || 'Conversion failed.'); }
    }
    host.querySelectorAll('[data-kind]').forEach((b) => (b.onclick = () => { st.kind = b.dataset.kind; ctx.store.set('kind', st.kind); st.result = null; $('#fc-dl').disabled = true; paintOpts(); }));
    $('#fc-file').onchange = (e) => { const f = e.target.files[0]; if (f) loadFile(f); };
    wireDrop($('#fc-drop'), loadFile);
    $('#fc-go').onclick = go;
    $('#fc-dl').onclick = () => { if (st.result) download(st.result.name, st.result.blob); };
    paintOpts();
  },
};
