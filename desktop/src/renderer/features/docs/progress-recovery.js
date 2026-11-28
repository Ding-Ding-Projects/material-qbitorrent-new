// Progress and recovery: a real self-check that shows each step, and the retry and copy-details controls used elsewhere.
import { mountProgress } from './progress.js';
import { el, ensureCss, openTool } from './ui.js';

export default {
  id: 'progress-recovery',
  title: 'Self-check',
  icon: 'M9 12l2 2 4-4M12 3a9 9 0 100 18 9 9 0 000-18z',
  category: 'docs',
  description: 'Run a quick check of the engine, settings and storage. A failed step offers Retry from here and Copy details.',
  commands(ctx) { return [[ctx.t('Run self-check'), '', () => openTool(ctx, 'progress-recovery')]]; },

  async render(host, ctx) {
    ensureCss();
    const { t } = ctx;
    host.textContent = '';
    const area = el('div'); let running = null;
    const start = el('button', { class: 'btn primary', type: 'button' }, t('Run the check'));
    host.appendChild(el('div', { class: 'card' }, el('h2', {}, t('Self-check')), el('p', {}, t('Each step is a real read. If one fails, fix the cause and choose Retry from here: the steps that passed are not repeated.')), el('div', { class: 'dx-row' }, start)));
    host.appendChild(area);
    const steps = [
      { id: 'settings', label: t('Read the settings'), run: async () => { const s = await ctx.api.settings.get(); if (!s || typeof s !== 'object') throw new Error('The settings did not load.'); return s; } },
      { id: 'engine', label: t('Ask the engine for the torrent list'), run: async () => { const l = await ctx.api.torrents.list(); if (!Array.isArray(l)) throw new Error('The engine returned something unexpected.'); return l.length; } },
      { id: 'automation', label: t('Read the automation settings'), run: async () => { const a = await ctx.api.call('auto:get'); if (!a) throw new Error('Automation did not answer.'); } },
      { id: 'storage', label: t('Write and read local storage'), run: async () => { const k = 'mqb.selfcheck'; localStorage.setItem(k, '1'); if (localStorage.getItem(k) !== '1') throw new Error('Local storage did not keep the value.'); localStorage.removeItem(k); } },
    ];
    start.onclick = () => { if (running) return; start.disabled = true; running = mountProgress(area, steps, { title: t('Self-check'), notify: ctx.notify, onDone: () => { start.disabled = false; running = null; } }); };
  },
};
