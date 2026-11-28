// Presets for editors that open empty: RSS rules, speed rules, scheduled settings, torrent creator, categories.
import { kinds, list, apply, bind, pieceSizeFor, PIECE_TABLE } from './presets.js';
import { el, ensureCss, copyText, openTool } from './ui.js';

export default {
  id: 'blank-editors',
  title: 'Starter presets',
  icon: 'M4 5h16M4 12h10M4 19h16M17 14l3 3-3 3',
  category: 'docs',
  description: 'Start an empty editor from a real example: RSS rules, speed rules, schedules, the torrent creator and categories.',
  async init(ctx) { bind({ call: (ch, ...a) => ctx.api.call(ch, ...a) }); },
  commands(ctx) { return [[ctx.t('Open starter presets'), '', () => openTool(ctx, 'blank-editors')]]; },

  async render(host, ctx) {
    ensureCss(); bind({ call: (ch, ...a) => ctx.api.call(ch, ...a) });
    const { t } = ctx;
    host.textContent = '';
    host.appendChild(el('div', { class: 'card' }, el('h2', {}, t('Starter presets')), el('p', {}, t('Each preset says what it creates and sets before you apply it. You can edit or remove the result in the normal editor.'))));
    for (const k of kinds()) {
      const card = el('section', { class: 'card', style: 'margin-top:12px', 'aria-labelledby': `bp-${k.id}` }, el('h3', { id: `bp-${k.id}` }, t(k.label)), el('p', { style: 'color:var(--muted)' }, t(k.blurb)));
      for (const p of list(k.id)) {
        const out = el('p', { role: 'status', 'aria-live': 'polite', style: 'margin:4px 0' });
        const btn = el('button', { class: 'btn primary', type: 'button' }, k.id === 'torrent-creator' ? t('Keep as default') : t('Apply'));
        btn.onclick = async () => { btn.disabled = true; const r = await apply(k.id, p.id); btn.disabled = false; out.className = r.ok ? '' : 'err-msg'; out.textContent = r.ok ? r.message : r.error; if (r.ok) ctx.notify('success', p.title, r.message); };
        const row = el('div', { style: 'padding:10px 0;border-top:1px solid var(--outline)' }, el('b', {}, p.title), el('p', { style: 'margin:2px 0' }, p.description),
          el('p', { style: 'margin:2px 0;color:var(--muted)' }, `${t('Creates')}: ${p.creates}`),
          el('details', {}, el('summary', {}, t('What it sets')), el('pre', { style: 'overflow:auto' }, JSON.stringify(p.sets, null, 2))));
        const actions = el('div', { class: 'dx-row' }, btn);
        if (p.payload.trackers) actions.appendChild(el('button', { class: 'btn', type: 'button', onclick: () => copyText(ctx, p.payload.trackers.join('\n'), t('Trackers')) }, t('Copy trackers')));
        row.append(actions, out);
        if (p.payload.table) {
          const size = el('input', { class: 'field', type: 'number', min: '0', step: 'any', 'aria-label': t('Total size in GiB'), style: 'width:140px' });
          const res = el('span', { role: 'status', 'aria-live': 'polite' });
          size.oninput = () => { const b = +size.value * 1024 ** 3; res.textContent = size.value ? `${t('Piece length')}: ${pieceSizeFor(b) / 1024} KiB` : ''; };
          row.append(el('div', { class: 'dx-row' }, el('label', {}, t('Total size (GiB)'), ' ', size), res),
            el('table', { class: 'dx-table' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, t('Total size')), el('th', { scope: 'col' }, t('Piece length')))), el('tbody', {}, ...PIECE_TABLE.map(([a, b]) => el('tr', {}, el('td', {}, a), el('td', {}, b))))));
        }
        card.appendChild(row);
      }
      host.appendChild(card);
    }
  },
};
