// Changelog viewer: every commit with its date, short SHA and type, with filters and exports.
import { renderMarkdown } from './markdown.js';
import { attachRegexBuilder } from '../../regex-builder.js';
import { TYPES, commitUrl, filterEntries, groupByDay, parseTypedDate, withTypes, exportChangelog } from './changelog-core.js';
import { el, ensureCss, saveText, copyText, openTool } from './ui.js';

async function loadEntries(ctx) {
  const r = await ctx.call('load', {});
  if (r && r.ok) return { entries: r.entries, generatedAt: r.generatedAt, source: 'bundled file' };
  try { const res = await fetch('../changelog.json'); if (res.ok) { const d = await res.json(); return { entries: d.entries || [], generatedAt: d.generatedAt, source: 'file next to the app' }; } } catch { /* offline or missing */ }
  return null;
}

const TYPE_LABEL = { feature: 'Feature', fix: 'Fix', design: 'Design', release: 'Release' };

export default {
  id: 'changelog',
  title: 'Changelog',
  icon: 'M12 8v4l3 2M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8m0-4v4h4',
  category: 'docs',
  description: 'Every change with its date, commit and type. Filter, search, and export.',
  commands(ctx) { return [[ctx.t('Open changelog'), '', () => openTool(ctx, 'changelog')]]; },

  async render(host, ctx) {
    ensureCss();
    const { t } = ctx;
    host.textContent = '';
    const data = await loadEntries(ctx);
    if (!data) { host.appendChild(el('div', { class: 'card' }, el('h2', {}, t('Changelog')), el('p', { class: 'err-msg' }, t('The changelog file is not in this build. It is written by the release build.')))); return; }
    const all = withTypes(data.entries);
    const f = { query: '', regex: false, types: [], from: '', to: '' };

    const q = el('input', { class: 'field', type: 'search', id: 'cl-q', placeholder: t('Search changes'), 'aria-label': t('Search changes'), autocomplete: 'off' });
    const rx = el('input', { type: 'checkbox', id: 'cl-rx' });
    const from = el('input', { class: 'field', id: 'cl-from', placeholder: 'YYYY-MM-DD', 'aria-label': t('From date'), style: 'width:140px', inputmode: 'numeric' });
    const to = el('input', { class: 'field', id: 'cl-to', placeholder: 'YYYY-MM-DD', 'aria-label': t('To date'), style: 'width:140px', inputmode: 'numeric' });
    const fromPick = el('input', { type: 'date', class: 'field', 'aria-label': t('Pick the from date'), style: 'width:150px' });
    const toPick = el('input', { type: 'date', class: 'field', 'aria-label': t('Pick the to date'), style: 'width:150px' });
    const err = el('p', { class: 'err-msg', role: 'alert', hidden: true });
    const count = el('p', { role: 'status', 'aria-live': 'polite', style: 'margin:4px 0;color:var(--muted)' });
    const typeBoxes = TYPES.map((ty) => { const cb = el('input', { type: 'checkbox', 'data-type': ty }); return el('label', { style: 'display:inline-flex;gap:4px;align-items:center' }, cb, t(TYPE_LABEL[ty])); });
    const list = el('div', { id: 'cl-list' });
    const fmt = el('select', { class: 'field', 'aria-label': t('Export format') }, ...[['md', 'Markdown'], ['json', 'JSON'], ['csv', 'CSV']].map(([v, l]) => el('option', { value: v }, l)));
    const exp = el('button', { class: 'btn primary', type: 'button' }, t('Export'));
    const cp = el('button', { class: 'btn', type: 'button' }, t('Copy'));

    host.appendChild(el('div', { class: 'card' },
      el('h2', {}, t('Changelog')),
      el('p', {}, `${all.length} ${t('changes')}. ${t('Source')}: ${data.source}${data.generatedAt ? `, ${t('written')} ${data.generatedAt}` : ''}.`),
      el('div', { class: 'dx-row' }, q, el('label', {}, rx, ` ${t('Regex')}`)),
      el('div', { class: 'dx-row' }, el('span', {}, t('Type')), ...typeBoxes),
      el('div', { class: 'dx-row' }, el('label', {}, t('From'), ' ', from), fromPick, el('label', {}, t('To'), ' ', to), toPick, el('button', { class: 'btn', type: 'button', onclick: () => { from.value = to.value = fromPick.value = toPick.value = ''; apply(); } }, t('Clear dates'))),
      err, count,
      el('div', { class: 'dx-row' }, fmt, exp, cp)));
    host.appendChild(list);
    attachRegexBuilder(q, { sample: () => all.map((e) => e.subject), onApply: () => { rx.checked = true; apply(); } });

    const date = (input, picker, key) => {
      const r = parseTypedDate(input.value);
      if (!r.ok) { err.hidden = false; err.textContent = r.error; input.setAttribute('aria-invalid', 'true'); return false; } // the typed text stays
      input.removeAttribute('aria-invalid'); f[key] = r.value; if (picker.value !== r.value) picker.value = r.value; return true;
    };
    let shown = [];
    function apply() {
      err.hidden = true; err.textContent = '';
      f.query = q.value; f.regex = rx.checked; f.types = typeBoxes.map((l) => l.firstChild).filter((c) => c.checked).map((c) => c.dataset.type);
      const okF = date(from, fromPick, 'from'); const okT = date(to, toPick, 'to');
      if (!okF || !okT) return;
      if (f.from && f.to && f.from > f.to) { err.hidden = false; err.textContent = t('The from date is after the to date.'); return; }
      const res = filterEntries(all, f);
      if (!res.ok) { err.hidden = false; err.textContent = res.error; return; }
      shown = res.entries;
      count.textContent = `${shown.length} ${t('of')} ${all.length}`;
      draw();
    }
    function draw() {
      list.textContent = '';
      if (!shown.length) { list.appendChild(el('div', { class: 'card' }, el('p', {}, t('No changes match.')))); return; }
      for (const g of groupByDay(shown)) {
        const card = el('section', { class: 'card', 'aria-label': g.day }, el('h3', {}, g.day));
        for (const e of g.entries) {
          const body = e.body ? renderMarkdown(e.body, { label: e.subject, emptyText: '' }) : null;
          card.appendChild(el('div', { style: 'padding:8px 0;border-top:1px solid var(--outline)' },
            el('div', { class: 'dx-row', style: 'margin:0' },
              el('span', { class: 'chip', style: 'padding:2px 8px;border-radius:999px;background:var(--surface-high)' }, t(TYPE_LABEL[e.type])),
              el('b', {}, e.subject),
              e.codeName ? el('span', { style: 'color:var(--muted)' }, `${e.codeName}${e.version ? ` ${e.version}` : ''}`) : null,
              el('a', { href: commitUrl(e.fullSha || e.sha), target: '_blank', rel: 'noopener noreferrer', class: 'mono', 'aria-label': `${t('Commit')} ${e.sha}` }, e.sha),
              el('span', { style: 'color:var(--muted)' }, e.date.slice(11))),
            body));
        }
        list.appendChild(card);
      }
    }
    let timer; const later = () => { clearTimeout(timer); timer = setTimeout(apply, 120); };
    q.addEventListener('input', later); rx.addEventListener('change', apply);
    typeBoxes.forEach((l) => l.firstChild.addEventListener('change', apply));
    from.addEventListener('change', apply); to.addEventListener('change', apply);
    fromPick.addEventListener('change', () => { from.value = fromPick.value; apply(); }); toPick.addEventListener('change', () => { to.value = toPick.value; apply(); });
    const build = () => exportChangelog(shown, fmt.value, f);
    exp.onclick = async () => { const r = build(); const res = await saveText(ctx, `changelog.${r.ext}`, r.text, r.mime); if (res && res.ok === false && !res.canceled) ctx.notify('error', t('Export failed'), res.error || ''); else if (res?.ok) ctx.notify('success', t('Exported'), `${shown.length} ${t('changes')}. ${r.encoding}.`); };
    cp.onclick = () => copyText(ctx, build().text, t('The filtered changelog'));
    apply();
  },
};
