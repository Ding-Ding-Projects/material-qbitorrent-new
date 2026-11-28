// QR pairing: register this app as a second factor in a phone authenticator.
import { injectStyles, esc, copyText } from './ui.js';
import { qrSvg } from './qr.js';
import { superConfirm } from './confirm.js';

const groupSecret = (s) => s.replace(/(.{4})/g, '$1 ').trim();

export async function renderPairing(host, ctx) {
  injectStyles();
  host.innerHTML = '<div class="card mqb-pane" data-root></div>';
  const root = host.querySelector('[data-root]');

  async function home() {
    const st = await ctx.call('status');
    if (!st || st.ok === false) { root.innerHTML = `<h2>Two-step check for this app</h2><p class="err-msg">${esc((st && st.error) || 'Available in the desktop app.')}</p>`; return; }
    if (st.paired) {
      root.innerHTML = `<h2>Two-step check for this app</h2><p>A phone authenticator is paired. Unlocking locked elements asks for its code.</p>
        <div class="mqb-row"><button class="btn danger" data-off>Turn off two-step check</button></div>`;
      root.querySelector('[data-off]').onclick = async () => {
        if (await superConfirm({ title: 'Turn off two-step check?', detail: 'Unlocking will no longer ask for a code from your phone.', phrase: 'turn off' })) { await ctx.call('disable'); await home(); }
      };
      return;
    }
    root.innerHTML = `<h2>Two-step check for this app</h2><p>Scan a QR code with an authenticator app on your phone. Nothing is sent anywhere; the code is drawn on this computer.</p>
      <div class="mqb-row"><button class="btn primary" data-start>Set up two-step check for this app</button></div>`;
    root.querySelector('[data-start]').onclick = begin;
  }

  async function begin() {
    const r = await ctx.call('begin');
    if (!r || !r.ok) { ctx.notify('err', 'Could not start', (r && r.error) || ''); return; }
    root.innerHTML = `<h2>Scan this code</h2>
      <div class="mqb-row" style="align-items:flex-start"><div class="mqb-qr" data-qr></div>
      <div style="flex:1;min-width:200px"><p class="mqb-note">Open your authenticator app, choose to add an account, and scan the square. The secret is hidden until you ask for it.</p>
      <p class="mqb-note">Algorithm SHA1, ${r.digits} digits, ${r.period} second period.</p>
      <button class="btn" data-reveal aria-expanded="false">Show secret key</button> <code data-secret hidden></code></div></div>
      <h3 style="margin:14px 0 6px">Type the code from your phone</h3>
      <div class="mqb-row"><input type="text" inputmode="numeric" maxlength="8" autocomplete="one-time-code" data-code style="max-width:200px" aria-label="6-digit code"><button class="btn primary" data-ok>Verify and finish</button><button class="btn ghost" data-cancel>Cancel</button></div>
      <p class="mqb-note" data-msg role="alert"></p>`;
    root.querySelector('[data-qr]').innerHTML = qrSvg(r.uri, { scale: 5, label: 'QR code for the two-step check of this app' });
    const sec = root.querySelector('[data-secret]');
    root.querySelector('[data-reveal]').onclick = (e) => {
      const show = sec.hidden; sec.hidden = !show; sec.textContent = show ? groupSecret(r.secret) : ''; e.currentTarget.textContent = show ? 'Hide secret key' : 'Show secret key'; e.currentTarget.setAttribute('aria-expanded', String(show));
      if (show) copyText(r.secret);
    };
    const verify = async () => {
      const c = await ctx.call('confirm', root.querySelector('[data-code]').value);
      if (c && c.ok) { ctx.notify('ok', 'Two-step check is on', ''); await home(); } else root.querySelector('[data-msg]').textContent = (c && c.error) || 'That code did not match.';
    };
    root.querySelector('[data-ok]').onclick = verify;
    root.querySelector('[data-code]').addEventListener('keydown', (e) => { if (e.key === 'Enter') verify(); });
    root.querySelector('[data-cancel]').onclick = async () => { await ctx.call('cancel'); await home(); };
    root.querySelector('[data-code]').focus();
  }
  await home();
}

export default {
  id: 'qr-pairing',
  title: 'QR pairing',
  icon: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM19 19h1v1h-1z',
  category: 'safety',
  description: 'Pair a phone authenticator as a second factor for this app.',
  async render(host, ctx) { await renderPairing(host, ctx); },
  commands(ctx) { return [[ctx.t('Set up two-step check for this app'), '', () => ctx.switchView('tools')]]; },
};
