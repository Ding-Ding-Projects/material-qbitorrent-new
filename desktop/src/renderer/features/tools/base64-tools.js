import { encodeText, decodeText, bytesToBase64, parseBase64, formatBytes } from './base64-core.js';
import { download, copyText, readFileBytes, wireDrop, DROP_STYLE, TEXTAREA_STYLE } from './ui.js';

export default {
  id: 'base64-tools',
  title: 'Base64',
  icon: 'M4 7h6M4 12h4M4 17h6M14 7l3 10 3-10',
  category: 'tools',
  description: 'Encode and decode text or files as Base64, standard or URL-safe.',
  commands(ctx) { return [[ctx.t('Open Base64 tool'), '', () => ctx.switchView('tools')]]; },
  async render(host, ctx) {
    const { esc, t } = ctx;
    const st = { mode: ctx.store.get('mode', 'encode'), urlSafe: ctx.store.get('urlSafe', false), pad: true, fileName: 'decoded.bin' };
    host.innerHTML = `<div class="card">
      <h2>${esc(t('Base64'))}</h2><p>${esc(t('Results update as you type. Data URLs are accepted when decoding.'))}</p>
      <div class="row2" style="margin-top:0">
        <div class="seg" role="group" aria-label="${esc(t('Direction'))}"><button data-mode="encode">${esc(t('Encode'))}</button><button data-mode="decode">${esc(t('Decode'))}</button></div>
        <div class="seg" role="group" aria-label="${esc(t('Alphabet'))}"><button data-url="0">${esc(t('Standard'))}</button><button data-url="1">${esc(t('URL-safe'))}</button></div>
        <div class="setting" style="border:0;padding:0;display:flex;gap:8px;align-items:center"><button class="switch" id="b64-pad" role="switch" aria-label="${esc(t('Keep = padding'))}"></button><span>${esc(t('Padding'))}</span></div>
      </div>
      <div class="grid2" style="margin-top:14px">
        <div><label for="b64-in" style="font-weight:600">${esc(t('Input'))}</label><textarea id="b64-in" spellcheck="false" style="${TEXTAREA_STYLE}"></textarea>
          <div class="help" id="b64-in-n" style="color:var(--muted);font-size:13px"></div></div>
        <div><label for="b64-out" style="font-weight:600">${esc(t('Output'))}</label><textarea id="b64-out" readonly spellcheck="false" style="${TEXTAREA_STYLE}"></textarea>
          <div class="help" id="b64-out-n" style="color:var(--muted);font-size:13px"></div></div>
      </div>
      <p class="err-msg" id="b64-err" role="alert" hidden></p>
      <div class="row2">
        <button class="btn" id="b64-copy">${esc(t('Copy output'))}</button>
        <button class="btn" id="b64-swap">${esc(t('Use output as input'))}</button>
        <button class="btn ghost" id="b64-clear">${esc(t('Clear'))}</button>
      </div>
      <h2 style="margin-top:24px">${esc(t('Files'))}</h2>
      <div id="b64-drop" style="${DROP_STYLE}">${esc(t('Drop a file here to encode it'))}</div>
      <div class="row2">
        <input type="file" id="b64-file" aria-label="${esc(t('Choose a file to encode'))}" />
        <button class="btn primary" id="b64-save" disabled>${esc(t('Download decoded file'))}</button>
      </div>
      <div class="help" id="b64-file-n" style="color:var(--muted);font-size:13px;margin-top:8px"></div>
    </div>`;
    const $ = (s) => host.querySelector(s);
    const inp = $('#b64-in'), out = $('#b64-out'), err = $('#b64-err');
    let decoded = null;

    function paint() {
      host.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === st.mode)));
      host.querySelectorAll('[data-url]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.url === '1') === st.urlSafe)));
      $('#b64-pad').setAttribute('aria-checked', String(st.pad));
      $('#b64-pad').disabled = st.mode === 'decode';
    }
    function run() {
      err.hidden = true; decoded = null; $('#b64-save').disabled = true;
      const v = inp.value;
      if (!v) { out.value = ''; $('#b64-in-n').textContent = ''; $('#b64-out-n').textContent = ''; return; }
      try {
        if (st.mode === 'encode') {
          const r = encodeText(v, { urlSafe: st.urlSafe, pad: st.pad });
          out.value = r.output;
          $('#b64-in-n').textContent = `${r.inBytes} ${t('bytes')} (${formatBytes(r.inBytes)})`;
          $('#b64-out-n').textContent = `${r.outBytes} ${t('characters')}`;
        } else {
          const { bytes, mime } = parseBase64(v);
          decoded = { bytes, mime };
          $('#b64-save').disabled = false;
          $('#b64-in-n').textContent = `${v.trim().length} ${t('characters')}`;
          try { out.value = decodeText(v).output; $('#b64-out-n').textContent = `${bytes.length} ${t('bytes')} (${formatBytes(bytes.length)})${mime ? ` · ${mime}` : ''}`; }
          catch (e) { out.value = ''; $('#b64-out-n').textContent = `${bytes.length} ${t('bytes')} · ${t('binary data, not text')}`; }
        }
      } catch (e) { out.value = ''; $('#b64-out-n').textContent = ''; err.textContent = e.message; err.hidden = false; }
    }
    host.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { st.mode = b.dataset.mode; ctx.store.set('mode', st.mode); paint(); run(); }));
    host.querySelectorAll('[data-url]').forEach((b) => (b.onclick = () => { st.urlSafe = b.dataset.url === '1'; ctx.store.set('urlSafe', st.urlSafe); paint(); run(); }));
    $('#b64-pad').onclick = () => { st.pad = !st.pad; paint(); run(); };
    inp.addEventListener('input', run);
    $('#b64-copy').onclick = () => (out.value ? copyText(out.value, ctx, 'Output') : ctx.notify('info', 'Nothing to copy', 'The output is empty.'));
    $('#b64-swap').onclick = () => { if (!out.value) return; inp.value = out.value; st.mode = st.mode === 'encode' ? 'decode' : 'encode'; paint(); run(); };
    $('#b64-clear').onclick = () => { inp.value = ''; run(); inp.focus(); };

    async function encodeFile(file) {
      try {
        const bytes = await readFileBytes(file);
        const b64 = bytesToBase64(bytes, st.urlSafe, st.pad);
        out.value = b64; inp.value = '';
        err.hidden = true;
        $('#b64-in-n').textContent = ''; $('#b64-out-n').textContent = `${b64.length} ${t('characters')}`;
        $('#b64-file-n').textContent = `${file.name}: ${formatBytes(bytes.length)} → ${formatBytes(b64.length)}`;
        st.mode = 'encode'; paint();
        ctx.notify('success', 'File encoded', `${file.name} is ready to copy.`);
      } catch (e) { err.textContent = e.message; err.hidden = false; }
    }
    $('#b64-file').onchange = (e) => { const f = e.target.files[0]; if (f) encodeFile(f); };
    wireDrop($('#b64-drop'), encodeFile);
    $('#b64-save').onclick = () => {
      if (!decoded) return;
      const ext = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'application/pdf': '.pdf', 'text/plain': '.txt' }[decoded.mime] || '.bin';
      download(`decoded${ext}`, new Blob([decoded.bytes], { type: decoded.mime || 'application/octet-stream' }));
      ctx.notify('success', 'Saved', `${formatBytes(decoded.bytes.length)} downloaded.`);
    };
    paint(); run();
  },
};
