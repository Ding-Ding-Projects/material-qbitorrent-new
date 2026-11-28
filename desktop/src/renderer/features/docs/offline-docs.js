// Offline documentation browser: sidebar, search with highlighting, table of contents.
import { renderMarkdown, extractHeadings } from './markdown.js';
import { attachRegexBuilder } from '../../regex-builder.js';
import { el, ensureCss, openTool, takePending, reducedMotion } from './ui.js';

const ICON = 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3V4zm0 13a3 3 0 013-3h11M9 8h6';
let cache = null; // [{slug,title,summary,group,markdown?}]

async function loadList(ctx) { if (cache) return cache; const r = await ctx.call('list', {}); if (r && r.ok) cache = r.articles; return cache; }
async function loadAll(ctx) { const r = await ctx.call('all', {}); if (r && r.ok) cache = r.articles; return cache; }

/** A RegExp for the search box. Plain text is escaped; regex mode uses the text as written. Returns null when empty, an Error when invalid. */
export function buildQuery(q, regex) {
  if (!q) return null;
  try { return new RegExp(regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); } catch (e) { return e; }
}

/** Wraps matches in <mark> inside `root`, skipping nothing but already-marked text. Returns the number of marks. */
export function highlight(root, re, limit = 300) {
  if (!re) return 0;
  const walker = document.createTreeWalker(root, 4 /* SHOW_TEXT */);
  const nodes = []; for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  let count = 0;
  for (const node of nodes) {
    if (count >= limit) break;
    const text = node.nodeValue; re.lastIndex = 0;
    let m; let last = 0; const frag = document.createDocumentFragment(); let any = false;
    while ((m = re.exec(text)) && count < limit) {
      if (!m[0]) { re.lastIndex++; continue; }
      any = true; count++;
      frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      frag.appendChild(el('mark', { class: 'docs-mark' }, m[0]));
      last = m.index + m[0].length;
    }
    if (any) { frag.appendChild(document.createTextNode(text.slice(last))); node.parentNode.replaceChild(frag, node); }
  }
  return count;
}

export default {
  id: 'offline-docs',
  title: 'Documentation',
  icon: ICON,
  category: 'docs',
  description: 'Read the built-in guides for every feature, with search. Works without a network.',

  async init(ctx) { try { await loadList(ctx); } catch { /* the palette just has fewer entries */ } },

  commands(ctx) {
    const items = [[ctx.t('Open documentation'), '', () => openTool(ctx, 'offline-docs')]];
    for (const a of cache || []) items.push([`${ctx.t('Documentation')}: ${a.title}`, '', () => openTool(ctx, 'offline-docs', { slug: a.slug })]);
    return items;
  },

  async render(host, ctx) {
    ensureCss();
    const { t } = ctx;
    host.textContent = '';
    const list = await loadList(ctx);
    if (!list) { host.appendChild(el('div', { class: 'card' }, el('h2', {}, t('Documentation')), el('p', { class: 'err-msg' }, t('The documentation is bundled with the desktop app. It is not available in this window.')))); return; }
    if (!list.length) { host.appendChild(el('div', { class: 'card' }, el('h2', {}, t('Documentation')), el('p', {}, t('This build has no articles.')))); return; }

    const search = el('input', { class: 'field', type: 'search', id: 'docs-q', placeholder: t('Search the documentation'), 'aria-label': t('Search the documentation'), autocomplete: 'off' });
    const rx = el('input', { type: 'checkbox', id: 'docs-rx' });
    const status = el('p', { class: 'sys-muted', role: 'status', 'aria-live': 'polite', style: 'margin:4px 0 0;color:var(--muted)' });
    const side = el('nav', { class: 'docs-side card', 'aria-label': t('Articles') });
    const article = el('article', { class: 'card', tabindex: '-1' });
    const toc = el('nav', { class: 'docs-toc card', 'aria-label': t('On this page') });
    host.append(
      el('div', { class: 'card' }, el('h2', {}, t('Documentation')), el('p', {}, t('One guide per feature, bundled with the app.')),
        el('div', { class: 'dx-row' }, search, el('label', {}, rx, ` ${t('Regex')}`)), status),
      el('div', { class: 'docs-wrap', style: 'margin-top:12px' }, side, article, toc),
    );
    attachRegexBuilder(search, { sample: () => list.map((a) => a.title), onApply: () => { rx.checked = true; go(); } });

    let current = null; let matches = null; // matches: Map slug -> count
    const groups = [...new Set(list.map((a) => a.group))];

    function drawSide() {
      side.textContent = '';
      for (const g of groups) {
        const items = list.filter((a) => a.group === g && (!matches || matches.has(a.slug)));
        if (!items.length) continue;
        side.appendChild(el('h3', { style: 'margin:10px 10px 4px;font-size:13px;color:var(--muted)' }, g));
        for (const a of items) {
          const b = el('button', { type: 'button', 'aria-current': a.slug === current ? 'page' : false, onclick: () => open(a.slug) }, a.title, matches ? el('small', {}, `${matches.get(a.slug)} ${t('matches')}`) : null);
          side.appendChild(b);
        }
      }
      if (!side.children.length) side.appendChild(el('p', { style: 'padding:8px;color:var(--muted)' }, t('No article matches.')));
    }

    async function open(slug, { focus = true } = {}) {
      const meta = list.find((a) => a.slug === slug);
      if (!meta) { ctx.notify('error', t('Not found'), t('That article is not in this build.')); return; }
      current = slug;
      let md = meta.markdown;
      if (md == null) { const r = await ctx.call('read', { slug }); if (!r.ok) { article.textContent = r.error; return; } md = meta.markdown = r.markdown; }
      article.textContent = '';
      article.appendChild(renderMarkdown(md, { label: meta.title, idPrefix: '', onLink: (href) => open(href.replace(/#.*$/, '').replace(/\.md$/, '').split('/').pop()) }));
      const re = buildQuery(search.value.trim(), rx.checked);
      const n = re instanceof RegExp ? highlight(article, re) : 0;
      toc.textContent = '';
      toc.appendChild(el('h3', { style: 'margin:6px 10px;font-size:13px' }, t('On this page')));
      for (const h of extractHeadings(md).filter((x) => x.level <= 3)) {
        toc.appendChild(el('a', { href: `#${h.id}`, style: `padding-left:${10 + (h.level - 1) * 10}px`, onclick: (e) => { e.preventDefault(); article.querySelector(`[id="${h.id}"]`)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }); } }, h.text));
      }
      drawSide();
      if (n) article.querySelector('mark')?.scrollIntoView({ block: 'center' });
      if (focus) article.focus({ preventScroll: true });
    }

    async function go() {
      const q = search.value.trim();
      const re = buildQuery(q, rx.checked);
      if (re instanceof Error) { status.textContent = `${t('Not a valid pattern')}: ${re.message}`; return; }
      if (!re) { matches = null; status.textContent = ''; drawSide(); if (current) open(current, { focus: false }); return; }
      const all = await loadAll(ctx);
      matches = new Map();
      for (const a of all) { const hay = `${a.title}\n${a.markdown || ''}`; const c = (hay.match(re) || []).length; if (c) matches.set(a.slug, c); }
      status.textContent = matches.size ? `${matches.size} ${t('articles match')}` : t('No article matches.');
      drawSide();
      const first = [...matches.keys()][0];
      if (first && (!current || !matches.has(current))) open(first, { focus: false }); else if (current) open(current, { focus: false });
    }
    let timer; search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(go, 150); }); rx.addEventListener('change', go);

    const onOpen = (e) => { if (!article.isConnected) { window.removeEventListener('mqb:open-tool', onOpen); return; } if (e.detail?.id === 'offline-docs' && e.detail.slug) open(e.detail.slug); };
    window.addEventListener('mqb:open-tool', onOpen);
    drawSide();
    const pending = takePending('offline-docs');
    open(pending?.slug && list.some((a) => a.slug === pending.slug) ? pending.slug : (list.find((a) => a.slug === 'getting-started') || list[0]).slug, { focus: false });
  },
};
