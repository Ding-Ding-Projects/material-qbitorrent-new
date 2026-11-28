// The regex workbench: a dialog opened from the builder beside any search field.
import { explain, splitAtoms, FLAG_TEXT } from './explain.js';
import { generate, LANGUAGES } from './codegen.js';
import { runMatch, traceSteps, TOOK_TOO_LONG } from './engine.js';
import { loadHistory, saveHistory, pushHistory, clearHistory } from './history.js';

const STYLE = `.rxw-scrim{position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.5);display:grid;place-items:center}
.rxw{width:min(920px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;background:var(--surface);color:var(--text);border:1px solid var(--outline);border-radius:var(--r-xl,24px);padding:18px;display:flex;flex-direction:column;gap:12px}
.rxw h2{margin:0;font:700 20px var(--display,inherit)}
.rxw h3{margin:0 0 6px;font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.rxw .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}
.rxw section{background:var(--surface-high);border:1px solid var(--outline);border-radius:var(--r-m,14px);padding:12px;min-width:0}
.rxw textarea.field{min-height:90px;resize:vertical;font-family:var(--mono,monospace);width:100%;box-sizing:border-box;height:auto;padding:8px}
.rxw .flags{display:flex;flex-wrap:wrap;gap:10px}
.rxw .flags label{display:inline-flex;gap:4px;align-items:center;font-family:var(--mono,monospace)}
.rxw pre{margin:0;white-space:pre-wrap;word-break:break-all;font-family:var(--mono,monospace);font-size:13px}
.rxw mark{background:var(--accent-soft);color:var(--text);border-bottom:2px solid var(--accent);border-radius:3px}
.rxw mark.alt{border-bottom-color:var(--up)}
.rxw table{border-collapse:collapse;width:100%;font-size:13px}
.rxw td,.rxw th{border-bottom:1px solid var(--outline);padding:3px 6px;text-align:left;vertical-align:top;word-break:break-all}
.rxw .tok b{font-family:var(--mono,monospace);color:var(--accent)}
.rxw .tok{padding:2px 0}
.rxw .err{color:var(--err)}
.rxw .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.rxw .hist button{display:block;width:100%;text-align:left;font-family:var(--mono,monospace);background:none;border:0;color:var(--text);padding:3px 4px;cursor:pointer;border-radius:6px}
.rxw .hist button:hover,.rxw .hist button:focus-visible{background:var(--accent-soft)}`;

const h = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function highlight(text, matches) {
  let out = ''; let pos = 0; let k = 0;
  for (const m of matches) {
    if (m.index < pos || m.end === m.index) continue;
    out += h(text.slice(pos, m.index)) + `<mark class="${k++ % 2 ? 'alt' : ''}">${h(m.text)}</mark>`;
    pos = m.end;
  }
  return out + h(text.slice(pos));
}

export function openWorkbench({ input = null, sample = () => [], onApply, initial = '', returnFocus = null } = {}) {
  document.querySelector('.rxw-scrim')?.remove();
  if (!document.getElementById('rxw-style')) { const s = document.createElement('style'); s.id = 'rxw-style'; s.textContent = STYLE; document.head.appendChild(s); }
  let history = loadHistory();
  const scrim = document.createElement('div');
  scrim.className = 'rxw-scrim';
  scrim.innerHTML = `<div class="rxw" role="dialog" aria-modal="true" aria-labelledby="rxw-title">
    <div class="row"><h2 id="rxw-title">Regex workbench</h2><span style="flex:1"></span><button class="btn ghost" type="button" data-a="close">Close</button></div>
    <section><h3>Pattern</h3>
      <div class="row"><input class="field" id="rxw-pat" style="flex:1;min-width:200px;font-family:var(--mono,monospace)" spellcheck="false" autocomplete="off" aria-label="Pattern" placeholder="(\\w+)@(\\w+)\\.com"></div>
      <div class="flags" role="group" aria-label="Flags">${Object.keys(FLAG_TEXT).map((f) => `<label title="${h(FLAG_TEXT[f])}"><input type="checkbox" data-flag="${f}"${f === 'g' || f === 'i' ? ' checked' : ''}> ${f}</label>`).join('')}</div>
      <div id="rxw-err" class="err" role="alert"></div>
    </section>
    <div class="cols">
      <section><h3>Test text</h3><textarea class="field" id="rxw-text" aria-label="Test text" spellcheck="false">Contact: alice@example.com, bob@example.org</textarea>
        <div class="row" style="margin-top:6px"><label class="row"><input type="checkbox" id="rxw-grep"> GREP mode: use the current list text</label></div>
        <div id="rxw-status" aria-live="polite" style="font-size:12px;color:var(--muted)"></div></section>
      <section><h3>Matches</h3><pre id="rxw-hl" aria-label="Highlighted matches"></pre></section>
    </div>
    <div class="cols">
      <section><h3>Groups</h3><div id="rxw-groups" style="overflow:auto;max-height:200px"></div></section>
      <section><h3>Replace</h3><input class="field" id="rxw-repl" aria-label="Replacement" placeholder="$1 at $2" style="width:100%;box-sizing:border-box;font-family:var(--mono,monospace)"><pre id="rxw-prev" style="margin-top:8px" aria-label="Replace preview"></pre></section>
    </div>
    <div class="cols">
      <section><h3>What it means</h3><div id="rxw-exp" style="max-height:240px;overflow:auto"></div></section>
      <section><h3>Trace of the first match</h3><div id="rxw-trace" style="max-height:240px;overflow:auto"></div></section>
    </div>
    <div class="cols">
      <section><h3>Benchmark</h3><div class="row"><label for="rxw-n">Runs</label><input class="field" id="rxw-n" type="number" min="1" max="100000" value="1000" style="width:110px"><button class="btn" type="button" data-a="bench">Run benchmark</button></div><div id="rxw-bench" style="margin-top:6px;font-size:13px" aria-live="polite"></div></section>
      <section><h3>Code</h3><div class="row"><select class="field" id="rxw-lang" aria-label="Language">${LANGUAGES.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><button class="btn" type="button" data-a="copy">Copy</button></div><pre id="rxw-code" style="margin-top:6px"></pre><div id="rxw-notes" style="font-size:12px;color:var(--muted)"></div></section>
    </div>
    <section><h3>History <button class="btn ghost" type="button" data-a="clearhist" style="height:28px;padding:0 10px">Clear</button></h3><div class="hist" id="rxw-hist"></div></section>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" type="button" data-a="close">Cancel</button><button class="btn primary" type="button" data-a="use">Use pattern</button></div>
  </div>`;
  document.body.appendChild(scrim);
  const $ = (s) => scrim.querySelector(s);
  const pat = $('#rxw-pat'); const text = $('#rxw-text');
  pat.value = initial || input?.value || '';
  const flagBoxes = [...scrim.querySelectorAll('[data-flag]')];
  const flags = () => flagBoxes.filter((b) => b.checked).map((b) => b.dataset.flag).join('');
  const listText = () => { try { return sample().join('\n'); } catch { return ''; } };
  let seq = 0; let lastResult = null;

  const renderHistory = () => {
    const box = $('#rxw-hist');
    box.innerHTML = history.length ? history.map((e, i) => `<button type="button" data-i="${i}">/${h(e.pattern)}/${h(e.flags)}</button>`).join('') : '<span style="color:var(--muted)">Nothing yet. Patterns you use are kept here (last 30).</span>';
    box.querySelectorAll('button').forEach((b) => (b.onclick = () => { const e = history[+b.dataset.i]; pat.value = e.pattern; flagBoxes.forEach((x) => { x.checked = e.flags.includes(x.dataset.flag); }); $('#rxw-repl').value = e.replacement || ''; run(); pat.focus(); }));
  };

  const renderStatic = () => {
    const p = pat.value; const f = flags();
    const ex = explain(p, f);
    $('#rxw-exp').innerHTML = (p ? ex.tokens.map((t) => `<div class="tok" style="padding-left:${t.depth * 14}px"><b>${h(t.text || '(end)')}</b> ${h(t.desc)}</div>`).join('') : '<span style="color:var(--muted)">Type a pattern to see it explained.</span>')
      + (p ? `<div style="margin-top:6px;color:var(--muted)">${h(ex.summary)}${ex.flags.length ? `<br>Flags: ${ex.flags.map(h).join('; ')}` : ''}</div>` : '');
    const lang = $('#rxw-lang').value;
    try { const g = generate(lang, p, f, $('#rxw-repl').value); $('#rxw-code').textContent = g.code; $('#rxw-notes').textContent = g.notes.join(' '); } catch (e) { $('#rxw-code').textContent = e.message; }
  };

  async function run() {
    const my = ++seq;
    renderStatic();
    const p = pat.value; const f = flags();
    const src = $('#rxw-grep').checked ? listText() : text.value;
    $('#rxw-err').textContent = '';
    if (!p) { $('#rxw-hl').innerHTML = h(src); $('#rxw-groups').innerHTML = ''; $('#rxw-prev').textContent = ''; $('#rxw-trace').innerHTML = ''; $('#rxw-status').textContent = ''; return; }
    const r = await runMatch({ pattern: p, flags: f, text: src, replacement: $('#rxw-repl').value });
    if (my !== seq) return;
    lastResult = r;
    if (!r.ok) {
      $('#rxw-err').textContent = r.timedOut ? TOOK_TOO_LONG : r.error;
      $('#rxw-hl').innerHTML = h(src); $('#rxw-groups').innerHTML = ''; $('#rxw-prev').textContent = ''; $('#rxw-trace').innerHTML = ''; $('#rxw-status').textContent = r.timedOut ? 'The run was stopped after 250 ms.' : '';
      return;
    }
    if ($('#rxw-grep').checked) {
      const lines = src.split('\n'); let pos = 0; const keep = [];
      for (const ln of lines) { if (r.matches.some((m) => m.index >= pos && m.index <= pos + ln.length)) keep.push(ln); pos += ln.length + 1; }
      $('#rxw-hl').innerHTML = keep.length ? keep.map(h).join('\n') : '(no matching lines)';
      $('#rxw-status').textContent = `${keep.length} of ${lines.length} lines match (${r.ms} ms)`;
    } else {
      $('#rxw-hl').innerHTML = highlight(src, r.matches);
      $('#rxw-status').textContent = `${r.matches.length} match${r.matches.length === 1 ? '' : 'es'}${r.truncated ? ' (first 5000 shown)' : ''} in ${r.ms} ms`;
    }
    const rows = r.matches.slice(0, 200).map((m, i) => `<tr><td>${i + 1}</td><td>${h(m.text)}</td><td>${m.groups.map((g, j) => `<div>${j + 1}: ${g === null ? '<i>unset</i>' : h(g)}</div>`).join('')}${m.named ? Object.entries(m.named).map(([k, v]) => `<div>${h(k)}: ${v == null ? '<i>unset</i>' : h(v)}</div>`).join('') : ''}</td></tr>`).join('');
    $('#rxw-groups').innerHTML = rows ? `<table><thead><tr><th>#</th><th>Match</th><th>Groups</th></tr></thead><tbody>${rows}</tbody></table>` : '<span style="color:var(--muted)">No matches.</span>';
    $('#rxw-prev').textContent = r.replaced == null ? '' : r.replaced;
    if (r.matches[0]) {
      const steps = traceSteps(splitAtoms(p), f, src, r.matches[0].index);
      $('#rxw-trace').innerHTML = steps.map((s, i) => `<div class="tok">${i + 1}. <b>${h(s.atom)}</b> ${s.ok ? `matched ${h(JSON.stringify(s.text))} so far (${s.consumed} chars)` : `<span class="err">failed here${s.error ? `: ${h(s.error)}` : ''}</span>`}</div>`).join('');
    } else $('#rxw-trace').innerHTML = '<span style="color:var(--muted)">No match to trace.</span>';
  }

  const close = () => { scrim.remove(); (returnFocus || input)?.focus?.(); };
  scrim.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close(); });
  let timer = null;
  const later = () => { clearTimeout(timer); timer = setTimeout(run, 120); };
  [pat, text, $('#rxw-repl'), $('#rxw-grep'), ...flagBoxes].forEach((el) => { el.addEventListener('input', later); el.addEventListener('change', later); });
  $('#rxw-lang').onchange = renderStatic;
  scrim.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'close') close();
    else if (a === 'clearhist') { history = []; clearHistory(); renderHistory(); }
    else if (a === 'copy') { try { await navigator.clipboard.writeText($('#rxw-code').textContent); $('#rxw-notes').textContent = 'Copied.'; } catch { $('#rxw-notes').textContent = 'Copy is not available here; select the code instead.'; } }
    else if (a === 'bench') {
      const n = Math.max(1, Math.min(100000, +$('#rxw-n').value || 1000));
      $('#rxw-bench').textContent = 'Running...';
      const r = await runMatch({ pattern: pat.value, flags: flags(), text: $('#rxw-grep').checked ? listText() : text.value, bench: n }, { timeLimit: 3000 });
      $('#rxw-bench').textContent = r.ok && r.bench ? `${r.bench.runs} runs in ${r.bench.totalMs} ms, average ${r.bench.avgMs.toFixed(4)} ms, slowest ${r.bench.maxMs} ms` : (r.timedOut ? TOOK_TOO_LONG : r.error || 'Nothing to measure.');
    } else if (a === 'use') {
      if (lastResult && !lastResult.ok) { $('#rxw-err').textContent = lastResult.timedOut ? TOOK_TOO_LONG : lastResult.error; return; }
      history = pushHistory(history, { pattern: pat.value, flags: flags(), replacement: $('#rxw-repl').value }); saveHistory(history);
      if (input) { input.value = pat.value; input.dispatchEvent(new Event('input', { bubbles: true })); }
      onApply?.(pat.value, flags());
      close();
    }
  });
  renderHistory(); run(); pat.focus();
  return scrim;
}
