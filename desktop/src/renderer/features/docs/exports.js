// Export centre: take your data out in the format that suits it, and bring settings and rules back in.
import { FORMATS, exportRows, describeExport, importRows, stripSecrets, diffValues, planByName, flattenObject } from './exporters.js';
import { mountProgress } from './progress.js';
import { el, ensureCss, saveText, copyText, openTool } from './ui.js';

const ALL_FORMATS = Object.keys(FORMATS);
const call = (ctx, ch, ...a) => ctx.api.call(ch, ...a);

/** Each dataset knows how to load itself and which formats suit it. `object` datasets keep their shape in JSON. */
export const DATASETS = [
  { id: 'torrents', label: 'Torrents', load: async (ctx) => ({ rows: await ctx.api.torrents.list() }) },
  { id: 'settings', label: 'Settings (secrets removed)', object: true, load: async (ctx) => { const removed = []; const s = stripSecrets(await ctx.api.settings.get(), removed); return { object: s, rows: flattenObject(s), removed }; }, importable: true },
  { id: 'rss', label: 'RSS feeds and rules', load: async (ctx) => { const r = await call(ctx, 'rss:get'); const c = r?.config || {}; return { rows: [...(c.feeds || []).map((f) => ({ type: 'feed', ...f })), ...(c.rules || []).map((x) => ({ type: 'rule', ...x }))] }; }, importable: true },
  { id: 'speed-rules', label: 'Smart speed rules', load: async (ctx) => ({ rows: (await call(ctx, 'speed:get'))?.rules || [] }), importable: true },
  { id: 'log', label: 'Execution log', load: async (ctx) => ({ rows: await call(ctx, 'log:get') }) },
  { id: 'notifications', label: 'Notification history', load: async () => { let rows = []; try { rows = JSON.parse(localStorage.getItem('mqb.notifications') || '[]'); } catch { rows = []; } return { rows, empty: 'No notification history is stored on this device yet.' }; } },
  { id: 'changelog', label: 'Changelog', load: async (ctx) => { const r = await ctx.call('changelog', {}); if (!r?.ok) throw new Error(r?.error || 'The changelog file is not in this build.'); return { rows: r.entries }; } },
];

export function buildExport(data, format, { bom = false, title = '' } = {}) {
  if (data.object && format === 'json') {
    const text = JSON.stringify({ schema: 'mqb-settings/1', settings: data.object }, null, 2) + '\n';
    const notes = data.removed?.length ? [`Left out on purpose (secrets): ${data.removed.join(', ')}.`] : [];
    return { text, format, mime: 'application/json;charset=utf-8', ext: 'json', columns: [], rowCount: 1, encoding: 'UTF-8', lineEnding: 'LF', schema: 'mqb-settings/1', lossless: true, notes };
  }
  const r = exportRows(data.rows || [], format, { bom, title, schema: data.object ? 'mqb-settings/1' : undefined });
  if (data.removed?.length) r.notes.unshift(`Left out on purpose (secrets): ${data.removed.join(', ')}.`);
  return r;
}

export default {
  id: 'exports',
  title: 'Export centre',
  icon: 'M12 3v12m0 0l-4-4m4 4l4-4M5 21h14',
  category: 'docs',
  description: 'Export your torrents, settings, rules, log and more in the format you choose. Bring settings and rules back in.',
  commands(ctx) { return [[ctx.t('Open export centre'), '', () => openTool(ctx, 'exports')]]; },

  async render(host, ctx) {
    ensureCss();
    const { t } = ctx;
    host.textContent = '';
    const dsSel = el('select', { class: 'field', id: 'ex-ds', 'aria-label': t('What to export') }, ...DATASETS.map((d) => el('option', { value: d.id }, t(d.label))));
    const fmtSel = el('select', { class: 'field', id: 'ex-fmt', 'aria-label': t('Format') }, ...ALL_FORMATS.map((f) => el('option', { value: f }, FORMATS[f].label)));
    const bom = el('input', { type: 'checkbox', id: 'ex-bom' });
    const bomLabel = el('label', {}, bom, ` ${t('Add a byte order mark (helps Excel read UTF-8)')}`);
    const disclose = el('div', { class: 'dx-note', role: 'status', 'aria-live': 'polite' }, t('Loading…'));
    const preview = el('pre', { tabindex: '0', 'aria-label': t('Preview'), style: 'max-height:240px;overflow:auto;padding:10px;border-radius:var(--r-s);background:var(--surface-high);white-space:pre' });
    const go = el('button', { class: 'btn primary', type: 'button' }, t('Export'));
    const cp = el('button', { class: 'btn', type: 'button' }, t('Copy'));
    host.appendChild(el('div', { class: 'card' },
      el('h2', {}, t('Export centre')),
      el('p', {}, t('Pick the data and a format. Before anything is saved, this page says what the format changes. Secrets such as passwords and tokens are never exported.')),
      el('div', { class: 'dx-row' }, el('label', {}, t('Data'), ' ', dsSel), el('label', {}, t('Format'), ' ', fmtSel), bomLabel),
      disclose, el('div', { class: 'dx-row' }, go, cp), preview));

    let data = null; let result = null; let seq = 0;
    async function refresh({ reload = true } = {}) {
      const my = ++seq;
      const ds = DATASETS.find((d) => d.id === dsSel.value);
      bomLabel.hidden = !['csv', 'tsv'].includes(fmtSel.value);
      try {
        if (reload || !data || data.id !== ds.id) { disclose.textContent = t('Loading…'); data = { id: ds.id, ...(await ds.load(ctx)) }; }
        if (my !== seq) return;
        result = buildExport(data, fmtSel.value, { bom: bom.checked, title: ds.label });
        disclose.textContent = `${data.empty && !result.rowCount ? `${data.empty} ` : ''}${describeExport(result)}`;
        preview.textContent = result.text.replace(/^﻿/, '').slice(0, 4000) + (result.text.length > 4000 ? '\n…' : '');
        go.disabled = cp.disabled = false;
      } catch (e) { if (my !== seq) return; result = null; go.disabled = cp.disabled = true; disclose.textContent = `${t('Could not read this data')}: ${e.message}`; preview.textContent = ''; }
    }
    dsSel.onchange = () => refresh(); fmtSel.onchange = () => refresh({ reload: false }); bom.onchange = () => refresh({ reload: false });
    go.onclick = async () => {
      if (!result) return;
      const res = await saveText(ctx, `${dsSel.value}.${result.ext}`, result.text, result.mime);
      if (res && res.canceled) return;
      if (res && res.ok === false) ctx.notify('error', t('Export failed'), res.error || ''); else ctx.notify('success', t('Exported'), `${result.rowCount} ${t('rows')}. ${result.encoding}. ${result.lineEnding}.`);
    };
    cp.onclick = () => result && copyText(ctx, result.text.replace(/^﻿/, ''), t('The export'));
    await refresh();

    // ---------- import ----------
    const imp = el('div', { class: 'card', style: 'margin-top:12px' });
    host.appendChild(imp);
    imp.append(el('h2', {}, t('Import settings and rules')), el('p', {}, t('Choose a JSON file from this page. You see exactly what would change before anything is applied.')));
    const kind = el('select', { class: 'field', 'aria-label': t('What the file contains') }, ...DATASETS.filter((d) => d.importable).map((d) => el('option', { value: d.id }, t(d.label))));
    const file = el('input', { type: 'file', accept: '.json,application/json,.ndjson,.csv', 'aria-label': t('Choose a file to import') });
    const out = el('div', { 'aria-live': 'polite' });
    imp.append(el('div', { class: 'dx-row' }, kind, file), out);
    file.onchange = async () => { const f = file.files[0]; if (f) await preview_(f); };

    async function preview_(f) {
      out.textContent = '';
      let text; try { text = await f.text(); } catch (e) { out.appendChild(el('p', { class: 'err-msg' }, e.message)); return; }
      const id = kind.value; const ds = DATASETS.find((d) => d.id === id);
      let incoming; let plan;
      try {
        if (id === 'settings') {
          const v = JSON.parse(text); const s = v && v.settings && v.schema ? v.settings : v;
          const removed = []; incoming = stripSecrets(s, removed);
          const cur = (await ds.load(ctx)).object;
          plan = { kind: 'settings', diff: diffValues(cur, incoming).filter((d) => d.kind !== 'removed'), removed, current: cur, incoming };
        } else {
          const ext = /\.(\w+)$/.exec(f.name)?.[1]?.toLowerCase();
          incoming = importRows(text, ext === 'csv' ? 'csv' : ext === 'ndjson' ? 'ndjson' : 'json');
          const cur = (await ds.load(ctx)).rows;
          if (id === 'rss') {
            const feeds = planByName(cur.filter((r) => r.type === 'feed'), incoming.filter((r) => r.type === 'feed'), 'url');
            const rules = planByName(cur.filter((r) => r.type === 'rule'), incoming.filter((r) => r.type === 'rule'));
            plan = { kind: 'rss', feeds, rules };
          } else plan = { kind: 'speed', rules: planByName(cur, incoming) };
        }
      } catch (e) { out.appendChild(el('p', { class: 'err-msg', role: 'alert' }, `${t('This file cannot be imported')}: ${e.message}`)); return; }
      showPlan(plan);
    }

    function showPlan(plan) {
      out.textContent = '';
      const lines = [];
      if (plan.kind === 'settings') { for (const d of plan.diff) lines.push([d.kind, d.path, d.before === undefined ? '' : JSON.stringify(d.before), JSON.stringify(d.after)]); if (plan.removed.length) lines.push(['skipped', plan.removed.join(', '), '', 'secrets in the file are ignored']); }
      else {
        const part = (label, p, nameOf) => { p.add.forEach((r) => lines.push(['added', `${label} ${nameOf(r)}`, '', ''])); p.change.forEach((c) => lines.push(['changed', `${label} ${nameOf(c.after)}`, JSON.stringify(c.before), JSON.stringify(c.after)])); };
        if (plan.kind === 'rss') { part('feed', plan.feeds, (r) => r.url); part('rule', plan.rules, (r) => r.name); } else part('rule', plan.rules, (r) => r.name);
      }
      if (!lines.length) { out.appendChild(el('p', {}, t('Nothing would change. The file matches what is here.'))); return; }
      out.appendChild(el('p', { class: 'dx-note' }, `${lines.length} ${t('changes')}. ${t('Existing items that are not in the file are left alone.')}`));
      const tbl = el('table', { class: 'dx-table' }, el('thead', {}, el('tr', {}, ...['Change', 'Item', 'Now', 'In the file'].map((h) => el('th', { scope: 'col' }, t(h))))), el('tbody', {}, ...lines.map(([k, a, b, c]) => el('tr', {}, el('td', { class: k === 'added' ? 'dx-add' : k === 'skipped' ? '' : 'dx-del' }, t(k)), el('td', {}, a), el('td', {}, b), el('td', {}, c)))));
      const apply = el('button', { class: 'btn primary', type: 'button' }, t('Apply these changes'));
      const area = el('div', { style: 'margin-top:10px' });
      apply.onclick = () => { apply.disabled = true; run(plan, area); };
      out.append(el('div', { style: 'overflow:auto' }, tbl), el('div', { class: 'dx-row' }, apply), area);
    }

    function run(plan, area) {
      const steps = [];
      if (plan.kind === 'settings') {
        const READ_ONLY = /^(has[A-Z]|isMagnetHandler$)/;
        const tops = [...new Set(plan.diff.map((d) => d.path.split('.')[0]))].filter((k) => !READ_ONLY.test(k));
        const patch = {};
        for (const k of tops) { const a = plan.current[k]; const b = plan.incoming[k]; patch[k] = a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(b) ? { ...a, ...b } : b; }
        steps.push({ id: 'apply', label: t('Apply the settings'), run: async () => { const res = await ctx.api.settings.set(patch); if (res && res.ok === false) throw new Error(res.error || 'The settings were not accepted.'); } });
        steps.push({ id: 'verify', label: t('Read the settings back'), run: async () => {
          const now = stripSecrets(await ctx.api.settings.get());
          const missing = plan.diff.filter((d) => !READ_ONLY.test(d.path.split('.').at(-1)) && !READ_ONLY.test(d.path.split('.')[0]) && JSON.stringify(getPath(now, d.path)) !== JSON.stringify(d.after));
          if (missing.length) throw new Error(`These did not change: ${missing.map((m) => m.path).join(', ')}`);
        } });
      } else {
        const jobs = [];
        if (plan.kind === 'rss') { for (const f of [...plan.feeds.add]) jobs.push(['rss:add-feed', { url: f.url, name: f.name }, `feed ${f.url}`]); for (const r of [...plan.rules.add, ...plan.rules.change.map((c) => c.after)]) jobs.push(['rss:save-rule', stripType(r), `rule ${r.name}`]); }
        else for (const r of [...plan.rules.add, ...plan.rules.change.map((c) => c.after)]) jobs.push(['speed:save-rule', r, `rule ${r.name}`]);
        steps.push({ id: 'validate', label: t('Check every item'), run: async () => { if (!jobs.length) throw new Error('There is nothing to apply.'); } });
        jobs.forEach(([ch, payload, label], i) => steps.push({ id: `job${i}`, label: `${t('Apply')} ${label}`, run: async () => { const res = await call(ctx, ch, payload); if (res && res.ok === false) throw new Error(res.error || 'Not accepted.'); } }));
      }
      mountProgress(area, steps, { title: t('Import'), notify: ctx.notify, onDone: (r) => { if (r.ok) ctx.notify('success', t('Imported'), t('The changes were applied.')); } });
    }
  },
};

const stripType = (r) => { const { type, ...rest } = r; void type; return rest; };
function getPath(o, p) { return p.split('.').reduce((c, k) => (c == null ? undefined : c[k]), o); }
