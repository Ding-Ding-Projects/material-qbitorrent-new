// Unlock ladder: confirm, then a 5 second wait, then an authenticator code when two-step check is set up.
import { openModal, esc } from './ui.js';

export const WAIT_SECONDS = 5;

// Resolves true only when every rung is cleared.
export async function climbLadder(ctx, { what = 'this element', waitSeconds = WAIT_SECONDS } = {}) {
  const call = (action, ...args) => (ctx.api.feature ? ctx.api.feature('unlock-ladder', action, ...args) : Promise.resolve({ ok: false }));
  const st = await call('status').catch(() => null);
  const needCode = !!(st && st.paired);
  const m = openModal('<div data-body></div>', { label: 'Unlock', onEscape: () => finish(false) });
  const body = m.dialog.querySelector('[data-body]');
  let timer = null; let settle;
  const result = new Promise((r) => { settle = r; });
  function finish(ok) { clearInterval(timer); m.close(); settle(ok); }

  function rungConfirm() {
    body.innerHTML = `<h2>Unlock ${esc(what)}?</h2><p class="lead">Step 1 of ${needCode ? 3 : 2}: confirm that you want to unlock it.</p>
      <footer><button class="btn ghost" data-a="no">Cancel</button><button class="btn primary" data-a="yes">Yes, unlock it</button></footer>`;
    body.querySelector('[data-a=no]').onclick = () => finish(false);
    body.querySelector('[data-a=yes]').onclick = rungWait;
    body.querySelector('[data-a=no]').focus();
  }
  function rungWait() {
    let left = waitSeconds;
    body.innerHTML = `<h2>Hold on a moment</h2><p class="lead">Step 2 of ${needCode ? 3 : 2}: unlocking in <b data-n>${left}</b> s.</p>
      <div class="bar" aria-hidden="true"><i data-b style="width:0"></i></div>
      <footer><button class="btn ghost" data-a="no">Cancel</button><button class="btn primary" data-a="next" disabled>Continue</button></footer>`;
    const next = body.querySelector('[data-a=next]');
    body.querySelector('[data-a=no]').onclick = () => finish(false);
    next.onclick = () => (needCode ? rungCode() : finish(true));
    const started = Date.now();
    timer = setInterval(() => {
      left = Math.max(0, waitSeconds - Math.floor((Date.now() - started) / 1000));
      body.querySelector('[data-n]').textContent = left;
      body.querySelector('[data-b]').style.width = `${Math.min(100, ((Date.now() - started) / (waitSeconds * 1000)) * 100)}%`;
      if (Date.now() - started >= waitSeconds * 1000) { clearInterval(timer); next.disabled = false; next.focus(); }
    }, 200);
  }
  function rungCode() {
    body.innerHTML = `<h2>Enter your code</h2><p class="lead">Step 3 of 3: type the current 6-digit code from your authenticator app.</p>
      <input type="text" inputmode="numeric" maxlength="8" autocomplete="one-time-code" data-c aria-label="6-digit code">
      <p class="mqb-note" data-e role="alert"></p>
      <footer><button class="btn ghost" data-a="no">Cancel</button><button class="btn primary" data-a="ok">Unlock</button></footer>`;
    const input = body.querySelector('[data-c]');
    const submit = async () => {
      const r = await call('verify', input.value);
      if (r && r.ok) finish(true); else { body.querySelector('[data-e]').textContent = (r && r.error) || 'That code did not match.'; input.select(); }
    };
    body.querySelector('[data-a=no]').onclick = () => finish(false);
    body.querySelector('[data-a=ok]').onclick = submit;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    input.focus();
  }
  rungConfirm();
  return result;
}
