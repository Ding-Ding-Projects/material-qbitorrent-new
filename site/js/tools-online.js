// Tools in your browser: the desktop Tools page's own logic modules (copied into shared-ui/ at build time).
// Everything runs on this page; no file or text is uploaded anywhere.
import { encodeText, decodeText, bytesToBase64, formatBytes } from '../shared-ui/features/tools/base64-core.js';
import { FORMATS, parseAs, stringifyAs } from '../shared-ui/features/tools/convert-core.js';
import { toTypeScript, toJsonSchema, toPython, jsonError } from '../shared-ui/features/tools/typegen.js';
import * as C from '../shared-ui/features/tools/color-core.js';
import { download, readFileBytes, wireDrop } from '../shared-ui/features/tools/ui.js';
import { parseRegexQuery } from '../shared-ui/shell/fuzzy.js';
import { attachRegexBuilder } from '../shared-ui/regex-builder.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const out = (el, text, bad = false) => { el.textContent = text; el.classList.toggle('err', bad); };
async function copy(text, btn) {
  const span = btn.querySelector('span');
  try { await navigator.clipboard.writeText(text); span.textContent = 'Copied'; } catch { span.textContent = 'Copy failed'; }
  setTimeout(() => { span.textContent = 'Copy'; }, 1800);
}
function radios(sel, attr, onPick) {
  $$(sel).forEach((b) => b.addEventListener('click', () => { $$(sel).forEach((x) => x.setAttribute('aria-checked', String(x === b))); onPick(b.getAttribute(attr)); }));
}

// ---------- Base64
let b64mode = 'enc'; let b64file = null;
function b64() {
  const input = $('#b64in').value; const urlSafe = $('#b64url').checked;
  try {
    if (b64file) { out($('#b64out'), `${b64file.name} (${formatBytes(b64file.bytes.length)}):\n${bytesToBase64(b64file.bytes, urlSafe)}`); return; }
    if (b64mode === 'enc') { const r = encodeText(input, { urlSafe }); out($('#b64out'), r.output || '(empty)'); }
    else { const r = decodeText(input); out($('#b64out'), r.output || '(empty)'); }
  } catch (e) { out($('#b64out'), e.message, true); }
}
radios('[data-b64-mode]', 'data-b64-mode', (m) => { b64mode = m; b64file = null; b64(); });
$('#b64in').addEventListener('input', () => { b64file = null; b64(); });
$('#b64url').addEventListener('change', b64);
$('#b64copy').addEventListener('click', (e) => copy($('#b64out').textContent.replace(/^[^\n]*\(\d[^)]*\):\n/, ''), e.currentTarget));
$('#b64file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; b64file = { name: f.name, bytes: await readFileBytes(f) }; b64(); });
b64();

// ---------- Colour picker with WCAG contrast
function colour() {
  const fg = C.parseHex($('#c-fg').value); const bg = C.parseHex($('#c-bg').value);
  ['#c-pv1', '#c-pv2'].forEach((s) => { $(s).style.color = $('#c-fg').value; $(s).style.background = $('#c-bg').value; });
  const ratio = C.contrastRatio(fg, bg); const w = C.wcagLevels(ratio);
  $('#c-ratio').textContent = `${ratio.toFixed(2)}:1`;
  $('#c-badges').innerHTML = [['AA', w.aaNormal], ['AA large', w.aaLarge], ['AAA', w.aaaNormal], ['UI parts', w.ui]].map(([l, ok]) => `<span class="chip ${ok ? 'pass' : 'fail'}">${l} ${ok ? 'pass' : 'fail'}</span>`).join('');
  $('#c-lines').textContent = [['Text', fg], ['Background', bg]].map(([n, c]) => `${n}: ${C.rgbToHex(c)} · ${C.fmtRgb(c)} · ${C.fmtHsl(c)} · ${C.fmtOklch(c)}`).join('\n');
}
['#c-fg', '#c-bg'].forEach((s) => $(s).addEventListener('input', colour));
$('#c-swap').addEventListener('click', () => { const a = $('#c-fg').value; $('#c-fg').value = $('#c-bg').value; $('#c-bg').value = a; colour(); });
colour();

// ---------- JSON types
let ty = 'ts';
function types() {
  const text = $('#tyin').value; const err = jsonError(text);
  if (err) { out($('#tyout'), `Not valid JSON (line ${err.line}, column ${err.column}): ${err.message}`, true); return; }
  const v = JSON.parse(text);
  out($('#tyout'), ty === 'ts' ? toTypeScript(v) : ty === 'schema' ? `${JSON.stringify(toJsonSchema(v), null, 2)}\n` : toPython(v));
}
radios('[data-ty]', 'data-ty', (m) => { ty = m; types(); });
$('#tyin').addEventListener('input', types);
$('#tycopy').addEventListener('click', (e) => copy($('#tyout').textContent, e.currentTarget));
types();

// ---------- File converter (text formats with convert-core; images through a canvas)
const IMG = ['png', 'jpeg', 'webp'];
let cv = { kind: 'text', from: 'json', name: 'sample.json', img: null }; let cvTo = 'yaml'; let cvResult = null;
const ext = (n) => (n.split('.').pop() || '').toLowerCase();
function cvTargets() {
  const list = cv.kind === 'image' ? IMG.filter((f) => `image/${f}` !== cv.type) : FORMATS.filter((f) => f !== cv.from);
  if (!list.includes(cvTo)) cvTo = list[0];
  $('#cv-to').innerHTML = list.map((f) => `<button type="button" role="radio" aria-checked="${f === cvTo}" data-cv="${f}">${f.toUpperCase()}</button>`).join('');
}
function convert() {
  cvTargets();
  const base = cv.name.replace(/\.[^.]+$/, '');
  if (cv.kind === 'image') {
    const c = document.createElement('canvas'); c.width = cv.img.naturalWidth; c.height = cv.img.naturalHeight;
    const g = c.getContext('2d'); if (cvTo === 'jpeg') { g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(cv.img, 0, 0);
    c.toBlob((blob) => {
      if (!blob) { out($('#cv-out'), 'This browser cannot write that image format.', true); cvResult = null; return; }
      cvResult = { name: `${base}.${cvTo === 'jpeg' ? 'jpg' : cvTo}`, data: blob };
      $('#cv-out').classList.remove('err'); $('#cv-out').innerHTML = '';
      const p = document.createElement('p'); p.textContent = `${cv.img.naturalWidth} × ${cv.img.naturalHeight} px, ${formatBytes(blob.size)} as ${cvTo.toUpperCase()}.`;
      const im = document.createElement('img'); im.alt = 'Converted image preview'; im.src = URL.createObjectURL(blob);
      $('#cv-out').append(p, im);
    }, `image/${cvTo}`, 0.9);
  } else {
    try { const text = stringifyAs(cvTo, parseAs(cv.from, $('#cv-in').value)); out($('#cv-out'), text); cvResult = { name: `${base}.${cvTo}`, data: text }; }
    catch (e) { out($('#cv-out'), e.message, true); cvResult = null; }
  }
  $('#cv-save span').textContent = cvResult ? `Save ${cvResult.name}` : 'Save';
  $('#cv-save').disabled = !cvResult;
}
async function loadFile(f) {
  const e = ext(f.name);
  if (/^image\/(png|jpeg|webp)$/.test(f.type)) {
    const img = new Image(); img.onload = () => { cv = { kind: 'image', type: f.type, name: f.name, img }; $('#cv-in').hidden = true; $('#cv-name').textContent = f.name; convert(); };
    img.onerror = () => out($('#cv-out'), 'That image could not be read.', true);
    img.src = URL.createObjectURL(f); return;
  }
  const from = e === 'yml' ? 'yaml' : FORMATS.includes(e) ? e : null;
  if (!from) { out($('#cv-out'), `${f.name}: choose a JSON, YAML, CSV, TSV, PNG, JPEG or WebP file.`, true); return; }
  if (f.size > 5 * 1024 * 1024) { out($('#cv-out'), 'That file is larger than 5 MB; use the desktop app for big files.', true); return; }
  cv = { kind: 'text', from, name: f.name }; $('#cv-in').hidden = false; $('#cv-in').value = await f.text(); $('#cv-name').textContent = f.name; convert();
}
$('#cv-to').addEventListener('click', (e) => { const b = e.target.closest('[data-cv]'); if (b) { cvTo = b.dataset.cv; convert(); } });
$('#cv-in').addEventListener('input', convert);
$('#cv-file').addEventListener('change', (e) => { if (e.target.files[0]) loadFile(e.target.files[0]); });
wireDrop($('#cv-drop'), loadFile);
$('#cv-save').addEventListener('click', () => { if (cvResult) download(cvResult.name, cvResult.data, typeof cvResult.data === 'string' ? 'text/plain;charset=utf-8' : cvResult.data.type); });
convert();

// ---------- Find a tool (plain words or /regex/), with a truthful empty state
const find = $('#tq');
function filterTools() {
  const q = find.value; const rx = parseRegexQuery(q); const words = rx ? null : q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let n = 0;
  $$('[data-tool]').forEach((t) => { const hay = `${t.dataset.tool} ${t.querySelector('h2').textContent}`; const ok = rx ? !!rx.re?.test(hay) : words.every((w) => hay.toLowerCase().includes(w)); t.hidden = !ok; if (ok) n++; });
  $('#tools-none').hidden = n > 0;
  $('#tools-none b').textContent = rx?.error ? 'That regular expression is not valid.' : `No tool matches "${q}"`;
}
find.addEventListener('input', filterTools);
attachRegexBuilder(find, { sample: () => $$('[data-tool] h2').map((h) => h.textContent), onApply: (p) => { find.value = `/${p}/`; filterTools(); } });
$('#tools-clear').addEventListener('click', () => { find.value = ''; filterTools(); find.focus(); });
