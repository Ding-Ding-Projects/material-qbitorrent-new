// "Share link" dialog. Builds its own Material-style dialog from the classes
// in styles.css. Needs from ctx:
//   ctx.share(channel, args)  -> Promise, e.g. (ch, a) => window.mqb.share(ch, a)
//   ctx.onEvent(fn)           -> subscribe to engine events (may return an unsubscribe function)
// Optional: ctx.toast(message, kind).

const STEPS = [
  ['preparing', 'Preparing files'],
  ['server', 'Starting server'],
  ['tunnel', 'Opening tunnel'],
  ['ready', 'Ready'],
];
const EXPIRIES = [['1', '1 hour'], ['6', '6 hours'], ['24', '24 hours'], ['168', '7 days'], ['0', 'Until I stop it']];

const CSS = `
.share-dlg{width:min(760px,100%)}
.share-dlg .card{padding:18px;margin-bottom:14px;background:var(--surface-high)}
.share-dlg .card h3{margin:0 0 8px;font:700 16px var(--display)}
.share-dlg .opts{display:flex;gap:12px;flex-wrap:wrap;align-items:end;margin-top:12px}
.share-dlg .opts label{display:grid;gap:4px;font-size:12px;color:var(--muted);font-weight:600}
.share-dlg .opts .field{min-width:0;width:170px;background:var(--surface)}
.share-dlg .hint{color:var(--muted);margin:8px 0 0;font-size:13px}
.share-dlg .warn{margin-top:12px;padding:12px 14px;border-radius:var(--r-m);background:color-mix(in oklab,var(--up) 16%,transparent);display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.share-dlg .warn p{margin:0;flex:1 1 260px}
.share-dlg ol.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.share-dlg ol.steps li{padding:10px 12px;border-radius:var(--r-m);background:var(--surface);color:var(--muted);font-weight:600;font-size:13px;border:1px solid var(--outline)}
.share-dlg ol.steps li[data-s="active"]{color:var(--text);border-color:var(--accent);background:var(--accent-soft)}
.share-dlg ol.steps li[data-s="done"]{color:var(--text);border-color:color-mix(in oklab,var(--ok) 50%,var(--outline))}
.share-dlg ol.steps li[data-s="done"]::before{content:"\\2713  ";color:var(--ok)}
.share-dlg ol.steps li[data-s="error"]{color:var(--text);border-color:var(--err)}
.share-dlg .bar{height:8px;border-radius:var(--pill);background:var(--surface);overflow:hidden;margin-top:10px}
.share-dlg .bar i{display:block;height:100%;width:0;background:var(--accent);transition:width .2s}
.share-dlg .copyrow{display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center;margin-top:10px}
.share-dlg .copyrow code{font:12px/1.4 var(--mono);padding:10px 12px;border-radius:var(--r-s);background:var(--surface);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
.share-dlg .copyrow .btn{height:48px;min-width:150px;justify-content:center}
.share-dlg .active{display:grid;gap:8px;margin:0;padding:0;list-style:none}
.share-dlg .active li{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:10px 12px;border-radius:var(--r-m);background:var(--surface)}
.share-dlg .active .meta{color:var(--muted);font-size:13px}
.share-dlg .note{color:var(--muted);font-size:13px;margin:6px 0 0}
@media (max-width:600px){.share-dlg ol.steps{grid-template-columns:1fr 1fr}.share-dlg .copyrow{grid-template-columns:1fr}}
`;

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) n.append(c);
  return n;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = el('textarea', { 'aria-hidden': 'true', style: 'position:fixed;opacity:0' });
    t.value = text; document.body.append(t); t.select();
    const ok = document.execCommand?.('copy'); t.remove(); return !!ok;
  }
}

function timeLeft(expiresAt) {
  if (!expiresAt) return 'until stopped';
  const s = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
  if (s <= 0) return 'expired';
  const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600); const m = Math.floor((s % 3600) / 60);
  return `${d ? `${d}d ` : ''}${h ? `${h}h ` : ''}${!d ? `${m}m` : ''}`.trim() + ' left';
}

export function openShare(ctx, { id, name }) {
  if (!document.getElementById('share-css')) document.head.append(el('style', { id: 'share-css', text: CSS }));
  const call = (ch, a) => ctx.share(ch, a);
  const toast = (m, k) => ctx.toast?.(m, k);
  let mode = 'local';
  let requestId = null;
  let current = null; // share just created
  let status = null;
  let busy = false;
  let timer = null;
  let off = null;
  let shares = [];

  const titleId = `share-title-${Math.random().toString(36).slice(2, 7)}`;
  const modeBtns = [['local', 'This computer'], ['docker', 'Disposable server']].map(([m, label]) => el('button', { type: 'button', 'data-mode': m, text: label, onclick: () => { mode = m; syncMode(); } }));
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Where to host the share' }, modeBtns);
  const modeHint = el('p', { class: 'hint' });
  const expiry = el('select', { class: 'field', id: 'share-exp' }, EXPIRIES.map(([v, l]) => el('option', { value: v, text: l })));
  expiry.value = '24';
  const maxDl = el('input', { class: 'field', id: 'share-max', type: 'number', min: '0', step: '1', value: '0', inputmode: 'numeric' });
  const dockerOpts = el('div', { class: 'opts' },
    el('label', { for: 'share-exp' }, 'Stop sharing after', expiry),
    el('label', { for: 'share-max' }, 'Or after N complete downloads (0 = no limit)', maxDl));
  const problem = el('div', { class: 'warn', hidden: true, role: 'status' });
  const startBtn = el('button', { class: 'btn primary', type: 'button', onclick: () => start() }, 'Create share link');
  const stepEls = STEPS.map(([k, label]) => el('li', { 'data-step': k, text: label }));
  const timeline = el('ol', { class: 'steps', 'aria-label': 'Setup progress' }, stepEls);
  const bar = el('div', { class: 'bar', hidden: true }, el('i'));
  const progressText = el('p', { class: 'hint', 'aria-live': 'polite' });
  const timelineCard = el('div', { class: 'card', hidden: true }, el('h3', { text: 'Setting up' }), timeline, bar, progressText);
  const resultCard = el('div', { class: 'card', hidden: true });
  const listEl = el('ul', { class: 'active' });
  const listCard = el('div', { class: 'card', hidden: true }, el('h3', { text: 'Active shares' }), listEl);
  const close = () => { clearInterval(timer); if (typeof off === 'function') off(); document.removeEventListener('keydown', onKey, true); scrim.remove(); opener?.focus?.(); };
  const opener = document.activeElement;

  const dialog = el('div', { class: 'dialog share-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    el('h2', { id: titleId, text: 'Share link' }),
    el('p', { class: 'lead', text: `Give anyone a link to download "${name}", even if they have no torrent app.` }),
    el('div', { class: 'card' }, el('h3', { text: 'Where should it be hosted?' }), seg, modeHint, dockerOpts, problem,
      el('div', { class: 'opts' }, startBtn)),
    timelineCard, resultCard, listCard,
    el('p', { class: 'note', text: 'Quick Tunnels are a free Cloudflare test feature with no uptime guarantee. The link is public: anyone who has it can download the files. Stopping the share ends the link.' }),
    el('footer', {}, el('button', { class: 'btn', type: 'button', onclick: close }, 'Close')));
  const scrim = el('div', { class: 'scrim' }, dialog);
  scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close(); });
  function onKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...dialog.querySelectorAll('button:not([disabled]),select,input,a[href]')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0]; const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', onKey, true);
  document.body.append(scrim);

  function setStep(phase, message) {
    timelineCard.hidden = false;
    const idx = STEPS.findIndex(([k]) => k === phase);
    stepEls.forEach((li, i) => {
      li.dataset.s = phase === 'error' ? (li.dataset.s === 'active' ? 'error' : li.dataset.s || '') : i < idx || phase === 'ready' ? 'done' : i === idx ? 'active' : '';
    });
    if (message) progressText.textContent = message;
  }

  function syncMode() {
    modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    dockerOpts.hidden = mode !== 'docker';
    modeHint.textContent = mode === 'local'
      ? 'Files are served straight from this computer through a temporary Cloudflare tunnel. The link stops working when you stop sharing or quit the app.'
      : 'Copies the files into two short-lived Docker containers and shares from there, so this computer does not need to stay involved. The link changes if the server restarts, for example after a reboot.';
    renderProblem();
  }

  function renderProblem() {
    problem.replaceChildren();
    problem.hidden = true;
    startBtn.disabled = busy;
    if (!status) return;
    if (mode === 'local' && !status.cloudflared.found) {
      problem.hidden = false;
      problem.append(el('p', { text: status.cloudflared.canDownload ? 'Sharing from this computer needs cloudflared (a small free tool from Cloudflare). It is downloaded once and its checksum is verified.' : 'cloudflared has no download for this system. Install it yourself and make sure it is on your PATH.' }));
      if (status.cloudflared.canDownload) problem.append(el('button', { class: 'btn primary', type: 'button', onclick: installCloudflared }, 'Download cloudflared'));
      startBtn.disabled = true;
    }
    if (mode === 'docker' && !status.docker.ok) {
      problem.hidden = false;
      problem.append(el('p', { text: `${status.docker.code === 'DOCKER_NOT_RUNNING' ? 'Docker is installed but not running. Start it and try again. ' : ''}The disposable server needs Docker Desktop (Windows or Mac) or Docker Engine (Linux).` }),
        el('button', { class: 'btn primary', type: 'button', onclick: () => call('share:status', { openDocker: true }) }, 'Get Docker'),
        el('button', { class: 'btn', type: 'button', onclick: refreshStatus }, 'Check again'));
      startBtn.disabled = true;
    }
  }

  async function refreshStatus() {
    try { status = await call('share:status', {}); } catch (e) { status = null; toast?.(String(e?.message || e), 'error'); }
    renderProblem();
  }

  async function installCloudflared() {
    busy = true; setBusy();
    bar.hidden = false; timelineCard.hidden = false; stepEls.forEach((li) => { li.dataset.s = ''; });
    progressText.textContent = 'Downloading cloudflared...';
    const r = await call('share:install-cloudflared', {}).catch((e) => ({ ok: false, message: String(e?.message || e) }));
    busy = false; setBusy();
    bar.hidden = true;
    progressText.textContent = r.ok ? `cloudflared is ready${r.verified ? ' (checksum verified)' : ' (the release did not list a checksum to verify)'}.` : `Download failed: ${r.message}`;
    await refreshStatus();
  }

  function setBusy() { startBtn.disabled = busy; startBtn.textContent = busy ? 'Working...' : 'Create share link'; }

  async function start() {
    if (busy) return;
    busy = true; setBusy(); current = null; resultCard.hidden = true;
    requestId = Math.random().toString(36).slice(2);
    setStep('preparing', 'Getting started...');
    const args = { id, mode, requestId };
    if (mode === 'docker') { args.expiresHours = Number(expiry.value); args.maxDownloads = Math.max(0, Math.floor(Number(maxDl.value) || 0)); }
    const r = await call('share:start', args).catch((e) => ({ ok: false, message: String(e?.message || e) }));
    busy = false; setBusy(); bar.hidden = true;
    if (!r.ok) { setStep('error', r.message || 'Could not start sharing.'); await refreshStatus(); return; }
    current = r.share; setStep('ready', 'Your link is live.');
    renderResult(); loadList();
  }

  function copyRow(label, value, btnLabel) {
    const b = el('button', { class: 'btn primary', type: 'button' }, btnLabel);
    b.addEventListener('click', async () => { const ok = await copyText(value); b.textContent = ok ? 'Copied' : 'Copy failed'; setTimeout(() => { b.textContent = btnLabel; }, 1600); });
    return el('div', {}, el('div', { class: 'hint', text: label }), el('div', { class: 'copyrow' }, el('code', { text: value, title: value }), b));
  }

  function renderResult() {
    if (!current) { resultCard.hidden = true; return; }
    resultCard.hidden = false;
    const stop = el('button', { class: 'btn danger', type: 'button', onclick: async () => { const sid = current.shareId; current = null; await call('share:stop', { shareId: sid }); resultCard.hidden = true; timelineCard.hidden = true; loadList(); } }, 'Stop sharing');
    resultCard.replaceChildren(el('h3', { text: 'Your share is live' }),
      copyRow('Share page link', current.pageUrl, 'Copy link'),
      copyRow('Magnet link (includes the web seed)', current.magnet, 'Copy magnet'),
      copyRow('.torrent file link', current.torrentUrl, 'Copy .torrent link'),
      el('div', { class: 'opts' }, stop));
  }

  function renderList() {
    listEl.replaceChildren(...shares.map((s) => {
      const dl = `${s.downloads || 0}${s.maxDownloads ? ` / ${s.maxDownloads}` : ''} downloads`;
      return el('li', {}, el('div', {}, el('strong', { text: s.name }), el('div', { class: 'meta', text: `${s.mode === 'docker' ? 'Disposable server' : 'This computer'} · ${timeLeft(s.expiresAt)} · ${dl}` })),
        el('div', { class: 'opts', style: 'margin:0' },
          s.pageUrl ? el('button', { class: 'btn', type: 'button', onclick: (e) => copyText(s.pageUrl).then(() => { e.target.textContent = 'Copied'; setTimeout(() => { e.target.textContent = 'Copy link'; }, 1500); }) }, 'Copy link') : null,
          el('button', { class: 'btn danger', type: 'button', onclick: async () => { await call('share:stop', { shareId: s.shareId }); if (current?.shareId === s.shareId) { current = null; renderResult(); } loadList(); } }, 'Stop')));
    }));
    listCard.hidden = shares.length === 0;
  }

  async function loadList() {
    const r = await call('share:list', {}).catch(() => null);
    if (r?.ok) { shares = r.shares; renderList(); }
  }

  const sub = ctx.onEvent?.((ev) => {
    if (!ev || ev.type !== 'share') return;
    if (ev.kind === 'phase' && (!ev.requestId || ev.requestId === requestId)) setStep(ev.phase, ev.message);
    else if (ev.kind === 'progress') {
      if (ev.stage === 'cloudflared' || ev.stage === 'copy') {
        bar.hidden = ev.done || !!ev.error; bar.firstChild.style.width = `${ev.percent ?? 0}%`;
        progressText.textContent = ev.error ? `Download failed: ${ev.error}` : `${ev.stage === 'copy' ? 'Copying files' : 'Downloading cloudflared'}... ${ev.percent ?? 0}%`;
      } else if (ev.stage === 'pull') progressText.textContent = `Getting Docker image ${ev.image} (first time only)...`;
    } else if (ev.kind === 'download' || ev.kind === 'ended' || ev.kind === 'swept') {
      if (ev.kind === 'ended' && current?.shareId === ev.shareId) { current = null; renderResult(); }
      loadList();
    }
  });
  off = sub;

  syncMode();
  refreshStatus();
  loadList();
  let tick = 0;
  timer = setInterval(() => { renderList(); if (++tick % 30 === 0) loadList(); }, 1000);
  startBtn.focus();
  return { close };
}
