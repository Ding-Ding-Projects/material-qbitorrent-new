// First-run setup wizard. Every step performs a real action and reports its
// real result. Progress is saved after each step so an interrupted run resumes.
// The pure helpers at the top have no DOM access and are unit tested.

export const PROGRESS_KEY = 'mqb.onboarding';
export const DONE_KEY = 'mqb.onboarded';
const OPTIONAL = new Set(['magnet', 'machines', 'comfort']);

// ---------- pure logic ----------

/** Ordered step ids for the current answers. */
export function stepsFor(answers = {}, { hosted = false, hasMachines = true } = {}) {
  const ids = ['welcome', 'folder'];
  if (!hosted) ids.push('magnet');
  if (!hosted && hasMachines && answers.engine === 'machines') ids.push('machines');
  ids.push('comfort', 'done');
  return ids.map((id) => ({ id, optional: OPTIONAL.has(id) }));
}
export const stepIndex = (steps, id) => Math.max(0, steps.findIndex((s) => s.id === id));
export const nextStep = (steps, id) => steps[Math.min(steps.length - 1, stepIndex(steps, id) + 1)].id;
export const prevStep = (steps, id) => steps[Math.max(0, stepIndex(steps, id) - 1)].id;
export function progressOf(steps, id) {
  const m = steps.length;
  const n = stepIndex(steps, id) + 1;
  return { n, m, pct: Math.round((n / m) * 100) };
}

/** Download folder check. The renderer cannot read the disk, so this validates the path text only. */
export function validateFolder(value) {
  const p = String(value ?? '').trim();
  if (!p) return { ok: false, error: 'Choose a download folder. It cannot be empty.' };
  const win = /^[a-zA-Z]:[\\/]/.test(p) || /^\\\\[^\\]+\\[^\\]+/.test(p);
  const posix = p.startsWith('/');
  if (!win && !posix) return { ok: false, error: 'Use a full path, for example C:\\Downloads or /home/you/Downloads.' };
  const rest = win ? p.replace(/^([a-zA-Z]:|\\\\[^\\]+\\[^\\]+)/, '') : p;
  if (/[<>"|?*\u0000-\u001f]/.test(rest)) return { ok: false, error: 'The path contains characters that folders cannot use.' };
  return { ok: true, path: p };
}

export function validateQbt({ url, username } = {}) {
  const u = String(url ?? '').trim();
  if (!u) return { ok: false, error: 'Enter the Web UI address, for example http://127.0.0.1:8080.' };
  try {
    const parsed = new URL(u);
    if (!/^https?:$/.test(parsed.protocol)) return { ok: false, error: 'The address must start with http:// or https://.' };
  } catch {
    return { ok: false, error: 'That does not look like a web address.' };
  }
  if (!String(username ?? '').trim()) return { ok: false, error: 'Enter the Web UI user name.' };
  return { ok: true };
}

/** Saved state never contains the qBittorrent password. */
export function serializeProgress({ step, answers }) {
  const a = JSON.parse(JSON.stringify(answers ?? {}));
  if (a.qbt) delete a.qbt.password;
  return JSON.stringify({ v: 1, step, answers: a });
}
export function parseProgress(raw) {
  try {
    const o = JSON.parse(raw);
    if (!o || o.v !== 1 || typeof o.step !== 'string' || typeof o.answers !== 'object' || !o.answers) return null;
    return { step: o.step, answers: o.answers };
  } catch {
    return null;
  }
}
/** The step to reopen: the saved one if it still exists for these answers, else the first. */
export function resumeStep(saved, steps) {
  return saved && steps.some((s) => s.id === saved.step) ? saved.step : steps[0].id;
}

// ---------- wizard ----------

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = () => { try { return globalThis.localStorage; } catch { return null; } };
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function isOnboarded(settings) {
  return !!(settings?.onboarded || settings?.firstRunDone || store()?.getItem(DONE_KEY));
}

export async function startOnboarding(ctx, { force = false } = {}) {
  const { api, notify, $, switchView, refresh } = ctx;
  const t = (s) => ctx.t?.(s) ?? s;
  const hosted = !!api.hosted;
  const hasMachines = !hosted && !!api.machines;
  let settings = await api.settings.get();
  if (!force && isOnboarded(settings)) return 'already-done';

  const ls = store();
  const saved = force ? null : parseProgress(ls?.getItem(PROGRESS_KEY));
  const answers = {
    engine: settings.engine || 'builtin',
    qbt: { url: settings.qbt?.url || 'http://127.0.0.1:8080', username: settings.qbt?.username || 'admin', password: '' },
    savePath: settings.savePath || '',
    magnet: { registered: !!settings.isMagnetHandler },
    machines: { os: settings.machines?.os || 'ubuntu', provider: settings.machines?.provider || 'multipass', prefetch: settings.machines?.prefetch !== false },
    appearance: { theme: settings.appearance?.theme || 'dark', motion: settings.appearance?.motion || 'system', textSize: settings.appearance?.textSize ?? 100 },
    startWithSystem: !!settings.startWithSystem,
    startMode: settings.startMode === 'minimized' ? 'minimized' : 'normal',
    skipped: [],
    ...(saved?.answers ?? {}),
  };
  if (hosted && answers.engine === 'machines') answers.engine = 'builtin';
  // Results of actions in this run (not persisted: they describe the live system).
  const results = {};
  const steps = () => stepsFor(answers, { hosted, hasMachines });
  let step = resumeStep(saved, steps());
  let confirming = false;
  let busy = false;
  const opener = document.activeElement;
  const scrim = $('#onb-scrim');
  const root = $('#onb');

  const save = () => { try { ls?.setItem(PROGRESS_KEY, serializeProgress({ step, answers })); } catch { /* storage unavailable */ } };
  const say = (s) => { const el = root.querySelector('[data-live]'); if (el) el.textContent = s; };
  const result = (id, ok, msg) => { const el = root.querySelector(`#${id}`); if (!el) return; el.className = `help result ${ok ? 'ok' : 'bad'}`; el.textContent = msg; el.setAttribute('role', ok ? 'status' : 'alert'); };

  function applyAppearance(a) {
    if (ctx.applyAppearance) return ctx.applyAppearance(a);
    const el = document.documentElement;
    el.dataset.theme = a.theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : a.theme;
    el.style.fontSize = `${Math.max(85, Math.min(150, a.textSize ?? 100)) / 100 * 14}px`;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.classList.toggle('motion', a.motion === 'on' || (a.motion !== 'off' && !reduce));
    return undefined;
  }

  // ----- step actions: run when leaving a step with Next; return an error string to stay -----
  const actions = {
    async welcome() {
      if (answers.engine === 'qbittorrent') {
        const v = validateQbt(answers.qbt);
        if (!v.ok) return v.error;
        if (!results.qbtOk) return t('Test the connection first. It has to succeed before you continue.');
        await api.settings.set({ engine: 'qbittorrent', qbt: { url: answers.qbt.url.trim(), username: answers.qbt.username, password: answers.qbt.password } });
        answers.qbt.password = '';
      } else if (answers.engine === 'machines') {
        if (!api.machines?.use) return t('Download machines are not available in this build.');
        await api.machines.use();
      } else {
        await api.settings.set({ engine: 'builtin' });
      }
      return null;
    },
    async folder() {
      const v = validateFolder(answers.savePath);
      if (!v.ok) return v.error;
      answers.savePath = v.path;
      await api.settings.set({ savePath: v.path });
      return null;
    },
    async machines() {
      const m = answers.machines;
      await api.machines.setOptions({ os: m.os, provider: m.provider });
      await api.images?.prefetch?.(!!m.prefetch);
      return null;
    },
    async comfort() {
      await api.settings.set({ appearance: { ...answers.appearance }, ...(hosted ? {} : { startWithSystem: !!answers.startWithSystem, startMode: answers.startMode }) });
      return null;
    },
  };

  // ----- step bodies -----
  const radioCard = (name, value, title, text, current) => `<button class="engine-card" data-pick="${name}" data-v="${value}" aria-pressed="${current === value}"><b>${esc(t(title))}</b><span>${esc(t(text))}</span></button>`;
  const seg = (name, items, current, label) => `<div class="seg" role="group" aria-label="${esc(t(label))}">${items.map(([v, l]) => `<button type="button" data-seg="${name}" data-v="${v}" aria-pressed="${current === v}">${esc(t(l))}</button>`).join('')}</div>`;
  const sw = (name, on, label) => `<button type="button" class="switch" role="switch" data-sw="${name}" aria-checked="${!!on}" aria-label="${esc(t(label))}"></button>`;

  const bodies = {
    welcome: () => `<h2 id="onb-title">${esc(t('Welcome to Material qBittorrent'))}</h2><p class="lead">${esc(t('Pick how torrents should run. You can change this later in Settings.'))}</p>
      <div class="engines" role="group" aria-label="${esc(t('Engine'))}">${hasMachines ? radioCard('engine', 'machines', 'Download machines', 'Each torrent runs in its own throwaway Ubuntu or Windows download machine. Only finished files reach your computer.', answers.engine) : ''}${radioCard('engine', 'builtin', 'Built-in engine', 'Works right away. Magnet links, DHT, trackers and web seeds.', answers.engine)}${radioCard('engine', 'qbittorrent', 'qBittorrent', 'Use a qBittorrent or qbittorrent-nox you already run, through its Web API.', answers.engine)}</div>
      ${answers.engine === 'qbittorrent' ? `<div class="row2"><label>${esc(t('Web UI address'))}<input class="field" id="onb-qurl" value="${esc(answers.qbt.url)}" autocomplete="off" style="width:100%"></label><label>${esc(t('User name'))}<input class="field" id="onb-quser" value="${esc(answers.qbt.username)}" autocomplete="off" style="width:100%"></label><label>${esc(t('Password'))}<input class="field" id="onb-qpass" type="password" value="${esc(answers.qbt.password)}" autocomplete="off" style="width:100%"></label></div>
        <div class="row2"><button type="button" class="btn" id="onb-qtest">${esc(t('Test connection'))}</button></div><p class="help" id="onb-qres" aria-live="polite"></p>` : ''}`,
    folder: () => `<h2 id="onb-title">${esc(t('Where should downloads go?'))}</h2><p class="lead">${esc(t('New torrents are saved in this folder.'))}</p>
      <div class="row2"><label class="sr-only" for="onb-path">${esc(t('Download folder'))}</label><input class="field" id="onb-path" value="${esc(answers.savePath)}" aria-describedby="onb-pres" autocomplete="off">${hosted || !api.torrents?.pickFolder ? '' : `<button type="button" class="btn" id="onb-browse">${esc(t('Browse'))}</button>`}</div><p class="help" id="onb-pres" aria-live="polite"></p>`,
    magnet: () => `<h2 id="onb-title">${esc(t('Open magnet links here'))}</h2><p class="lead">${esc(t('Make Material qBittorrent the app your browser uses for magnet links.'))}</p>
      <div class="row2"><button type="button" class="btn primary" id="onb-magnet">${esc(t('Make this the magnet link app'))}</button></div><p class="help ${results.magnet ? `result ${results.magnet.ok ? 'ok' : 'bad'}` : ''}" id="onb-mres" aria-live="polite">${esc(results.magnet?.msg ?? (answers.magnet.registered ? t('Already the magnet link app.') : ''))}</p>`,
    machines: () => `<h2 id="onb-title">${esc(t('Download machines'))}</h2><p class="lead">${esc(t('Choose the system and provider for new download machines, then check which tools are ready.'))}</p>
      <div class="setting"><span class="lbl">${esc(t('System'))}</span><div class="ctl">${seg('os', [['ubuntu', 'Ubuntu'], ['windows', 'Windows 11']], answers.machines.os, 'System')}</div></div>
      <div class="setting"><span class="lbl">${esc(t('Provider'))}</span><div class="ctl">${seg('provider', [['multipass', 'Multipass'], ['virtualbox', 'VirtualBox'], ['vmware', 'VMware'], ['hyperv', 'Hyper-V'], ['sandbox', 'Windows Sandbox']], answers.machines.provider, 'Provider')}</div></div>
      <div class="setting"><span class="lbl">${esc(t('Download images ahead of time'))}</span><p class="help">${esc(t('Fetches the system image now so your first download starts faster.'))}</p><div class="ctl">${sw('prefetch', answers.machines.prefetch, 'Download images ahead of time')}</div></div>
      <div class="row2"><button type="button" class="btn" id="onb-tools">${esc(t('Check tools'))}</button></div><p class="help" id="onb-tres" aria-live="polite">${esc(results.tools ?? '')}</p>`,
    comfort: () => `<h2 id="onb-title">${esc(t('Make it comfortable'))}</h2><p class="lead">${esc(t('These apply right away.'))}</p>
      <div class="setting"><span class="lbl">${esc(t('Theme'))}</span><div class="ctl">${seg('theme', [['system', 'System'], ['dark', 'Dark'], ['light', 'Light']], answers.appearance.theme, 'Theme')}</div></div>
      <div class="setting"><span class="lbl">${esc(t('Motion'))}</span><div class="ctl">${seg('motion', [['system', 'System'], ['on', 'On'], ['off', 'Off']], answers.appearance.motion, 'Motion')}</div></div>
      <div class="setting"><label for="onb-text">${esc(t('Text size'))}</label><div class="ctl"><input type="range" id="onb-text" min="85" max="150" step="5" value="${answers.appearance.textSize}" aria-valuetext="${answers.appearance.textSize}%"><span class="mono" id="onb-textv">${answers.appearance.textSize}%</span></div></div>
      ${hosted ? '' : `<div class="setting"><span class="lbl">${esc(t('Start with the system'))}</span><p class="help">${esc(t('Open the app when you sign in to this computer.'))}</p><div class="ctl">${sw('startWithSystem', answers.startWithSystem, 'Start with the system')}</div></div>
      <div class="setting"><span class="lbl">${esc(t('How it starts'))}</span><div class="ctl">${seg('startMode', [['normal', 'Normal'], ['minimized', 'Minimized']], answers.startMode, 'How it starts')}</div></div>`}`,
    done: () => {
      const eng = { machines: 'Download machines', builtin: 'Built-in engine', qbittorrent: 'qBittorrent' }[answers.engine];
      const rows = [['Engine', eng], ['Download folder', answers.savePath], ...(hosted ? [] : [['Magnet links', answers.magnet.registered ? 'This app handles them' : answers.skipped.includes('magnet') ? 'Skipped' : 'Not set']]), ...(answers.engine === 'machines' && !hosted ? [['Download machines', answers.skipped.includes('machines') ? 'Skipped, defaults kept' : `${answers.machines.os}, ${answers.machines.provider}`]] : []), ['Theme', answers.appearance.theme], ['Motion', answers.appearance.motion], ['Text size', `${answers.appearance.textSize}%`], ...(hosted ? [] : [['Start with the system', answers.startWithSystem ? `Yes, ${answers.startMode}` : 'No']])];
      return `<h2 id="onb-title">${esc(t('You are all set'))}</h2><p class="lead">${esc(t('Here is what was set. Everything can be changed in Settings, or run setup again from there.'))}</p><dl class="kv">${rows.map(([k, v]) => `<dt>${esc(t(k))}</dt><dd>${esc(t(v))}</dd>`).join('')}</dl>`;
    },
  };

  // ----- rendering and wiring -----
  function draw(focusFirst = true) {
    const list = steps();
    const { n, m, pct } = progressOf(list, step);
    const cur = list[stepIndex(list, step)];
    const stepText = t('Step {n} of {m}').replace('{n}', n).replace('{m}', m);
    const footer = step === 'done'
      ? `<button type="button" class="btn ghost" id="onb-back">${esc(t('Back'))}</button><button type="button" class="btn" id="onb-tour">${esc(t('Take a tour'))}</button><button type="button" class="btn primary" id="onb-open">${esc(t('Open the app'))}</button>`
      : `${n > 1 ? `<button type="button" class="btn ghost" id="onb-back">${esc(t('Back'))}</button>` : ''}${cur.optional ? `<button type="button" class="btn ghost" id="onb-skip">${esc(t('Skip this step'))}</button>` : ''}<button type="button" class="btn primary" id="onb-next" ${busy ? 'disabled' : ''}>${esc(t('Next'))}</button>`;
    root.innerHTML = `<div class="sr-only" data-live aria-live="polite"></div><small style="color:var(--muted)">${esc(stepText)}</small>
      <div class="bar" role="progressbar" aria-label="${esc(t('Setup progress'))}" aria-valuemin="1" aria-valuemax="${m}" aria-valuenow="${n}" aria-valuetext="${esc(stepText)}" style="margin:6px 0 16px"><i style="width:${pct}%"></i></div>
      ${bodies[step]()}<p class="help result bad" id="onb-err" role="alert" hidden></p>
      <footer>${footer}</footer>
      ${confirming ? `<div class="result" role="alertdialog" aria-labelledby="onb-fl" style="margin-top:12px"><b id="onb-fl">${esc(t('Finish later?'))}</b> ${esc(t('Your progress is saved and setup stays available in Settings.'))}<div class="row2"><button type="button" class="btn" id="onb-fl-yes">${esc(t('Finish later'))}</button><button type="button" class="btn ghost" id="onb-fl-no">${esc(t('Keep going'))}</button></div></div>` : ''}`;
    wire();
    say(`${stepText}. ${root.querySelector('#onb-title')?.textContent ?? ''}`);
    if (focusFirst) (root.querySelector(confirming ? '#onb-fl-no' : `.engines button, input.field, .seg button, .switch, #onb-magnet, #onb-open, #onb-next, button`))?.focus();
  }

  const fail = (msg) => { const el = root.querySelector('#onb-err'); el.textContent = msg; el.hidden = !msg; if (msg) say(msg); };

  async function go(dir) {
    if (busy) return;
    if (dir > 0) {
      busy = true; fail('');
      try {
        const err = await actions[step]?.();
        if (err) { busy = false; return fail(err); }
      } catch (e) { busy = false; return fail(e?.message || String(e)); }
      busy = false;
      answers.skipped = answers.skipped.filter((s) => s !== step);
      step = nextStep(steps(), step);
    } else step = prevStep(steps(), step);
    save();
    draw();
  }

  function wire() {
    const q = (s) => root.querySelector(s);
    const all = (s) => root.querySelectorAll(s);
    q('#onb-back') && (q('#onb-back').onclick = () => go(-1));
    q('#onb-next') && (q('#onb-next').onclick = () => go(1));
    q('#onb-skip') && (q('#onb-skip').onclick = () => { if (!answers.skipped.includes(step)) answers.skipped.push(step); step = nextStep(steps(), step); save(); draw(); });
    q('#onb-open') && (q('#onb-open').onclick = () => finish(false));
    q('#onb-tour') && (q('#onb-tour').onclick = () => finish(true));
    q('#onb-fl-yes') && (q('#onb-fl-yes').onclick = () => close('later'));
    q('#onb-fl-no') && (q('#onb-fl-no').onclick = () => { confirming = false; draw(); });
    all('[data-pick]').forEach((b) => (b.onclick = () => { answers[b.dataset.pick] = b.dataset.v; results.qbtOk = false; save(); draw(false); root.querySelector(`[data-pick="${b.dataset.pick}"][data-v="${b.dataset.v}"]`)?.focus(); }));
    all('[data-seg]').forEach((b) => (b.onclick = async () => {
      const k = b.dataset.seg, v = b.dataset.v;
      if (k === 'os' || k === 'provider') {
        answers.machines[k] = v;
        if (answers.machines.provider === 'multipass') answers.machines.os = 'ubuntu';
        if (answers.machines.provider === 'sandbox') answers.machines.os = 'windows';
      } else if (k === 'startMode') answers.startMode = v;
      else { answers.appearance[k] = v; applyAppearance(answers.appearance); }
      save(); draw(false); root.querySelector(`[data-seg="${k}"][data-v="${v}"]`)?.focus();
    }));
    all('[data-sw]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.sw;
      if (k === 'prefetch') answers.machines.prefetch = !answers.machines.prefetch; else answers[k] = !answers[k];
      save(); draw(false); root.querySelector(`[data-sw="${k}"]`)?.focus();
    }));
    const text = q('#onb-text');
    if (text) text.oninput = () => { answers.appearance.textSize = +text.value; q('#onb-textv').textContent = `${text.value}%`; text.setAttribute('aria-valuetext', `${text.value}%`); applyAppearance(answers.appearance); save(); };
    ['qurl:url', 'quser:username', 'qpass:password'].forEach((p) => { const [id, key] = p.split(':'); const el = q(`#onb-${id}`); if (el) el.oninput = () => { answers.qbt[key] = el.value; results.qbtOk = false; }; });
    const path = q('#onb-path');
    if (path) path.oninput = () => { answers.savePath = path.value; const v = validateFolder(path.value); result('onb-pres', v.ok, v.ok ? t('Path accepted. It is created on the first download if it does not exist yet.') : t(v.error)); save(); };
    q('#onb-browse') && (q('#onb-browse').onclick = async () => { const p = await api.torrents.pickFolder(); if (p) { answers.savePath = p; path.value = p; path.oninput(); } });
    q('#onb-qtest') && (q('#onb-qtest').onclick = async () => {
      const v = validateQbt(answers.qbt);
      if (!v.ok) return result('onb-qres', false, t(v.error));
      const test = api.engine?.testQbt;
      if (!test) return result('onb-qres', false, t('Connection testing is not available here.'));
      result('onb-qres', true, t('Testing...'));
      let r; try { r = await test({ url: answers.qbt.url.trim(), username: answers.qbt.username, password: answers.qbt.password }); } catch (e) { r = { ok: false, error: e.message }; }
      results.qbtOk = !!r.ok;
      result('onb-qres', !!r.ok, r.ok ? `${t('Connected to qBittorrent')} ${r.version ?? ''}`.trim() : r.error || t('Could not connect.'));
    });
    q('#onb-magnet') && (q('#onb-magnet').onclick = async () => {
      let msg, ok = false;
      try {
        const r = await api.magnet.register();
        const after = await api.settings.get(); // read it back instead of trusting the call
        ok = !!(r?.ok && (after.isMagnetHandler ?? r.isMagnetHandler));
        msg = ok ? t('Done. This app now opens magnet links.') : t('Windows or your system did not accept the change. Another app may still own magnet links; set it in your system default apps.');
      } catch (e) { msg = e.message; }
      answers.magnet.registered = ok; results.magnet = { ok, msg }; result('onb-mres', ok, msg); save();
    });
    q('#onb-tools') && (q('#onb-tools').onclick = async () => {
      result('onb-tres', true, t('Checking...'));
      try {
        const tl = await api.machines.tools();
        const names = { multipass: 'Multipass', vagrant: 'Vagrant', virtualbox: 'VirtualBox', vmware: 'VMware', hyperv: 'Hyper-V', sandbox: 'Windows Sandbox' };
        const found = Object.keys(names).filter((k) => tl[k]).map((k) => names[k]);
        const missing = Object.keys(names).filter((k) => !tl[k]).map((k) => names[k]);
        const auto = tl.autoInstall ? ` ${t('Missing tools for the chosen provider are installed automatically with')} ${tl.autoInstall} ${t('when needed.')}` : '';
        results.tools = `${t('Found')}: ${found.join(', ') || t('nothing')}. ${t('Not found')}: ${missing.join(', ') || t('nothing')}.${auto}`;
        result('onb-tres', true, results.tools);
      } catch (e) { result('onb-tres', false, e.message); }
    });
  }

  // ----- lifecycle -----
  function onKey(e) {
    if (scrim.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); confirming = !confirming; save(); draw(); return; }
    if (e.key !== 'Tab') return;
    const f = [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (!root.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  let resolve;
  const done = new Promise((r) => (resolve = r));
  function close(reason) {
    save();
    document.removeEventListener('keydown', onKey, true);
    scrim.hidden = true;
    try { opener?.focus?.(); } catch { /* opener gone */ }
    resolve(reason);
  }
  async function finish(takeTour) {
    try {
      await api.settings.set({ onboarded: true, firstRunDone: true });
      ls?.setItem(DONE_KEY, '1');
      ls?.removeItem(PROGRESS_KEY);
    } catch (e) { return fail(`${t('Could not save the setup result')}: ${e.message}`); }
    document.removeEventListener('keydown', onKey, true);
    scrim.hidden = true;
    try { await refresh?.(); } catch { /* refresh is best effort */ }
    switchView?.('transfers');
    if (takeTour) { const { startTour } = await import('./tour.js'); startTour(ctx); }
    else { const { offerTourAfterOnboarding } = await import('./tour.js'); offerTourAfterOnboarding(ctx); }
    resolve('done');
  }

  scrim.hidden = false;
  document.addEventListener('keydown', onKey, true);
  draw();
  notify?.('info', t('Setup'), t('Escape saves your place and lets you finish later.'));
  return done;
}
