// "Live speed" page: download and upload speed as live charts.
import { mountLiveChart, formatBytesPerSecond } from './liveline.js';
import { el, ensureCss, openTool } from './ui.js';

export default {
  id: 'live-charts',
  title: 'Live speed',
  icon: 'M3 17l5-6 4 3 4-7 5 5M3 21h18',
  category: 'docs',
  description: 'Download and upload speed as live charts that scroll with time.',
  commands(ctx) { return [[ctx.t('Open live speed'), '', () => openTool(ctx, 'live-charts')]]; },

  async render(host, ctx) {
    ensureCss();
    const { t } = ctx;
    host.textContent = '';
    const dlBox = el('div'); const upBox = el('div');
    const note = el('p', { style: 'color:var(--muted)', role: 'status' }, t('Waiting for the engine…'));
    const pauseBtn = el('button', { class: 'btn', type: 'button', 'aria-pressed': 'false' }, t('Pause charts'));
    host.appendChild(el('div', { class: 'card' }, el('h2', {}, t('Live speed')),
      el('p', {}, t('Each point is a real reading from the engine, once a second. Nothing is drawn between readings.')),
      el('div', { class: 'dx-row' }, pauseBtn), note,
      el('h3', {}, t('Download')), dlBox, el('h3', {}, t('Upload')), upBox));
    const dl = mountLiveChart(dlBox, { label: t('Download speed'), format: formatBytesPerSecond, color: getComputedStyle(host).getPropertyValue('--accent').trim() || '#e8590c' });
    const up = mountLiveChart(upBox, { label: t('Upload speed'), format: formatBytesPerSecond, color: getComputedStyle(host).getPropertyValue('--up').trim() || '#1a7f37' });

    let paused = false; let lastEvent = 0; let timer = 0; let off = null; let busy = false;
    pauseBtn.onclick = () => { paused = !paused; pauseBtn.setAttribute('aria-pressed', String(paused)); pauseBtn.textContent = paused ? t('Resume charts') : t('Pause charts'); dl.setPaused(paused); up.setPaused(paused); };
    // Engine events that carry speeds feed the charts directly.
    if (ctx.onEvent) off = ctx.onEvent((e) => { if (paused || !e || typeof e !== 'object') return; const d = e.dlspeed ?? e.downloadSpeed; const u = e.upspeed ?? e.uploadSpeed; if (d == null && u == null) return; lastEvent = Date.now(); if (d != null) dl.push(d); if (u != null) up.push(u); });
    const poll = async () => {
      if (!dlBox.isConnected) { clearInterval(timer); off?.(); dl.destroy(); up.destroy(); return; }
      if (paused || busy || Date.now() - lastEvent < 3000) return;
      busy = true;
      try {
        const list = await ctx.api.torrents.list();
        const now = Date.now();
        dl.push(list.reduce((s, x) => s + (+x.dlspeed || 0), 0), now); up.push(list.reduce((s, x) => s + (+x.upspeed || 0), 0), now);
        note.textContent = `${list.length} ${t('torrents')}.`;
      } catch (e) { note.textContent = `${t('The engine did not answer')}: ${e.message}`; } finally { busy = false; }
    };
    timer = setInterval(poll, 1000); poll();
  },
};
