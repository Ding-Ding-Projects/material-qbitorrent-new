export default {
  id: 'external-editor',
  title: 'Open in editor',
  icon: 'M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14',
  category: 'tools',
  description: 'Open a downloaded file or folder in VS Code or the default app.',
  commands(ctx) {
    return [
      [ctx.t('Open in editor'), '', () => ctx.switchView('tools')],
      [ctx.t('Open download folder in VS Code'), '', async () => {
        try {
          const savePath = (await ctx.api.settings.get())?.savePath;
          if (!savePath) return ctx.notify('error', 'No download folder', 'Set a download folder in Settings first.');
          const r = await ctx.call('openDownloadFolder', { path: savePath });
          if (r?.ok) ctx.notify('success', 'Opened in VS Code', savePath); else ctx.notify('error', 'Could not open the folder', r?.error || 'Unknown error.');
        } catch (e) { ctx.notify('error', 'Could not open the folder', e.message); }
      }],
    ];
  },
  async render(host, ctx) {
    const { esc, t } = ctx;
    const st = { path: ctx.store.get('last', '') };
    host.innerHTML = `<div class="card">
      <h2>${esc(t('Open in editor'))}</h2><p id="ee-status">${esc(t('Checking for VS Code...'))}</p>
      <div class="row2" style="margin-top:0"><button class="btn" id="ee-file">${esc(t('Choose file...'))}</button><button class="btn" id="ee-folder">${esc(t('Choose folder...'))}</button><button class="btn" id="ee-dl">${esc(t('Use download folder'))}</button></div>
      <div class="row2"><input class="field mono" id="ee-path" aria-label="${esc(t('Path to open'))}" placeholder="${esc(t('Path to a file or folder'))}" spellcheck="false" /></div>
      <div class="row2"><button class="btn primary" id="ee-code">${esc(t('Open in VS Code'))}</button><button class="btn" id="ee-sys">${esc(t('Open with default app'))}</button></div>
      <p class="err-msg" id="ee-err" role="alert" hidden></p></div>`;
    const $ = (s) => host.querySelector(s);
    const err = $('#ee-err');
    $('#ee-path').value = st.path;
    $('#ee-path').oninput = (e) => { st.path = e.target.value.trim(); };
    const show = (m) => { err.textContent = m; err.hidden = !m; };
    const det = await ctx.call('detect');
    if (det?.found) $('#ee-status').textContent = `${t('VS Code found')} (${det.via}): ${det.path}`;
    else { $('#ee-status').textContent = t('VS Code was not found. You can still open items with the default app.'); $('#ee-code').disabled = true; }
    async function pick(folder) {
      const r = await ctx.call('pick', { folder });
      if (r?.ok) { st.path = r.path; $('#ee-path').value = r.path; ctx.store.set('last', r.path); show(''); }
      else if (!r?.canceled) show(r?.error || 'Could not open the dialog.');
    }
    async function open(app) {
      show('');
      if (!st.path) return show(t('Choose a file or folder first.'));
      const r = await ctx.call('open', { path: st.path, with: app });
      if (r?.ok) { ctx.store.set('last', st.path); ctx.notify('success', app === 'system' ? 'Opened' : 'Opened in VS Code', st.path); }
      else show(r?.error || 'Could not open it.');
    }
    $('#ee-file').onclick = () => pick(false);
    $('#ee-folder').onclick = () => pick(true);
    $('#ee-dl').onclick = async () => { const s = (await ctx.api.settings.get())?.savePath; if (s) { st.path = s; $('#ee-path').value = s; } else show(t('No download folder is set.')); };
    $('#ee-code').onclick = () => open('code');
    $('#ee-sys').onclick = () => open('system');
  },
};
