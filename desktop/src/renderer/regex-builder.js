// A small regex builder that sits beside a search field: pick a pattern kind,
// type words, see the generated expression and how many items match.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KINDS = [
  ['contains', 'Contains', (w) => w.map(esc).join('.*')],
  ['any', 'Any of the words', (w) => `(${w.map(esc).join('|')})`],
  ['all', 'All of the words', (w) => w.map((x) => `(?=.*${esc(x)})`).join('') + '.*'],
  ['starts', 'Starts with', (w) => `^${esc(w.join(' '))}`],
  ['ends', 'Ends with', (w) => `${esc(w.join(' '))}$`],
  ['word', 'Whole word', (w) => `\\b${esc(w.join(' '))}\\b`],
  ['not', 'Does not contain', (w) => `^(?!.*(${w.map(esc).join('|')})).*`],
];

export function attachRegexBuilder(input, { sample = () => [], onApply } = {}) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'iconbtn';
  btn.setAttribute('aria-label', 'Build a regular expression');
  btn.title = 'Regex builder';
  btn.innerHTML = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M4 12h6M4 17h8M17 4v8M13.5 6l7 4M13.5 10l7-4"/></svg>';
  input.insertAdjacentElement('afterend', btn);
  btn.onclick = (e) => {
    e.preventDefault();
    document.querySelector('.rx-pop')?.remove();
    const pop = document.createElement('div');
    pop.className = 'menu rx-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Regex builder');
    pop.innerHTML = `<div style="padding:10px;display:flex;flex-direction:column;gap:8px;width:340px">
      <label style="font-weight:600" for="rx-kind">Match</label><select class="field" id="rx-kind">${KINDS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <label style="font-weight:600" for="rx-words">Words</label><input class="field" id="rx-words" placeholder="ubuntu desktop">
      <div class="mono" id="rx-out" style="word-break:break-all;color:var(--muted)">(empty)</div><div id="rx-hits" style="font-size:12px;color:var(--muted)"></div>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn ghost" id="rx-cancel" type="button">Cancel</button><button class="btn" id="rx-more" type="button" title="Flags, test text, replace, explanation, code and more">Workbench</button><button class="btn primary" id="rx-use" type="button">Use</button></div></div>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    pop.style.left = `${Math.min(r.left, innerWidth - 370)}px`;
    pop.style.top = `${r.bottom + 6}px`;
    const build = () => {
      const words = pop.querySelector('#rx-words').value.trim().split(/\s+/).filter(Boolean);
      const kind = KINDS.find((k) => k[0] === pop.querySelector('#rx-kind').value);
      const pattern = words.length ? kind[2](words) : '';
      pop.querySelector('#rx-out').textContent = pattern || '(empty)';
      const items = sample();
      try { const re = new RegExp(pattern, 'i'); pop.querySelector('#rx-hits').textContent = pattern && items.length ? `Matches ${items.filter((x) => re.test(x)).length} of ${items.length}` : ''; } catch { pop.querySelector('#rx-hits').textContent = ''; }
      return pattern;
    };
    pop.querySelector('#rx-words').oninput = build;
    pop.querySelector('#rx-kind').onchange = build;
    pop.querySelector('#rx-more').onclick = async () => {
      const p = build(); pop.remove();
      const { openWorkbench } = await import('./regex/workbench.js');
      openWorkbench({ input, sample, onApply, initial: p, returnFocus: btn });
    };
    pop.querySelector('#rx-cancel').onclick = () => pop.remove();
    pop.querySelector('#rx-use').onclick = () => { const p = build(); input.value = p; input.dispatchEvent(new Event('input', { bubbles: true })); onApply?.(p); pop.remove(); input.focus(); };
    pop.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') pop.remove(); });
    pop.querySelector('#rx-words').focus();
  };
  return btn;
}
