// Built-in authenticator page. Secrets stay in the main process; this page only receives codes.
import { injectStyles, esc, copyText } from './ui.js';
import { superConfirm } from './confirm.js';

const R = 18; const C = 2 * Math.PI * R;
const ring = (remaining, period) => `<svg class="mqb-ring" viewBox="0 0 44 44" role="img" aria-label="${Math.ceil(remaining)} seconds left"><circle class="bg" cx="22" cy="22" r="${R}"/><circle class="fg" cx="22" cy="22" r="${R}" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - remaining / period)).toFixed(2)}"/><text x="22" y="26">${Math.ceil(remaining)}</text></svg>`;
const group = (c) => (c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c.length === 8 ? `${c.slice(0, 4)} ${c.slice(4)}` : c);

export async function renderAuthenticator(host, ctx) {
  injectStyles();
  host.innerHTML = `<div class="card mqb-pane"><h2>Authenticator</h2>
    <p>Codes for your two-step sign-ins. Secrets are encrypted by the operating system and never leave the main process.</p>
    <div data-list aria-live="off"></div>
    <h3 style="margin:18px 0 6px">Add an account</h3>
    <label>otpauth:// link<input type="text" data-uri placeholder="otpauth://totp/Name?secret=..." autocomplete="off" spellcheck="false"></label>
    <p class="mqb-note">or enter the details by hand</p>
    <div class="mqb-row"><input type="text" data-issuer placeholder="Service (optional)" aria-label="Service"><input type="text" data-label placeholder="Account name" aria-label="Account name"></div>
    <input type="text" data-secret placeholder="Secret key (base32)" autocomplete="off" spellcheck="false" aria-label="Secret key">
    <div class="mqb-row"><button class="btn primary" data-add>Add account</button><span data-msg role="status" class="mqb-note"></span></div></div>`;
  const q = (s) => host.querySelector(s);
  const list = q('[data-list]'); const msg = q('[data-msg]');
  let accounts = []; let skew = 0; let timer = null;

  async function load() {
    const r = await ctx.call('list');
    if (!r || !r.ok) { list.innerHTML = `<p class="err-msg">${esc((r && r.error) || 'Authenticator is available in the desktop app.')}</p>`; accounts = []; return; }
    accounts = r.accounts; skew = r.serverTime ? r.serverTime - Date.now() / 1000 : 0;
    draw();
  }
  function draw() {
    if (!accounts.length) { list.innerHTML = '<p class="mqb-note">No accounts yet.</p>'; return; }
    const now = Date.now() / 1000 + skew;
    list.innerHTML = accounts.map((a) => {
      if (a.error) return `<div class="mqb-acct"><div class="meta"><b>${esc(a.label)}</b><br><small>${esc(a.error)}</small></div><button class="btn danger" data-del="${esc(a.id)}">Delete</button></div>`;
      const rem = a.period - (now % a.period);
      return `<div class="mqb-acct" data-id="${esc(a.id)}"><div class="meta"><b>${esc(a.issuer ? `${a.issuer}: ` : '')}${esc(a.label)}</b><br><span class="code" data-code>${esc(group(a.code))}</span><br><small>Next: <span data-next>${esc(group(a.next))}</span></small></div>${ring(rem, a.period)}<button class="btn" data-copy="${esc(a.id)}">Copy</button><button class="btn danger" data-del="${esc(a.id)}">Delete</button></div>`;
    }).join('');
    list.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = async () => { const a = accounts.find((x) => x.id === b.dataset.copy); const ok = a && await copyText(a.code); ctx.notify(ok ? 'ok' : 'err', ok ? 'Code copied' : 'Could not copy', ''); }));
    list.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      const a = accounts.find((x) => x.id === b.dataset.del);
      const ok = await superConfirm({ title: 'Delete this account?', detail: `${a?.label || 'This account'} will be removed and its codes stop working here. You may lose access to the service if you have no other way to sign in.`, phrase: 'delete account' });
      if (ok) { await ctx.call('delete', b.dataset.del); await load(); }
    }));
  }
  function tickOnce() {
    const now = Date.now() / 1000 + skew;
    list.querySelectorAll('.mqb-acct[data-id]').forEach((row) => {
      const a = accounts.find((x) => x.id === row.dataset.id); if (!a) return;
      const rem = a.period - (now % a.period);
      row.querySelector('.mqb-ring').outerHTML = ring(rem, a.period);
    });
  }
  q('[data-add]').onclick = async () => {
    const uri = q('[data-uri]').value.trim();
    const input = uri ? { uri } : { issuer: q('[data-issuer]').value.trim(), label: q('[data-label]').value.trim() || 'Account', secret: q('[data-secret]').value };
    const r = await ctx.call('save', input);
    if (r && r.ok) { ['[data-uri]', '[data-issuer]', '[data-label]', '[data-secret]'].forEach((s) => (q(s).value = '')); msg.textContent = 'Account added.'; await load(); } else msg.textContent = (r && r.error) || 'Could not add the account.';
  };

  await load();
  // Refresh from main when a period rolls over; update the rings every second.
  let lastStep = new Map();
  timer = setInterval(() => {
    if (!host.isConnected) { clearInterval(timer); return; }
    const now = Date.now() / 1000 + skew;
    let rolled = false;
    for (const a of accounts) { if (a.error) continue; const step = Math.floor(now / a.period); if (lastStep.has(a.id) && lastStep.get(a.id) !== step) rolled = true; lastStep.set(a.id, step); }
    if (rolled) load(); else tickOnce();
  }, 1000);
}

export default {
  id: 'authenticator',
  title: 'Authenticator',
  icon: 'M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6zM9 12l2 2 4-4',
  category: 'safety',
  description: 'Live two-step codes (TOTP) stored encrypted on this computer.',
  async render(host, ctx) { await renderAuthenticator(host, ctx); },
  commands(ctx) { return [[ctx.t('Open Authenticator'), '', () => { ctx.switchView('tools'); }]]; },
};
