// Collapsible statistic and summary cards. State persists; a collapsed card keeps its headline visible.
const KEY = 'mqb.collapse2';
const load = (st) => { try { return JSON.parse(st?.getItem(KEY) || '{}') || {}; } catch { return {}; } };

export function setupCollapsibles({ root = document, storage = globalThis.localStorage, announce = () => {}, summaries = {} } = {}) {
  const state = load(storage);
  const save = () => { try { storage?.setItem(KEY, JSON.stringify(state)); } catch { /* storage off */ } };
  const cards = [...root.querySelectorAll('[data-collapsible]')];
  const apply = (card, collapsed) => {
    const id = card.dataset.collapsible;
    card.classList.toggle('collapsed', collapsed);
    const body = card.querySelector(':scope > .card-body'); if (body) body.hidden = collapsed;
    const b = card.querySelector(':scope > h2 .collapse-btn'); if (b) { b.setAttribute('aria-expanded', String(!collapsed)); b.setAttribute('aria-label', `${collapsed ? 'Expand' : 'Collapse'} ${card.dataset.title}`); b.title = `${collapsed ? 'Expand' : 'Collapse'} ${card.dataset.title}`; }
    const sum = card.querySelector(':scope > h2 .cs'); if (sum) sum.hidden = !collapsed;
  };
  for (const card of cards) {
    const h = card.querySelector(':scope > h2');
    const id = card.dataset.collapsible;
    card.dataset.title = h.textContent.trim();
    const body = document.createElement('div'); body.className = 'card-body'; body.id = `cb-${id}`;
    [...card.children].filter((c) => c !== h).forEach((c) => body.appendChild(c));
    card.appendChild(body);
    h.classList.add('collapsible-head');
    h.insertAdjacentHTML('beforeend', `<span class="cs" hidden></span><button type="button" class="collapse-btn iconbtn" aria-controls="${body.id}" aria-expanded="true"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>`);
    const collapsed = id in state ? !!state[id] : card.dataset.collapsedDefault === 'true';
    apply(card, collapsed);
    h.querySelector('.collapse-btn').onclick = () => { const now = !card.classList.contains('collapsed'); state[id] = now; save(); apply(card, now); announce(`${card.dataset.title} ${now ? 'collapsed' : 'expanded'}`); refresh(); };
  }
  // The headline of a collapsed card: the first element named by data-summary.
  function refresh() {
    for (const card of cards) {
      const sel = card.dataset.summary; const out = card.querySelector(':scope > h2 .cs');
      if (!out) continue;
      const fn = summaries[card.dataset.collapsible];
      if (fn) { out.textContent = String(fn() ?? '').slice(0, 60); continue; }
      if (!sel) continue;
      const src = card.querySelector(sel);
      out.textContent = src ? src.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
    }
  }
  refresh();
  const setAll = (collapsed) => { for (const c of cards) { state[c.dataset.collapsible] = collapsed; apply(c, collapsed); } save(); refresh(); };
  return { refresh, setAll, state };
}
