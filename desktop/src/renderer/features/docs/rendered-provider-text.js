// Shows how provider-written text (release notes, descriptions) is displayed: through the safe Markdown renderer only.
import { renderMarkdown } from './markdown.js';
import { el, ensureCss } from './ui.js';

export default {
  id: 'rendered-provider-text',
  title: 'Markdown preview',
  icon: 'M3 6h18v12H3zM7 15V9l2.5 3L12 9v6m3-3h4m-2-2l2 2-2 2',
  category: 'docs',
  description: 'Paste release notes or a description and see it rendered the same safe way the app shows provider text.',
  commands: () => [],

  async render(host, ctx) {
    ensureCss();
    const { t } = ctx;
    host.textContent = '';
    const input = el('textarea', { class: 'field', rows: '8', 'aria-label': t('Markdown text'), style: 'width:100%;box-sizing:border-box;font-family:var(--mono,monospace)' });
    input.value = ctx.store.get('sample', '## Release notes\n\n- Faster **start-up**\n- Fixed a crash when a magnet link had no name\n\nSee [the project](https://github.com/Ding-Ding-Projects/material-qbitorrent-new).');
    const out = el('div', { 'aria-live': 'polite' });
    host.appendChild(el('div', { class: 'card' }, el('h2', {}, t('Markdown preview')),
      el('p', {}, t('Links open only for http and https. Pictures load only from this app or from image data. Raw HTML is shown as text, never run.')), input));
    host.appendChild(el('div', { class: 'card', style: 'margin-top:12px' }, el('h3', {}, t('Rendered')), out));
    const draw = () => { ctx.store.set('sample', input.value); out.textContent = ''; out.appendChild(renderMarkdown(input.value, { label: t('Rendered preview'), emptyText: t('No notes were provided.') })); };
    input.addEventListener('input', draw); draw();
  },
};
