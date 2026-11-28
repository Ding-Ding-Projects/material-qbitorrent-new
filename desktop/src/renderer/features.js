// RSS, search, execution log, automation settings, backups, torrent creator,
// help (changelog, docs, shortcuts) and the guided tour.
import { limitControl, rangeControl, timeWindow, wireRich } from './shell/richctl.js';
import { guard, checkField } from './shell/guard.js';
import { RANGES } from './shell/validate.js';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const info = (t) => `<button class="info" type="button" aria-label="About this setting" title="${esc(t)}" data-info="${esc(t)}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16v-5m0-3h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18"/></svg></button>`;
const sw = (id, on, label) => `<button class="switch" role="switch" id="${id}" aria-checked="${!!on}" aria-label="${esc(label)}"></button>`;
const row = (label, help, ctl, tip = '') => `<div class="setting"><span class="lbl">${label} ${tip ? info(tip) : ''}</span><p class="help">${help}</p><div class="ctl">${ctl}</div></div>`;
const bytes = (n) => { n = +n || 0; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return `${n.toFixed(n < 10 && i ? 1 : 0)} ${u[i]}`; };
const empty = (title, body, acts = '') => `<div class="empty" style="padding:28px 12px"><div><h2 style="font-size:20px">${esc(title)}</h2><p>${esc(body)}</p>${acts ? `<div class="acts">${acts}</div>` : ''}</div></div>`;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const esc2 = esc;

export function setupFeatures(ctx) {
  const { api, notify, $ } = ctx;
  const call = (ch, ...a) => api.call(ch, ...a);

  // ---------- Automation, desktop and backup cards in Settings ----------
  async function renderAutomationCards(host) {
    const a = await call('auto:get');
    const s = await api.settings.get();
    const kb = (v) => Math.round((v || 0) / 1024);
    const el = document.createElement('div');
    el.innerHTML = `
    <div class="card" id="set-auto"><h2>Automation</h2><p>Share limits, the download queue, alternative speeds and a watched folder.</p>
      ${row('Stop seeding at ratio', '0 means no limit. For example 2 stops after uploading twice the size.', rangeControl({ id: 'au-ratio', value: a.maxRatio, min: 0, max: 10, numMax: RANGES.ratio.max, step: 0.1, label: 'Stop seeding at ratio', emptyText: '' }), 'Like qBittorrent\'s share ratio limit.')}
      ${row('Stop seeding after (minutes)', '0 means no limit.', rangeControl({ id: 'au-mins', value: a.maxSeedMinutes, min: 0, max: 1440, numMax: RANGES.minutes.max, step: 15, unit: 'min', label: 'Stop seeding after' }))}
      ${row('When a limit is reached', 'Pause keeps the files and the torrent. Remove keeps the files and drops the torrent.', `<div class="seg" id="au-action">${['pause', 'remove'].map((v) => `<button data-v="${v}" aria-pressed="${a.limitAction === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div>`)}
      ${row('Download at most', 'Torrents beyond this wait in the queue. 0 means no limit.', rangeControl({ id: 'au-queue', value: a.maxActiveDownloads, min: 0, max: 20, numMax: RANGES.queue.max, step: 1, unit: 'at once', label: 'Download at most' }), 'The qBittorrent engine uses its own queue settings.')}
      ${row('Alternative speed limits', `${a.altActive ? '<b style="color:var(--up)">Active now.</b> ' : ''}Slower limits you can switch on, or schedule.`, `${sw('au-alt', a.altEnabled, 'Alternative speed limits')}`)}
      ${row('Alternative limits (KB/s)', 'Download / upload while alternative limits are on.', `${limitControl({ id: 'au-altdl', valueKb: kb(a.altLimits.dl), label: 'Alternative download limit', minKb: 1 })}${limitControl({ id: 'au-altup', valueKb: kb(a.altLimits.up), label: 'Alternative upload limit', minKb: 1 })}`)}
      ${row('Schedule', `Turn alternative limits on automatically.${a.scheduleActive ? ' <b style="color:var(--up)">In the scheduled window now.</b>' : ''}`, `${sw('au-sched', a.schedule.enabled, 'Use the schedule')}${timeWindow({ fromId: 'au-from', toId: 'au-to', from: a.schedule.from, to: a.schedule.to })}`)}
      ${row('Days', 'Days the schedule applies.', `<div class="chips" id="au-days">${DAYS.map((d, i) => `<button class="chip" data-d="${i}" aria-pressed="${a.schedule.days.includes(i)}">${d}</button>`).join('')}</div>`)}
      ${row('Watched folder', 'Any .torrent file saved here is added automatically, then renamed to .added.', `<input class="field" id="au-watch" value="${esc(a.watchDir)}" placeholder="${api.hosted ? '/downloads/watch' : 'Choose a folder'}">${api.hosted ? '' : '<button class="btn" id="au-watch-browse">Browse</button>'}`)}
      ${row('Default download goal', 'New torrents stop part-way and pause; press Resume to finish the rest. Each torrent can change it.', `<div class="seg" id="au-goal">${[['none', 'Everything'], ['percent', 'Percent'], ['bytes', 'Gigabytes']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${(a.defaultGoal?.type || 'none') === v}">${l}</button>`).join('')}</div><input class="field" style="min-width:90px;width:100px" id="au-goal-v" type="number" min="0.5" step="0.5" aria-label="Default goal amount" value="${a.defaultGoal ? (a.defaultGoal.type === 'percent' ? a.defaultGoal.value : a.defaultGoal.value / 1073741824) : ''}">`, 'For example 50 percent, or 10 gigabytes. Downloaded data is always kept.')}
      <footer style="justify-content:flex-start"><button class="btn primary" id="au-save">Save automation</button></footer>
    </div>
    ${api.hosted ? '' : `<div class="card"><h2>This computer</h2><p>How the app behaves on your desktop.</p>
      ${row('Keep the computer awake while downloading', 'Stops sleep only while something is downloading.', sw('dk-sleep', s.preventSleep, 'Keep awake while downloading'))}
      ${row('Start with the system', 'Opens the app when you sign in to your computer.', sw('dk-login', s.startWithSystem, 'Start with the system'))}
      ${row('How it starts', 'Minimized starts quietly in the tray (or on the taskbar) so downloads resume in the background.', `<div class="seg" id="dk-mode">${[['normal', 'Normal window'], ['minimized', 'Minimized']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${(s.startMode || 'normal') === v}">${l}</button>`).join('')}</div>`)}
      ${row('Close to the tray', 'Closing the window keeps downloads running in the tray. Quit from the tray menu.', sw('dk-tray', s.minimizeToTray, 'Close to the tray'))}
      ${row('Ask before quitting', 'If downloads, sharing or download machines are still running, the app asks before it quits, and offers to keep running in the tray instead.', sw('dk-confirm', s.confirmQuit !== false, 'Ask before quitting'))}
      ${row('Setup', 'Go through the first-run setup again: engine, download folder, magnet links and start-up.', '<button class="btn" id="set-rerun-setup">Run setup again</button>')}
      ${row('Recover from crashes', 'If the window crashes or freezes, it reloads by itself. Downloads keep running either way. Problems are written to crash.log.', sw('dk-crash', s.crashRecovery !== false, 'Recover from crashes'))}
    </div>`}
    <div class="card"><h2>Backup</h2><p>Move your settings to another computer or keep a copy. Passwords are never included.</p>
      ${row('Settings', 'Export to a JSON file, or import one.', '<button class="btn" id="bk-export">Export settings</button><button class="btn" id="bk-import">Import settings</button><input type="file" id="bk-file" accept=".json,application/json" hidden>')}
      ${row('Torrent list', 'Export every torrent as JSON, CSV or a list of magnet links.', '<button class="btn" data-exp="json">JSON</button><button class="btn" data-exp="csv">CSV</button><button class="btn" data-exp="magnets">Magnet links</button>')}
    </div>`;
    host.append(...el.children);
    await renderSpeedRules(host);
    wireRich(host);
    const dayCheck = () => (host.querySelectorAll('#au-days [aria-pressed="true"]').length || !$('#au-sched') || $('#au-sched').getAttribute('aria-checked') !== 'true' ? '' : 'Pick at least one day, or turn the schedule off.');
    const gs = guard({ root: host, reasonLabel: 'Save is off', buttons: ['#au-save'], fields: [
      { sel: '#au-ratio', kind: 'number', opts: { ...RANGES.ratio, label: 'The ratio' } }, { sel: '#au-mins', kind: 'number', opts: { ...RANGES.minutes, label: 'The seeding time' } },
      { sel: '#au-queue', kind: 'number', opts: { ...RANGES.queue, label: 'The download count' } },
      { sel: '#au-altdl', kind: 'number', opts: { ...RANGES.altKb, label: 'The alternative download limit' } }, { sel: '#au-altup', kind: 'number', opts: { ...RANGES.altKb, label: 'The alternative upload limit' } },
      { sel: '#au-from', kind: 'time', opts: { label: 'The start time' } }, { sel: '#au-to', kind: 'time', opts: { label: 'The end time' } },
      { sel: '#au-watch', kind: 'path', optional: true, opts: { label: 'The watched folder' } },
    ] });
    host.querySelectorAll('#au-ratio, #au-mins, #au-queue, #au-altdl, #au-altup, #au-watch, #au-goal-v').forEach((n) => { n.dataset.guarded = '1'; });
    const goalCheck = () => { const v = $('#au-goal-v'); const t = $('#au-goal [aria-pressed="true"]').dataset.v; if (t === 'none' || !v.value.trim()) return checkField(v, 'number', { emptyOk: true, label: 'The goal' }); return checkField(v, 'number', { ...(t === 'percent' ? RANGES.goalPercent : RANGES.goalGb), required: true, label: 'The goal' }); };
    $('#au-goal-v').addEventListener('input', goalCheck);
    host.querySelector('#au-days').addEventListener('click', () => { const m = dayCheck(); $('#au-save').disabled = !!m || !!gs.problem(); $('#au-save').title = m; });

    const toggle = (id, fn) => { const b = $(`#${id}`); if (b) b.onclick = async () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); await fn(v); }; };
    toggle('au-alt', (v) => call('auto:set', { altEnabled: v }).then(() => notify('ok', v ? 'Alternative speed limits on' : 'Alternative speed limits off', '')));
    toggle('dk-sleep', (v) => api.settings.set({ preventSleep: v }));
    toggle('dk-login', (v) => api.settings.set({ startWithSystem: v }));
    toggle('dk-tray', (v) => api.settings.set({ minimizeToTray: v }));
    toggle('dk-confirm', (v) => api.settings.set({ confirmQuit: v }));
    toggle('dk-crash', (v) => api.settings.set({ crashRecovery: v }));
    const rerun = $('#set-rerun-setup'); if (rerun) rerun.onclick = () => (window.__mqbStartOnboarding ? window.__mqbStartOnboarding() : notify('info', 'Setup is not available yet', ''));
    const mode = $('#dk-mode');
    if (mode) mode.onclick = async (e) => { const b = e.target.closest('[data-v]'); if (!b) return; mode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); await api.settings.set({ startMode: b.dataset.v }); notify('ok', b.dataset.v === 'minimized' ? 'Starts minimized' : 'Starts in a normal window', s.startWithSystem ? '' : 'Turn on "Start with the system" for this to take effect at sign-in.'); };
    $('#au-action').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) $('#au-action').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); };
    $('#au-goal').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) $('#au-goal').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); };
    $('#au-days').onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); };
    $('#au-watch-browse') && ($('#au-watch-browse').onclick = async () => { const p = await api.torrents.pickFolder(); if (p) $('#au-watch').value = p; });
    $('#au-save').onclick = async () => {
      if (!goalCheck().ok) return $('#au-goal-v').focus();
      const num = (id) => Math.max(0, +$(id).value || 0);
      await call('auto:set', {
        maxRatio: num('#au-ratio'), maxSeedMinutes: Math.round(num('#au-mins')), maxActiveDownloads: Math.round(num('#au-queue')),
        limitAction: $('#au-action [aria-pressed="true"]').dataset.v,
        altLimits: { dl: Math.max(1, num('#au-altdl')) * 1024, up: Math.max(1, num('#au-altup')) * 1024 },
        schedule: { enabled: $('#au-sched').getAttribute('aria-checked') === 'true', from: $('#au-from').value, to: $('#au-to').value, days: [...document.querySelectorAll('#au-days [aria-pressed="true"]')].map((b) => +b.dataset.d) },
        watchDir: $('#au-watch').value.trim(),
      });
      const gt = $('#au-goal [aria-pressed="true"]').dataset.v;
      const gv = +$('#au-goal-v').value;
      await call('goals:set-default', gt === 'none' || !(gv > 0) ? null : { type: gt, value: gt === 'percent' ? Math.min(99, gv) : Math.round(gv * 1073741824) });
      notify('ok', 'Automation saved', '');
    };
    $('#au-sched').onclick = () => { const b = $('#au-sched'); b.setAttribute('aria-checked', b.getAttribute('aria-checked') !== 'true'); };
    $('#bk-export').onclick = async () => { const data = await api.exportSettings(); await api.saveFile({ name: 'material-qbittorrent-settings.json', text: JSON.stringify(data, null, 2), mime: 'application/json' }); notify('ok', 'Settings exported', ''); };
    $('#bk-import').onclick = () => $('#bk-file').click();
    $('#bk-file').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const r = await api.importSettings(JSON.parse(await f.text())); notify(r.ok ? 'ok' : 'bad', r.ok ? 'Settings imported' : 'Import failed', r.error || ''); ctx.rerenderSettings(); }
      catch { notify('bad', 'Import failed', 'That file is not valid JSON.'); }
    };
    document.querySelectorAll('[data-exp]').forEach((b) => (b.onclick = async () => {
      const r = await call('torrents:list-export', { format: b.dataset.exp });
      if (!r.ok) return notify('bad', 'Export failed', r.error || '');
      await api.saveFile({ name: `torrents.${r.ext}`, text: r.text, mime: r.mime });
      notify('ok', 'Torrent list exported', '');
    }));
  }

  // ---------- Smart speed limits ----------
  const WHEN = {
    schedule: 'On a schedule',
    size: 'While a big torrent downloads',
    process: 'While a game or app is open',
    homeassistant: 'From Home Assistant',
    vpn: 'When NordVPN is on or off',
  };
  const describe = (r) => {
    const w = r.when || {};
    const cap = [r.dlKb ? `↓ ${r.dlKb} KB/s` : '', r.upKb ? `↑ ${r.upKb} KB/s` : ''].filter(Boolean).join(' ');
    const cond = w.type === 'schedule' ? `${w.from}–${w.to} on ${(w.days || []).map((d) => DAYS[d]).join(', ') || 'no days'}`
      : w.type === 'size' ? `a download of ${w.minGb} GB or more is running`
      : w.type === 'process' ? `${[w.steam ? 'any Steam game' : '', w.names].filter(Boolean).join(', ') || '(no apps listed)'} is running`
      : w.type === 'homeassistant' ? `${w.entity} ${w.op === 'not' ? 'is not' : 'is'} "${w.value}"`
      : w.type === 'vpn' ? `NordVPN is ${w.state}` : '';
    return `${cap} when ${cond}`;
  };
  async function renderSpeedRules(host) {
    const sp = await call('speed:get');
    const el = document.createElement('div');
    el.className = 'card';
    el.id = 'set-speedrules';
    el.innerHTML = `<h2>Smart speed limits</h2><p>Cap download and upload speed automatically. When several rules apply, the lowest cap wins. ${sp.active.length ? `<b style="color:var(--up)">Active now: ${esc(sp.active.join(', '))}</b>` : 'No rule is active right now.'}</p>
      ${sp.rules.map((r) => `<div class="item" style="display:flex;gap:10px;align-items:center;margin-bottom:6px;${sp.active.includes(r.name) ? 'outline:2px solid var(--up)' : ''}"><span style="flex:1;min-width:0"><b>${esc(r.name)}</b> <small style="color:var(--muted)">${esc(WHEN[r.when?.type] || '')}</small><br><small>${esc(describe(r))}</small></span>${sw(`sr-on-${btoa(unescape(encodeURIComponent(r.name))).replace(/=/g, '')}`, r.enabled, `Enable ${r.name}`).replace('<button', `<button data-srtoggle="${esc(r.name)}"`)}<button class="btn" data-sredit="${esc(r.name)}">Edit</button><button class="iconbtn" data-srdel="${esc(r.name)}" aria-label="Delete rule ${esc(r.name)}"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`).join('') || '<p style="color:var(--muted)">No rules yet. Add one below.</p>'}
      <h3 style="margin:18px 0 8px">Add or edit a rule</h3>
      <div class="grid2">
        <label data-sid="smart-speed-limits.rule-name" data-label="Rule name">Name<input class="field" id="sr-name" style="width:100%" placeholder="Gaming time"></label>
        <label data-sid="smart-speed-limits.when" data-label="When">When<select class="field" id="sr-type" style="width:100%">${Object.entries(WHEN).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      </div>
      <div id="sr-cond" style="margin-top:10px"></div>
      <div class="grid2" style="margin-top:10px">
        <label data-sid="smart-speed-limits.download-cap" data-label="Download cap">Download cap (KB/s, 0 = no cap)<input class="field" id="sr-dl" type="number" min="0" style="width:100%" value="500"></label>
        <label data-sid="smart-speed-limits.upload-cap" data-label="Upload cap">Upload cap (KB/s, 0 = no cap)<input class="field" id="sr-up" type="number" min="0" style="width:100%" value="100"></label>
      </div>
      <footer style="justify-content:flex-start"><button class="btn primary" id="sr-save">Save rule</button></footer>
      <h3 style="margin:18px 0 8px">Home Assistant</h3>
      <p class="help">${sp.ha.connected ? `Connected to ${esc(sp.ha.url)}.` : 'Connect Home Assistant to use its people, devices and helpers in rules. Create a long-lived access token in your Home Assistant profile.'}</p>
      <div class="row2"><label class="fldlbl" for="ha-url" data-sid="smart-speed-limits.home-assistant-address" data-label="Home Assistant address">Home Assistant address</label><input class="field" id="ha-url" placeholder="http://homeassistant.local:8123" value="${esc(sp.ha.url)}"><label class="fldlbl" for="ha-token" data-sid="smart-speed-limits.home-assistant-access-token" data-label="Home Assistant access token">Long-lived access token</label><input class="field" id="ha-token" type="password" placeholder="${sp.ha.connected ? 'Saved. Type to replace.' : 'Long-lived access token'}" autocomplete="off"><button class="btn" id="ha-connect">Connect</button></div>`;
    host.appendChild(el);
    const cond = (type, w = {}) => {
      const box = el.querySelector('#sr-cond');
      if (type === 'schedule') box.innerHTML = `<div class="row2" style="margin:0"><label>From <input class="field" id="sr-from" type="time" value="${esc(w.from || '18:00')}"></label><label>To <input class="field" id="sr-to" type="time" value="${esc(w.to || '23:00')}"></label></div><div class="chips" id="sr-days" style="margin-top:8px">${DAYS.map((d, i) => `<button class="chip" data-d="${i}" aria-pressed="${(w.days || [0, 1, 2, 3, 4, 5, 6]).includes(i)}">${d}</button>`).join('')}</div>`;
      if (type === 'size') box.innerHTML = `<label>Torrent size of at least (GB)<input class="field" id="sr-gb" type="number" min="0" step="0.5" value="${w.minGb ?? 10}"></label><p class="help">Applies while any unfinished torrent this big is downloading.</p>`;
      if (type === 'process') box.innerHTML = sp.processesAvailable ? `<label class="check"><input type="checkbox" id="sr-steam" ${w.steam !== false ? 'checked' : ''}>Any Steam game</label><label style="display:block;margin-top:8px">App or game names, separated by commas<input class="field mono" id="sr-names" style="width:100%" placeholder="cs2.exe, FortniteClient-Win64-Shipping.exe, VALORANT.exe" value="${esc(w.names || '')}"></label><p class="help">Matches the program file name. Checked every 10 seconds.</p>` : '<p class="help">Checking for running games works in the desktop app only.</p>';
      if (type === 'homeassistant') box.innerHTML = `<div class="row2" style="margin:0"><label>Entity<input class="field mono" id="sr-entity" placeholder="person.brother" value="${esc(w.entity || '')}"></label><label>Is<select class="field" id="sr-op"><option value="is" ${w.op !== 'not' ? 'selected' : ''}>is</option><option value="not" ${w.op === 'not' ? 'selected' : ''}>is not</option></select></label><label>State<input class="field" id="sr-value" placeholder="home" value="${esc(w.value ?? 'home')}"></label><button class="btn" id="sr-check" type="button">Check now</button></div><p class="help" id="sr-check-out">For example: cap speeds while person.brother is home, or while switch.gaming_pc is on.</p>`;
      if (type === 'vpn') box.innerHTML = `<div class="seg" id="sr-vpn"><button data-v="on" aria-pressed="${w.state !== 'off'}">NordVPN is on</button><button data-v="off" aria-pressed="${w.state === 'off'}">NordVPN is off</button></div><p class="help">${sp.vpnAvailable ? 'Detects the NordVPN connection on this computer and in your download machines.' : 'Uses the NordVPN connection of this server.'}</p>`;
      el.querySelector('#sr-days')?.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); });
      el.querySelector('#sr-vpn')?.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) el.querySelectorAll('#sr-vpn button').forEach((x) => x.setAttribute('aria-pressed', x === b)); });
      el.querySelector('#sr-check')?.addEventListener('click', async () => { const r = await call('ha:state', { entity: el.querySelector('#sr-entity').value.trim() }); el.querySelector('#sr-check-out').textContent = r.ok ? `${r.name} is "${r.state}" right now.` : r.error; });
    };
    el.querySelector('#sr-type').onchange = (e) => cond(e.target.value);
    cond('schedule');
    guard({ root: el, reasonLabel: 'Save is off', buttons: ['#sr-save'], fields: [{ sel: '#sr-name', kind: 'name', opts: { label: 'The rule name' } }, { sel: '#sr-dl', kind: 'number', opts: { ...RANGES.limitKb, label: 'The download cap' } }, { sel: '#sr-up', kind: 'number', opts: { ...RANGES.limitKb, label: 'The upload cap' } }] });
    guard({ root: el, reasonLabel: 'Connect is off', buttons: ['#ha-connect'], fields: [{ sel: '#ha-url', kind: 'url', opts: { label: 'The Home Assistant address' } }] });
    el.querySelector('#sr-save').onclick = async () => {
      const type = el.querySelector('#sr-type').value;
      const v = (id) => el.querySelector(id)?.value;
      const when = { type };
      if (type === 'schedule') Object.assign(when, { from: v('#sr-from'), to: v('#sr-to'), days: [...el.querySelectorAll('#sr-days [aria-pressed="true"]')].map((b) => +b.dataset.d) });
      if (type === 'size') when.minGb = +v('#sr-gb');
      if (type === 'process') Object.assign(when, { names: v('#sr-names') || '', steam: !!el.querySelector('#sr-steam')?.checked });
      if (type === 'homeassistant') Object.assign(when, { entity: (v('#sr-entity') || '').trim(), op: v('#sr-op'), value: v('#sr-value') });
      if (type === 'vpn') when.state = el.querySelector('#sr-vpn [aria-pressed="true"]')?.dataset.v || 'on';
      const r = await call('speed:save-rule', { name: v('#sr-name').trim(), when, dlKb: +v('#sr-dl'), upKb: +v('#sr-up'), enabled: true });
      notify(r.ok ? 'ok' : 'bad', r.ok ? 'Speed rule saved' : 'Rule not saved', r.error || '');
      if (r.ok) ctx.rerenderSettings();
    };
    el.querySelectorAll('[data-srtoggle]').forEach((b) => (b.onclick = async () => { const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', on); await call('speed:toggle-rule', { name: b.dataset.srtoggle, enabled: on }); }));
    el.querySelectorAll('[data-srdel]').forEach((b) => (b.onclick = async () => { await call('speed:remove-rule', { name: b.dataset.srdel }); ctx.rerenderSettings(); }));
    el.querySelectorAll('[data-sredit]').forEach((b) => (b.onclick = () => {
      const r = sp.rules.find((x) => x.name === b.dataset.sredit);
      el.querySelector('#sr-name').value = r.name; el.querySelector('#sr-type').value = r.when.type; el.querySelector('#sr-dl').value = r.dlKb; el.querySelector('#sr-up').value = r.upKb;
      cond(r.when.type, r.when);
      el.querySelector('#sr-name').scrollIntoView({ block: 'center' });
    }));
    el.querySelector('#ha-connect').onclick = async () => { const r = await call('ha:connect', { url: el.querySelector('#ha-url').value.trim(), token: el.querySelector('#ha-token').value }); notify(r.ok ? 'ok' : 'bad', r.ok ? 'Home Assistant connected' : 'Could not connect', r.error || ''); if (r.ok) ctx.rerenderSettings(); };
  }

  // ---------- RSS ----------
  let rssSel = null;
  async function renderRss() {
    const host = $('#rss');
    const { config, state } = await call('rss:get');
    const feeds = config.feeds;
    const sel = rssSel && feeds.find((f) => f.url === rssSel) ? rssSel : feeds[0]?.url;
    const st = sel ? state[sel] : null;
    host.innerHTML = `
    <div class="card"><h2>RSS feeds</h2><p>Follow feeds and download new items automatically with rules.</p>
      <div class="row2"><label class="sr-only" for="rss-url">Feed address</label><input class="field" id="rss-url" placeholder="https://example.org/feed.xml"><button class="btn primary" id="rss-add">Add feed</button><button class="btn" id="rss-refresh">Refresh all</button></div>
      ${row('Auto-download with rules', 'New items that match a rule are added right away.', sw('rss-auto', config.autoDownload, 'Auto-download'))}
      ${row('Check every (minutes)', 'How often feeds are refreshed.', rangeControl({ id: 'rss-every', value: config.refreshMinutes, min: 5, max: 240, numMax: RANGES.rssMinutes.max, step: 5, unit: 'min', label: 'Check every' }))}
    </div>
    <div class="grid2" style="grid-template-columns:minmax(260px,1fr) 2fr">
      <div class="card"><h2>Feeds</h2>${feeds.length ? feeds.map((f) => `<div class="item" style="display:flex;gap:8px;align-items:center;margin-bottom:6px;${f.url === sel ? 'outline:2px solid var(--accent)' : ''}"><button class="btn ghost" style="flex:1;justify-content:flex-start;height:auto;padding:6px 8px;text-align:left" data-feed="${esc(f.url)}">${esc(f.name || f.url)}<br><small style="color:var(--muted);font-weight:400">${state[f.url]?.error ? `Error: ${esc(state[f.url].error)}` : `${state[f.url]?.items?.length ?? 0} items`}</small></button><button class="iconbtn" data-rmfeed="${esc(f.url)}" aria-label="Remove feed"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`).join('') : empty('No feeds yet', 'Add a feed address above and its items show up here.', '<button class="btn primary" type="button" id="rss-first">Add your first feed</button>')}</div>
      <div class="card"><h2>${esc(st?.title || 'Items')}</h2>${st?.items?.length ? st.items.slice(0, 100).map((it) => `<div class="item" style="display:flex;gap:10px;align-items:center;margin-bottom:6px"><span style="flex:1;min-width:0"><b style="display:block;word-break:break-word">${esc(it.title)}</b><small style="color:var(--muted)">${esc(it.date)}${it.size ? ` · ${bytes(it.size)}` : ''}</small></span><button class="btn" data-dl="${esc(it.link)}">Download</button></div>`).join('') : (feeds.length ? empty('No items to show', st?.error ? `This feed could not be read: ${st.error}` : 'This feed has no items yet, or it has not been refreshed.', '<button class="btn" type="button" id="rss-refresh2">Refresh all feeds</button>') : empty('Nothing to read yet', 'Items appear here once you follow a feed.'))}</div>
    </div>
    <div class="card"><h2>Download rules</h2><p>Patterns are regular expressions, matched without case. Leave "must not contain" empty to skip it.</p>
      ${config.rules.map((r) => `<div class="item" style="display:flex;gap:10px;align-items:center;margin-bottom:6px"><span style="flex:1"><b>${esc(r.name)}</b> ${r.enabled ? '' : '<span class="state paused">off</span>'}<br><small class="mono">+ ${esc(r.mustContain || '(anything)')}${r.mustNotContain ? `  − ${esc(r.mustNotContain)}` : ''}${r.category ? ` → ${esc(r.category)}` : ''}</small></span><button class="btn" data-editrule="${esc(r.name)}">Edit</button><button class="iconbtn" data-rmrule="${esc(r.name)}" aria-label="Delete rule"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`).join('') || empty('No download rules yet', 'A rule downloads feed items by pattern. Fill in the form below to write the first one.', '<button class="btn" type="button" id="rule-first">Write the first rule</button>')}
      <div class="grid2" style="margin-top:12px">
        <label>Name<input class="field" id="rr-name" style="width:100%"></label><label>Must contain<input class="field mono" id="rr-must" style="width:100%" placeholder="ubuntu.*desktop"></label>
        <label>Must not contain<input class="field mono" id="rr-not" style="width:100%" placeholder="beta|rc"></label><label>Category<input class="field" id="rr-cat" style="width:100%"></label>
        <label>Save to (optional)<input class="field" id="rr-path" style="width:100%"></label><label class="check"><input type="checkbox" id="rr-on" checked>Enabled</label>
      </div>
      <p class="help" id="rr-test"></p>
      <footer style="justify-content:flex-start"><button class="btn primary" id="rr-save">Save rule</button></footer>
    </div>`;
    const testRule = () => {
      let re = null; let not = null;
      try { re = $('#rr-must').value ? new RegExp($('#rr-must').value, 'i') : null; not = $('#rr-not').value ? new RegExp($('#rr-not').value, 'i') : null; } catch { $('#rr-test').textContent = 'That pattern is not valid.'; return; }
      const all = Object.values(state).flatMap((s) => s.items || []);
      const hits = all.filter((i) => (!re || re.test(i.title)) && !(not && not.test(i.title)));
      $('#rr-test').textContent = re || not ? `Matches ${hits.length} of ${all.length} current items${hits[0] ? `, for example "${hits[0].title}"` : ''}.` : '';
    };
    guard({ root: host, reasonLabel: 'Add is off', buttons: ['#rss-add'], fields: [{ sel: '#rss-url', kind: 'url', opts: { label: 'The feed address' } }] });
    guard({ root: host, reasonLabel: 'Save is off', buttons: ['#rr-save'], fields: [{ sel: '#rr-name', kind: 'name', opts: { label: 'The rule name' } }, { sel: '#rr-must', kind: 'regex', optional: true, opts: { label: '"Must contain"' } }, { sel: '#rr-not', kind: 'regex', optional: true, opts: { label: '"Must not contain"' } }, { sel: '#rr-cat', kind: 'name', optional: true, opts: { label: 'The category', max: 40 } }, { sel: '#rr-path', kind: 'path', optional: true, opts: { label: 'The save folder' } }] });
    $('#rss-first') && ($('#rss-first').onclick = () => $('#rss-url').focus());
    $('#rule-first') && ($('#rule-first').onclick = () => $('#rr-name').focus());
    $('#rss-refresh2') && ($('#rss-refresh2').onclick = () => $('#rss-refresh').click());
    ['#rr-must', '#rr-not'].forEach((id) => { $(id).oninput = testRule; ctx.attachRegexBuilder?.($(id), { sample: () => Object.values(state).flatMap((s) => s.items || []).map((i) => i.title) }); });
    $('#rss-add').onclick = async () => { const r = await call('rss:add-feed', { url: $('#rss-url').value.trim() }); notify(r.ok ? 'ok' : 'bad', r.ok ? 'Feed added' : 'Could not add the feed', r.error || r.warning || `${r.title || ''} · ${r.items ?? 0} items`); rssSel = $('#rss-url').value.trim(); renderRss(); };
    $('#rss-refresh').onclick = async () => { notify('info', 'Refreshing feeds…', ''); await call('rss:refresh'); renderRss(); };
    $('#rss-auto').onclick = async () => { const b = $('#rss-auto'); const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); await call('rss:set', { autoDownload: v }); };
    wireRich(host);
    $('#rss-every').onchange = (e) => !checkField(e.target, 'number', { ...RANGES.rssMinutes, required: true, label: 'The interval' }).ok ? null : call('rss:set', { refreshMinutes: Math.max(5, +e.target.value || 30) });
    host.querySelectorAll('[data-feed]').forEach((b) => (b.onclick = () => { rssSel = b.dataset.feed; renderRss(); }));
    host.querySelectorAll('[data-rmfeed]').forEach((b) => (b.onclick = async () => { await call('rss:remove-feed', { url: b.dataset.rmfeed }); renderRss(); }));
    host.querySelectorAll('[data-dl]').forEach((b) => (b.onclick = async () => { const r = await call('rss:download', { link: b.dataset.dl }); notify(r.ok ? 'ok' : 'bad', r.ok ? 'Added from RSS' : 'Could not add', r.error || ''); }));
    host.querySelectorAll('[data-rmrule]').forEach((b) => (b.onclick = async () => { await call('rss:remove-rule', { name: b.dataset.rmrule }); renderRss(); }));
    host.querySelectorAll('[data-editrule]').forEach((b) => (b.onclick = () => {
      const r = config.rules.find((x) => x.name === b.dataset.editrule);
      $('#rr-name').value = r.name; $('#rr-must').value = r.mustContain; $('#rr-not').value = r.mustNotContain; $('#rr-cat').value = r.category; $('#rr-path').value = r.savePath; $('#rr-on').checked = r.enabled; testRule();
    }));
    $('#rr-save').onclick = async () => {
      const r = await call('rss:save-rule', { name: $('#rr-name').value.trim(), mustContain: $('#rr-must').value, mustNotContain: $('#rr-not').value, category: $('#rr-cat').value.trim(), savePath: $('#rr-path').value.trim(), enabled: $('#rr-on').checked });
      notify(r.ok ? 'ok' : 'bad', r.ok ? 'Rule saved' : 'Could not save the rule', r.error || ''); if (r.ok) renderRss();
    };
  }

  // ---------- Search (qBittorrent search plugins) ----------
  let searchId = null; let searchTimer = null;
  async function renderSearch() {
    const host = $('#search-view');
    const p = await call('search:plugins');
    if (!p.ok) {
      host.innerHTML = `<div class="card"><h2>Search</h2><p>${esc(p.error)}</p><footer style="justify-content:flex-start"><button class="btn primary" data-go="engine">Open engine settings</button></footer></div>`;
      host.querySelector('[data-go]').onclick = () => ctx.openEngine();
      return;
    }
    const enabled = (p.plugins || []).filter((x) => x.enabled);
    host.innerHTML = `<div class="card"><h2>Search</h2><p>Searches with the qBittorrent search plugins you have installed (${enabled.length} enabled).</p>
      <form class="row2" id="sr-form"><label class="sr-only" for="sr-q">Search</label><input class="field" id="sr-q" placeholder="Search torrents" style="flex:3 1 300px"><select class="field" id="sr-cat" aria-label="Category" style="min-width:150px">${['all', 'movies', 'tv', 'music', 'games', 'anime', 'software', 'pictures', 'books'].map((c) => `<option>${c}</option>`).join('')}</select><button class="btn primary" type="submit">Search</button><button class="btn" type="button" id="sr-stop">Stop</button></form>
      ${enabled.length ? '' : '<p class="err-msg">No search plugins are enabled. Install one below.</p>'}
      <div class="row2"><label class="sr-only" for="sr-plugin">Plugin address</label><input class="field" id="sr-plugin" placeholder="https://…/plugin.py"><button class="btn" id="sr-install">Install plugin</button></div></div>
      <div class="card"><h2 id="sr-title">Results</h2><div id="sr-results">${empty('Nothing searched yet', 'Type what you are looking for above and press Search. Results from your enabled plugins appear here.', '<button class="btn primary" type="button" id="sr-first">Start a search</button>')}</div></div>`;
    $('#sr-first').onclick = () => $('#sr-q').focus();
    $('#sr-install').onclick = async () => { const r = await call('search:install-plugin', { url: $('#sr-plugin').value.trim() }); notify(r.ok ? 'ok' : 'bad', r.ok ? 'Plugin installing' : 'Could not install', r.error || 'It appears once qBittorrent has fetched it.'); };
    $('#sr-stop').onclick = () => { clearInterval(searchTimer); if (searchId != null) call('search:stop', { id: searchId }); };
    $('#sr-form').onsubmit = async (e) => {
      e.preventDefault();
      clearInterval(searchTimer);
      const r = await call('search:start', { pattern: $('#sr-q').value, category: $('#sr-cat').value });
      if (!r.ok) return notify('bad', 'Search failed', r.error || '');
      searchId = r.id;
      const poll = async () => {
        const res = await call('search:results', { id: searchId });
        const items = (res.results || []).sort((a, b) => (b.nbSeeders || 0) - (a.nbSeeders || 0));
        $('#sr-title').textContent = `Results · ${items.length}${res.status === 'Running' ? ' · searching…' : ''}`;
        $('#sr-results').innerHTML = items.slice(0, 300).map((it) => `<div class="item" style="display:flex;gap:10px;align-items:center;margin-bottom:6px"><span style="flex:1;min-width:0"><b style="display:block;word-break:break-word">${esc(it.fileName)}</b><small style="color:var(--muted)">${bytes(it.fileSize)} · ${it.nbSeeders ?? 0} seeds · ${it.nbLeechers ?? 0} peers · ${esc(it.siteUrl || '')}</small></span><button class="btn" data-get="${esc(it.fileUrl)}">Download</button></div>`).join('') || (res.status === 'Running' ? empty('Searching…', 'Results appear here as plugins answer.') : empty('No results', 'No plugin found a match. Try fewer words or another category.', '<button class="btn" type="button" id="sr-again">Change the search</button>'));
        $('#sr-again') && ($('#sr-again').onclick = () => $('#sr-q').select());
        $('#sr-results').querySelectorAll('[data-get]').forEach((b) => (b.onclick = async () => { const x = await call('torrents:add-url', { url: b.dataset.get }); notify(x.ok ? 'ok' : 'bad', x.ok ? 'Added from search' : 'Could not add', x.error || ''); }));
        if (res.status !== 'Running') clearInterval(searchTimer);
      };
      searchTimer = setInterval(poll, 1500); poll();
    };
  }

  // ---------- Execution log ----------
  async function renderLog() {
    const log = await call('log:get');
    const q = $('#log-filter')?.value || '';
    let re = null; try { re = q ? new RegExp(q, 'i') : null; } catch { /* keep all */ }
    const rows = log.filter((l) => !re || re.test(l.message)).reverse();
    $('#log-list').innerHTML = rows.map((l) => `<div class="item" style="display:flex;gap:10px"><span class="state ${l.level === 'error' ? 'error' : l.level === 'warn' ? 'seeding' : 'completed'}">${esc(l.level)}</span><span class="mono" style="color:var(--muted)">${new Date(l.at).toLocaleTimeString()}</span><span style="flex:1">${esc(l.message)}</span></div>`).join('') || (log.length ? empty('Nothing matches this filter', 'No log line matches the text or pattern you typed.', '<button class="btn" type="button" id="log-clear">Clear the filter</button>') : empty('Nothing logged yet', 'The log fills in as the app works: automation, RSS rules, VPN and engine events.', '<button class="btn" type="button" id="log-go">Go to Transfers</button>'));
    $('#log-clear') && ($('#log-clear').onclick = () => { $('#log-filter').value = ''; renderLog(); });
    $('#log-go') && ($('#log-go').onclick = () => ctx.switchView('transfers'));
  }

  // ---------- Torrent creator ----------
  async function createTorrent() {
    const scrim = $('#create-scrim');
    scrim.hidden = false;
    $('#ct-hosted').hidden = !api.hosted;
    $('#ct-result').innerHTML = '';
    $('#ct-go').onclick = async () => {
      const opts = { name: $('#ct-name').value.trim(), comment: $('#ct-comment').value.trim(), trackers: $('#ct-trackers').value.split(/\s+/).filter(Boolean), isPrivate: $('#ct-private').checked, folder: $('#ct-folder').checked };
      $('#ct-go').disabled = true;
      const r = api.hosted ? await call('torrents:create-from-path', { ...opts, relPath: $('#ct-path').value.trim() }) : await api.createTorrent(opts);
      $('#ct-go').disabled = false;
      if (r.canceled) return;
      if (!r.ok) { $('#ct-result').innerHTML = `<p class="err-msg">${esc(r.error)}</p>`; return; }
      if (api.hosted && r.base64) await api.saveFile({ name: `${r.name}.torrent`, base64: r.base64, mime: 'application/x-bittorrent' });
      $('#ct-result').innerHTML = `<div class="result ok" style="padding:14px;border-radius:16px"><b>${esc(r.name)} is seeding.</b><div class="mono" style="word-break:break-all;margin-top:6px">${esc(r.magnet)}</div>${r.savedTo ? `<p>Saved: ${esc(r.savedTo)}</p>` : ''}<button class="btn" id="ct-copy">Copy magnet link</button>${api.hosted ? '' : '<button class="btn primary" id="ct-share">Share as a link</button>'}</div>`;
      $('#ct-copy').onclick = () => navigator.clipboard.writeText(r.magnet).then(() => notify('ok', 'Magnet link copied', ''));
      const sh = $('#ct-share'); if (sh) sh.onclick = () => { scrim.hidden = true; ctx.share ? ctx.share(r.id, r.name) : null; };
      notify('ok', 'Torrent created', r.name, { burst: true });
      ctx.refresh();
    };
    $('#ct-cancel').onclick = () => (scrim.hidden = true);
  }

  // ---------- Help: changelog, docs, shortcuts ----------
  function renderHelp() {
    $('#help').innerHTML = `
    <div class="card"><h2>Get started</h2><p>A short guided tour of the main screens.</p><footer style="justify-content:flex-start"><button class="btn primary" id="help-tour">Take a tour</button></footer></div>
    <div class="grid2">
      <div class="card"><h2>Keyboard</h2><dl class="kv">
        <dt>Ctrl+Shift+F</dt><dd>Command palette</dd><dt>Ctrl+N</dt><dd>Add a torrent</dd><dt>Ctrl+V</dt><dd>Paste a magnet link</dd><dt>Ctrl+P / Ctrl+R</dt><dd>Pause / resume selected</dd>
        <dt>Ctrl+A</dt><dd>Select all visible</dd><dt>Del</dt><dd>Remove selected</dd><dt>Enter</dt><dd>Open the folder</dd><dt>Ctrl+M</dt><dd>Copy magnet link</dd><dt>Ctrl+D</dt><dd>Details panel</dd><dt>Alt+R</dt><dd>Regex search</dd><dt>Ctrl+1…7</dt><dd>Switch tabs</dd></dl></div>
      <div class="card"><h2>How it works</h2>
        <p><b>Engines.</b> The built-in engine runs torrents inside the app. "qBittorrent Web API" drives a qBittorrent you already run, and also unlocks search plugins, force recheck and adding trackers.</p>
        <p><b>Magnet links.</b> The app can be your browser's magnet handler (Settings › Magnet links). Paste a magnet, a bare info hash or a link to a .torrent file in Add.</p>
        <p><b>Automation.</b> Share limits, the queue, alternative speeds with a schedule and a watched folder live in Settings › Automation. RSS rules download new feed items for you.</p>
        <p><b>No account needed.</b> The desktop app never asks you to sign up. Only the self-hosted web version has an owner account, created by whoever sets it up.</p></div>
    </div>
    <div class="card"><h2>Documentation and changes</h2>
      <p>Version 0.1.0 brings the Material Expressive interface, magnet handling, two engines, RSS rules, automation and a self-hosted web app. The full list lives in the changelog.</p>
      <footer style="justify-content:flex-start"><button class="btn primary" id="help-docs">Open documentation</button><button class="btn" id="help-changelog">Changelog</button></footer></div>`;
    const openTool = (id) => window.dispatchEvent(new CustomEvent('mqb:open-tool', { detail: { id } }));
    $('#help-docs').onclick = () => openTool('offline-docs');
    $('#help-changelog').onclick = () => openTool('changelog');
    $('#help-tour').onclick = () => (window.__mqbStartTour ? window.__mqbStartTour() : startTour());
  }

  // ---------- Guided tour ----------
  const TOUR = [
    ['#btn-add', 'Add torrents', 'Paste a magnet link, an info hash or a link to a .torrent file. You can also drop files on the window.', 'transfers'],
    ['#rail', 'Filters', 'Narrow the list by state, category or tag. Counts update live.', 'transfers'],
    ['#search', 'Search the list', 'Type to filter by name, hash or tag. The regex button switches to regular expressions.', 'transfers'],
    ['#list', 'Your torrents', 'Click to select, Ctrl or Shift to select more, right-click for every action.', 'transfers'],
    ['#details', 'Details', 'Files with priorities, peers, trackers, category, tags and more for the selected torrent.', 'transfers'],
    ['#tab-rss', 'RSS', 'Follow feeds and let rules download new items for you.', 'transfers'],
    ['#tab-settings', 'Settings', 'Engine, automation, appearance and backups. Every setting explains itself.', 'transfers'],
    ['.status', 'Status', 'Live speeds, DHT, limits and the engine at a glance.', 'transfers'],
  ];
  function startTour(i = 0) {
    ctx.switchView(TOUR[i][3]);
    let card = $('#tour');
    if (!card) { card = document.createElement('div'); card.id = 'tour'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-live', 'polite'); document.body.appendChild(card); }
    let ring = $('#tour-ring');
    if (!ring) { ring = document.createElement('div'); ring.id = 'tour-ring'; document.body.appendChild(ring); }
    const [sel, title, body] = TOUR[i];
    const target = document.querySelector(sel);
    const r = target?.getBoundingClientRect() || { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0, bottom: innerHeight / 2 };
    Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
    card.innerHTML = `<small style="color:var(--muted)">Step ${i + 1} of ${TOUR.length}</small><h3 style="margin:4px 0;font:700 19px var(--display)">${esc(title)}</h3><p style="margin:0 0 12px;color:var(--muted)">${esc(body)}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="tour-close">Close</button>${i ? '<button class="btn" id="tour-back">Back</button>' : ''}<button class="btn" id="tour-skip">Skip this step</button><button class="btn primary" id="tour-next">${i === TOUR.length - 1 ? 'Done' : 'Next'}</button></div>`;
    const cw = 360;
    let left = Math.min(Math.max(12, r.left), innerWidth - cw - 12);
    let top = r.bottom + 16;
    if (top + 220 > innerHeight) top = Math.max(12, r.top - 236);
    Object.assign(card.style, { left: `${left}px`, top: `${top}px`, width: `${cw}px` });
    const end = () => { card.remove(); ring.remove(); };
    $('#tour-close').onclick = end;
    $('#tour-back') && ($('#tour-back').onclick = () => startTour(i - 1));
    const next = () => (i === TOUR.length - 1 ? end() : startTour(i + 1));
    $('#tour-next').onclick = next;
    $('#tour-skip').onclick = next;
    $('#tour-next').focus();
  }

  return { renderAutomationCards, renderRss, renderSearch, renderLog, renderHelp, createTorrent, startTour };
}
