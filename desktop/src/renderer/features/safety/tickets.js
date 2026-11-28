// Support desk: a local recovery desk. Nothing is sent anywhere.
import { injectStyles, esc } from './ui.js';
import { stripSecrets } from './redact.js';

export function formatTicket(t) {
  const lines = [`Ticket ${t.id}`, `Created: ${new Date(t.created).toISOString()}`, '', 'Problem', t.text || '(none)', ''];
  if (t.diagnostics) {
    const d = t.diagnostics;
    lines.push('Diagnostics', `App version: ${d.version}`, `Platform: ${d.platform}`, `Engine: ${d.engine}`, '', 'Settings (secrets removed)', JSON.stringify(d.settings, null, 2), '', `Log (last ${d.log.length} lines)`, ...d.log);
  }
  return lines.join('\n');
}

export const logLine = (x) => (typeof x === 'string' ? x : x && x.message !== undefined ? `${x.at ? new Date(x.at).toISOString() : ''} [${x.level || 'info'}] ${x.message}`.trim() : JSON.stringify(x));

export async function collectDiagnostics(ctx) {
  const info = (await ctx.call('diagnostics').catch(() => null)) || {};
  const s = await ctx.api.settings.get().catch(() => ({}));
  let log = [];
  try {
    const l = await ctx.api.call('log:get');
    const arr = Array.isArray(l) ? l : Array.isArray(l?.lines) ? l.lines : [];
    log = arr.slice(-200).map(logLine);
  } catch { log = []; }
  const clean = stripSecrets(s || {});
  return { version: info.version || 'unknown', platform: info.platform || (typeof navigator !== 'undefined' ? navigator.platform : 'unknown'), engine: clean.engine || 'unknown', settings: clean, log };
}

export async function renderTickets(host, ctx) {
  injectStyles();
  let tickets = ctx.store.get('tickets', []);
  let draft = null;
  host.innerHTML = `<div class="card mqb-pane"><h2>Support desk</h2>
    <p>Write down what went wrong and collect diagnostics. Tickets stay on this computer: nothing is sent anywhere and nobody is reading them.</p>
    <label>What is the problem?<textarea data-text></textarea></label>
    <div class="mqb-row"><button class="btn" data-diag>Collect diagnostics</button><button class="btn primary" data-save>Save ticket</button><button class="btn ghost" data-folder>Open data folder</button><span class="mqb-note" data-msg role="status"></span></div>
    <h3 style="margin:16px 0 4px">Saved tickets</h3><div class="mqb-list" data-list></div></div>`;
  const q = (s) => host.querySelector(s);
  const draw = () => {
    q('[data-list]').innerHTML = tickets.length ? tickets.slice().reverse().map((t) => `<div class="mqb-item"><header><b>${esc(new Date(t.created).toLocaleString())}</b><span><button class="btn" data-exp="${esc(t.id)}">Export .txt</button> <button class="btn danger" data-del="${esc(t.id)}">Delete</button></span></header><div>${esc((t.text || '').slice(0, 240)) || '<i>No description</i>'}</div><small class="mqb-note">${t.diagnostics ? 'Diagnostics attached' : 'No diagnostics'}</small></div>`).join('') : '<p class="mqb-note">No tickets yet.</p>';
    host.querySelectorAll('[data-exp]').forEach((b) => (b.onclick = async () => {
      const t = tickets.find((x) => x.id === b.dataset.exp);
      const r = await ctx.api.saveFile({ name: `ticket-${t.id}.txt`, text: formatTicket(t), mime: 'text/plain' });
      if (r && r.ok) ctx.notify('ok', 'Ticket exported', r.path || ''); else if (!r?.canceled) ctx.notify('err', 'Export failed', (r && r.error) || '');
    }));
    host.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => {
      if (!ctx.confirmTwice(b, 'Press again to delete')) return;
      tickets = tickets.filter((x) => x.id !== b.dataset.del); ctx.store.set('tickets', tickets); draw();
    }));
  };
  q('[data-diag]').onclick = async () => { q('[data-msg]').textContent = 'Collecting...'; draft = await collectDiagnostics(ctx); q('[data-msg]').textContent = `Diagnostics ready: ${draft.log.length} log lines, secrets removed.`; };
  q('[data-save]').onclick = () => {
    const text = q('[data-text]').value.trim();
    if (!text && !draft) { q('[data-msg]').textContent = 'Describe the problem first.'; return; }
    tickets.push({ id: Math.random().toString(36).slice(2, 8), created: Date.now(), text, diagnostics: draft });
    tickets = tickets.slice(-100); ctx.store.set('tickets', tickets);
    draft = null; q('[data-text]').value = ''; q('[data-msg]').textContent = 'Ticket saved on this computer.'; draw();
  };
  q('[data-folder]').onclick = async () => { const r = await ctx.call('openDataFolder'); q('[data-msg]').textContent = r && r.ok ? `Opened ${r.path}` : (r && r.error) || 'Could not open the folder.'; };
  draw();
}

export default {
  id: 'support-tickets',
  title: 'Support desk',
  icon: 'M4 5h16v11H8l-4 4zM8 9h8M8 12h5',
  category: 'safety',
  description: 'A local recovery desk: describe a problem, collect diagnostics, export a text file.',
  async render(host, ctx) { await renderTickets(host, ctx); },
  commands(ctx) { return [[ctx.t('Open Support desk'), '', () => ctx.switchView('tools')]]; },
};
